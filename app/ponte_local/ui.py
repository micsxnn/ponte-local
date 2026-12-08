"""Interface nativa GTK4 + libadwaita."""

from __future__ import annotations

import os
import queue
import subprocess
import threading
import time

import gi

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
gi.require_version("GdkPixbuf", "2.0")

from gi.repository import Adw, Gdk, GdkPixbuf, Gio, GLib, Gtk, Pango  # noqa: E402

from . import config  # noqa: E402
from .agent import AgentManager  # noqa: E402
from .chat import ChatClient, ChatError, encode_image  # noqa: E402
from .icons import (  # noqa: E402
    ACCENT,
    AMBER,
    GREEN,
    NEUTRAL,
    RED,
    WHITE,
    sf_button,
    sf_icon,
    set_sf_icon,
    set_sf_label,
)
from .updater import Updater  # noqa: E402
from .version import APP_ID, APP_NAME, APP_VERSION  # noqa: E402

README_URL = "https://github.com/micsxnn/ponte-local#passo-2--relay-no-ar"

CHAT_POLL_MS = 1500
CHAT_THUMB_MAX = 220
CHAT_LIST_MIN_HEIGHT = 200
CHAT_HINT = (
    "A IA vê estas mensagens. Se não conseguir ler uma imagem, "
    "ela deve avisar você."
)
CHAT_OUTDATED = "Atualize o relay para usar a conversa."

STATUS_LABEL = {
    "stopped": "Desconectado",
    "starting": "Conectando...",
    "connected": "Conectado",
    "reconnecting": "Reconectando...",
    "stopping": "Desconectando...",
    "error": "Precisa de atenção",
}

STATUS_SF = {
    "stopped": ("stop.circle.fill", NEUTRAL),
    "connected": ("checkmark.circle.fill", GREEN),
    "error": ("exclamationmark.triangle.fill", RED),
    "stopping": ("stop.circle.fill", NEUTRAL),
}


def format_uptime(seconds: float | None) -> str:
    if not seconds:
        return ""
    total = max(0, int(seconds))
    hours, rest = divmod(total, 3600)
    minutes, secs = divmod(rest, 60)
    if hours:
        return f"{hours}h {minutes:02d}m"
    return f"{minutes:02d}:{secs:02d}"


def clip(text: str) -> None:
    display = Gdk.Display.get_default()
    if display:
        display.get_clipboard().set(text)


def open_folder(path) -> None:
    Gio.AppInfo.launch_default_for_uri("file://" + str(path), None)


def open_url(url: str) -> None:
    Gio.AppInfo.launch_default_for_uri(url, None)


def scale_pixbuf(pixbuf: GdkPixbuf.Pixbuf, max_side: int) -> GdkPixbuf.Pixbuf:
    width, height = pixbuf.get_width(), pixbuf.get_height()
    if width <= 0 or height <= 0:
        return pixbuf
    scale = min(1.0, float(max_side) / float(max(width, height)))
    if scale >= 1.0:
        return pixbuf
    return pixbuf.scale_simple(
        max(1, int(round(width * scale))),
        max(1, int(round(height * scale))),
        GdkPixbuf.InterpType.BILINEAR,
    )


def pixbuf_from_bytes(data: bytes) -> GdkPixbuf.Pixbuf | None:
    try:
        stream = Gio.MemoryInputStream.new_from_bytes(GLib.Bytes.new(data))
        return GdkPixbuf.Pixbuf.new_from_stream(stream, None)
    except Exception:  # noqa: BLE001 - imagem corrompida vira "indisponível"
        return None


def format_clock(ts) -> str:
    try:
        stamp = float(ts)
    except (TypeError, ValueError):
        stamp = time.time()
    # o relay manda ts em milissegundos; aceita segundos também
    if stamp > 1e11:
        stamp /= 1000.0
    return time.strftime("%H:%M", time.localtime(stamp))


class MainWindow(Adw.ApplicationWindow):
    def __init__(self, app: Adw.Application):
        super().__init__(application=app, title=APP_NAME)
        self.app = app
        self.set_default_size(960, 820)
        self.set_icon_name(APP_ID)
        self._quitting = False
        self._approval_dialog = None
        self._approval_deadline = 0
        self._approval_timer = None
        self._mode_guard = False
        self._log_lines = 0
        self._setup_dialog = None
        self._settings_dialog = None

        # conversa
        self.chat = ChatClient()
        self._chat_seen: set[int] = set()
        self._chat_last_id = 0
        self._chat_stop = threading.Event()
        self._chat_thread: threading.Thread | None = None
        self._chat_attachment: dict | None = None
        self._chat_sending = False
        self._chat_ready = False
        self._chat_relay_state = ""  # "", "offline", "outdated", "error"
        self._chat_endpoint = None
        self._chat_image_queue: queue.Queue = queue.Queue()
        self._chat_image_thread: threading.Thread | None = None

        self.manager = AgentManager(
            on_state=lambda state: GLib.idle_add(self._on_state, state),
            on_log=lambda entry: GLib.idle_add(self._on_log, entry),
            on_approval=lambda request: GLib.idle_add(self._show_approval, request),
            on_agent_update=lambda info: GLib.idle_add(self._on_agent_update, info),
        )
        self.updater = Updater(on_status=lambda status: GLib.idle_add(self._on_update, status))

        self._build()
        self._refresh_view()
        self._on_state(self.manager.state())

        for entry in self.manager.get_logs():
            self._append_log(entry, scroll=False)

        GLib.timeout_add_seconds(1, self._tick)
        GLib.timeout_add_seconds(2, self._tick_mode)
        GLib.timeout_add_seconds(8, self._first_update_check)
        GLib.timeout_add_seconds(6 * 60 * 60, self._periodic_update_check)
        self.connect("close-request", self._on_close_requested)
        self._start_chat_poll()

    # ------------------------------------------------------------ montagem
    def _build(self) -> None:
        self.header = Adw.HeaderBar()
        self.title_widget = Adw.WindowTitle(title=APP_NAME, subtitle="carregando...")
        self.header.set_title_widget(self.title_widget)

        menu = Gio.Menu()
        menu.append("Configurações", "app.settings")
        menu.append("Verificar atualizações", "app.check-update")
        menu.append("Sobre o Ponte Local", "app.about")
        menu.append("Sair", "app.quit")
        menu_button = Gtk.MenuButton(menu_model=menu)
        menu_button.set_child(sf_icon("line.3.horizontal", 18, NEUTRAL))
        menu_button.set_tooltip_text("Menu")
        self.header.pack_end(menu_button)

        self.banner = Adw.Banner(title="", button_label="Reiniciar e atualizar")
        self.banner.set_revealed(False)
        self.banner.connect("button-clicked", self._on_install_update)

        self.stack = Gtk.Stack(transition_type=Gtk.StackTransitionType.CROSSFADE)
        self.stack.add_named(self._build_main_page(), "main")
        self.stack.add_named(self._build_setup_page(), "setup")

        self.toasts = Adw.ToastOverlay()
        self.toasts.set_child(self.stack)

        toolbar = Adw.ToolbarView()
        toolbar.add_top_bar(self.header)
        toolbar.add_top_bar(self.banner)
        toolbar.set_content(self.toasts)
        self.set_content(toolbar)

    def _build_main_page(self) -> Gtk.Widget:
        page = Adw.PreferencesPage()
        page.set_vexpand(True)

        group = Adw.PreferencesGroup(
            title="Conexão",
            description="O agente roda no seu PC; o relay é o ponto de encontro com a IA.",
        )
        self.status_row = Adw.ActionRow(title="Desconectado", subtitle="")
        self.status_prefix = Gtk.Stack()
        self.status_image = sf_icon("stop.circle.fill", 20, NEUTRAL)
        self.status_spinner = Gtk.Spinner()
        self.status_prefix.add_named(self.status_image, "icon")
        self.status_prefix.add_named(self.status_spinner, "spinner")
        self.status_prefix.set_visible_child_name("icon")
        self.status_row.add_prefix(self.status_prefix)

        self.btn_connect = sf_button("Conectar", "play.fill", WHITE)
        self.btn_connect.add_css_class("suggested-action")
        self.btn_connect.add_css_class("compact-button")
        self.btn_connect.connect("clicked", lambda _b: self._connect())
        self.btn_disconnect = sf_button("Desconectar", "stop.fill", NEUTRAL)
        self.btn_disconnect.add_css_class("compact-button")
        self.btn_disconnect.connect("clicked", lambda _b: self._disconnect())
        actions = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        actions.append(self.btn_connect)
        actions.append(self.btn_disconnect)
        self.status_row.add_suffix(actions)
        group.add(self.status_row)

        self.relay_row = Adw.ActionRow(title="Relay", subtitle="não configurado")
        group.add(self.relay_row)
        self.agent_row = Adw.ActionRow(title="Agente", subtitle="—")
        group.add(self.agent_row)
        page.add(group)

        page.add(self._build_chat_group())

        mode_group = Adw.PreferencesGroup(
            title="Modo do agente",
            description="O modo muda na hora e reinicia o agente se ele estiver conectado.",
        )
        self.mode_row = Adw.ComboRow(title="Modo")
        self.mode_row.set_model(
            Gtk.StringList.new([config.MODE_LABELS[m] for m in config.VISIBLE_MODES])
        )
        self.mode_row.connect("notify::selected", self._on_mode_selected)
        mode_group.add(self.mode_row)
        page.add(mode_group)

        safety_group = Adw.PreferencesGroup(
            title="Proteções ativas",
            description="Elas rodam dentro do agente, antes de cada ação.",
        )
        for title, subtitle, icon in (
            ("Escopo na home", "Nada fora da sua pasta de usuário.", "folder"),
            ("Lixeira com desfazer", "Exclusões ficam recuperáveis.", "trash"),
            (
                "Trava anticatástrofe",
                "Comandos destrutivos são recusados.",
                "lock.shield.fill",
            ),
        ):
            row = Adw.ActionRow(title=title, subtitle=subtitle)
            row.add_prefix(sf_icon(icon, 18, ACCENT))
            safety_group.add(row)
        page.add(safety_group)

        activity_group = Adw.PreferencesGroup(title="Atividade")
        suffix = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=4)
        open_btn = sf_button("Abrir pasta", "folder", NEUTRAL)
        open_btn.add_css_class("flat")
        open_btn.connect("clicked", lambda _b: open_folder(config.data_dir()))
        clear_btn = sf_button("Limpar", "trash", NEUTRAL)
        clear_btn.add_css_class("flat")
        clear_btn.connect("clicked", self._clear_logs)
        suffix.append(open_btn)
        suffix.append(clear_btn)
        activity_group.set_header_suffix(suffix)

        self.log_view = Gtk.TextView(
            editable=False,
            cursor_visible=False,
            monospace=True,
            wrap_mode=Gtk.WrapMode.WORD_CHAR,
            left_margin=12,
            right_margin=12,
            top_margin=10,
            bottom_margin=10,
        )
        self.log_buffer = self.log_view.get_buffer()
        self.log_buffer.create_tag("ts", foreground="#9a9996")
        self.log_buffer.create_tag("err", foreground="#e01b24")
        self.log_buffer.create_tag("app", foreground="#77767b")
        scroll = Gtk.ScrolledWindow(vexpand=True, hexpand=True)
        scroll.set_policy(Gtk.PolicyType.NEVER, Gtk.PolicyType.AUTOMATIC)
        scroll.set_min_content_height(260)
        scroll.set_child(self.log_view)
        frame = Gtk.Frame()
        frame.set_child(scroll)
        frame.set_margin_top(6)
        activity_group.add(frame)
        page.add(activity_group)
        return page

    # ------------------------------------------------------------ conversa
    def _build_chat_group(self) -> Adw.PreferencesGroup:
        group = Adw.PreferencesGroup(title="Conversa", description=CHAT_HINT)

        self.chat_status = Gtk.Label(label="", xalign=0, wrap=True)
        self.chat_status.add_css_class("dim-label")
        self.chat_status.set_margin_start(12)
        self.chat_status.set_margin_end(12)
        self.chat_status.set_visible(False)
        group.add(self.chat_status)

        self.chat_messages = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8)
        self.chat_messages.set_margin_top(8)
        self.chat_messages.set_margin_bottom(8)
        self.chat_messages.set_margin_start(12)
        self.chat_messages.set_margin_end(12)

        self.chat_empty = Gtk.Label(
            label="Nenhuma mensagem ainda...", xalign=0.5, wrap=True
        )
        self.chat_empty.add_css_class("dim-label")
        self.chat_empty.set_margin_top(24)
        self.chat_empty.set_margin_bottom(24)
        self.chat_messages.append(self.chat_empty)

        self.chat_scroll = Gtk.ScrolledWindow(hexpand=True)
        self.chat_scroll.set_policy(Gtk.PolicyType.NEVER, Gtk.PolicyType.AUTOMATIC)
        self.chat_scroll.set_min_content_height(CHAT_LIST_MIN_HEIGHT)
        self.chat_scroll.set_child(self.chat_messages)
        chat_frame = Gtk.Frame()
        chat_frame.set_child(self.chat_scroll)
        chat_frame.set_margin_top(6)
        group.add(chat_frame)

        composer = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=6)
        composer.set_margin_top(6)
        composer.set_margin_start(12)
        composer.set_margin_end(12)

        self.chat_attach_btn = Gtk.Button()
        self.chat_attach_btn.set_child(sf_icon("photo", 16, NEUTRAL))
        self.chat_attach_btn.add_css_class("flat")
        self.chat_attach_btn.set_tooltip_text("Anexar imagem")
        self.chat_attach_btn.connect("clicked", self._pick_chat_image)
        composer.append(self.chat_attach_btn)

        self.chat_entry = Gtk.Entry(
            placeholder_text="Escreva para a IA...", hexpand=True
        )
        self.chat_entry.connect("activate", lambda _e: self._send_chat())
        composer.append(self.chat_entry)

        self.chat_send_btn = Gtk.Button()
        self.chat_send_btn.set_child(sf_icon("paperplane.fill", 16, WHITE))
        self.chat_send_btn.add_css_class("suggested-action")
        self.chat_send_btn.set_tooltip_text("Enviar")
        self.chat_send_btn.connect("clicked", lambda _b: self._send_chat())
        composer.append(self.chat_send_btn)
        group.add(composer)

        self.chat_attachment_row = Gtk.Box(
            orientation=Gtk.Orientation.HORIZONTAL, spacing=8
        )
        self.chat_attachment_row.set_margin_top(2)
        self.chat_attachment_row.set_margin_start(12)
        self.chat_attachment_row.set_margin_end(12)
        self.chat_attachment_row.set_visible(False)

        self.chat_attachment_thumb = Gtk.Image()
        self.chat_attachment_thumb.set_pixel_size(40)
        self.chat_attachment_row.append(self.chat_attachment_thumb)

        self.chat_attachment_label = Gtk.Label(
            label="", xalign=0, ellipsize=Pango.EllipsizeMode.MIDDLE
        )
        self.chat_attachment_label.set_hexpand(True)
        self.chat_attachment_row.append(self.chat_attachment_label)

        remove_btn = Gtk.Button()
        remove_btn.set_child(sf_icon("xmark", 14, NEUTRAL))
        remove_btn.add_css_class("flat")
        remove_btn.set_tooltip_text("Remover anexo")
        remove_btn.connect("clicked", lambda _b: self._clear_chat_attachment())
        self.chat_attachment_row.append(remove_btn)

        self.chat_attachment_note = Gtk.Label(
            label=CHAT_HINT, xalign=0, wrap=True
        )
        self.chat_attachment_note.add_css_class("dim-label")
        self.chat_attachment_note.set_margin_start(12)
        self.chat_attachment_note.set_margin_end(12)
        self.chat_attachment_note.set_visible(False)

        attachment_box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4)
        attachment_box.append(self.chat_attachment_row)
        attachment_box.append(self.chat_attachment_note)
        attachment_box.set_margin_bottom(8)
        group.add(attachment_box)

        return group

    def _reset_chat(self) -> None:
        self._chat_seen.clear()
        self._chat_last_id = 0
        self._chat_ready = False
        self._chat_relay_state = ""
        child = self.chat_messages.get_first_child()
        while child is not None:
            nxt = child.get_next_sibling()
            if child is not self.chat_empty:
                self.chat_messages.remove(child)
            child = nxt
        self.chat_empty.set_visible(True)
        self._clear_chat_attachment()
        self._chat_set_status(None)

    def _sync_chat_visibility(self) -> None:
        cfg = config.read_config()
        endpoint = (cfg["server"], cfg["token"])
        if endpoint == self._chat_endpoint:
            return
        self._chat_endpoint = endpoint
        # servidor/token mudou: recomeça o histórico do zero
        self._reset_chat()
        if not cfg["server"] or not cfg["token"]:
            self.chat_status.set_text("Configure o relay para conversar.")
            self.chat_status.set_visible(True)

    def _chat_set_status(self, exc: ChatError | None, outdated: bool = False) -> bool:
        if self._chat_stop.is_set():
            return False
        if exc is None and not outdated:
            self.chat_status.set_visible(False)
            self.chat_status.set_text("")
            return False
        if outdated:
            self._chat_relay_state = "outdated"
            self.chat_status.set_text(CHAT_OUTDATED)
        else:
            status = getattr(exc, "status", None)
            if status in (404, 405, 501):
                self._chat_relay_state = "outdated"
                self.chat_status.set_text(CHAT_OUTDATED)
            elif status in (401, 403):
                self._chat_relay_state = "error"
                self.chat_status.set_text(
                    "O relay recusou o token da conversa. Confira o token nas configurações."
                )
            else:
                self._chat_relay_state = "offline"
                self.chat_status.set_text("Relay fora do ar — a conversa volta quando ele responder.")
        self.chat_status.set_visible(True)
        return False

    def _start_chat_poll(self) -> None:
        if self._chat_thread is not None:
            return
        self._chat_stop.clear()
        self._chat_thread = threading.Thread(target=self._chat_poll_loop, daemon=True)
        self._chat_thread.start()

    def _chat_poll_loop(self) -> None:
        while not self._chat_stop.is_set():
            cfg = config.read_config()
            if not cfg["server"] or not cfg["token"]:
                self._chat_stop.wait(3)
                continue
            try:
                payload = self.chat.poll(self._chat_last_id)
            except ChatError as exc:
                if self._chat_stop.is_set():
                    break
                GLib.idle_add(self._chat_set_status, exc)
                if getattr(exc, "status", None) in (404, 405, 501):
                    delay = 20.0  # relay antigo: não martela o servidor
                elif getattr(exc, "status", None) in (401, 403):
                    delay = 15.0
                else:
                    delay = 8.0
                self._chat_stop.wait(delay)
                continue
            except Exception:  # noqa: BLE001 - rede inesperada
                if self._chat_stop.is_set():
                    break
                GLib.idle_add(self._chat_set_status, ChatError("conversa indisponível"))
                self._chat_stop.wait(8)
                continue
            GLib.idle_add(self._chat_on_payload, payload)
            self._chat_stop.wait(CHAT_POLL_MS / 1000.0)

    def _chat_on_payload(self, payload: dict) -> bool:
        if self._chat_stop.is_set():
            return False
        messages = payload.get("messages") or []
        last_id = payload.get("lastId")
        first = not self._chat_ready
        self._chat_ready = True
        self._chat_set_status(None)

        new_ai = False
        for message in messages:
            if not isinstance(message, dict):
                continue
            try:
                message_id = int(message.get("id"))
            except (TypeError, ValueError):
                continue
            if message_id in self._chat_seen:
                continue
            self._chat_seen.add(message_id)
            self._chat_add_message(message)
            if message.get("from") == "ai" and not first:
                new_ai = True
            self._chat_last_id = max(self._chat_last_id, message_id)

        try:
            if last_id is not None:
                self._chat_last_id = max(self._chat_last_id, int(last_id))
        except (TypeError, ValueError):
            pass

        if new_ai:
            self._toast("Nova mensagem da IA.")
        return False

    def _chat_add_message(
        self, message: dict, pixbuf=None
    ) -> None:
        is_ai = message.get("from") == "ai"
        card = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=6)
        card.add_css_class("card")
        card.add_css_class("chat-card")
        card.set_margin_top(2)
        card.set_margin_bottom(2)

        header = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8)
        who = Gtk.Label(label="IA" if is_ai else "Você", xalign=0)
        who.add_css_class("heading")
        when = Gtk.Label(label=format_clock(message.get("ts")), xalign=1, hexpand=True)
        when.add_css_class("dim-label")
        header.append(who)
        header.append(when)
        card.append(header)

        text = str(message.get("text") or "").strip()
        if text:
            body = Gtk.Label(label=text, xalign=0, wrap=True, selectable=True)
            body.set_wrap_mode(Pango.WrapMode.WORD_CHAR)
            card.append(body)

        if message.get("kind") == "image":
            image = Gtk.Image()
            image.set_halign(Gtk.Align.START)
            placeholder = Gtk.Label(label="carregando imagem...", xalign=0)
            placeholder.add_css_class("dim-label")
            card.append(image)
            card.append(placeholder)
            message_id = message.get("id")
            if pixbuf is not None:
                image.set_from_pixbuf(scale_pixbuf(pixbuf, CHAT_THUMB_MAX))
                image.set_visible(True)
                placeholder.set_visible(False)
            else:
                image.set_visible(False)
                self._chat_load_image(message_id, image, placeholder)
        elif message.get("kind") != "text" and not text:
            fallback = Gtk.Label(label="(mensagem vazia)", xalign=0)
            fallback.add_css_class("dim-label")
            card.append(fallback)

        self.chat_empty.set_visible(False)
        self.chat_messages.append(card)
        GLib.idle_add(self._chat_scroll_to_end)
        return

    def _chat_load_image(self, message_id, image: Gtk.Image, placeholder: Gtk.Label) -> None:
        if message_id is None:
            placeholder.set_text("imagem indisponível")
            return
        self._chat_image_queue.put((int(message_id), image, placeholder))
        if self._chat_image_thread is None:
            self._chat_image_thread = threading.Thread(
                target=self._chat_image_worker, daemon=True
            )
            self._chat_image_thread.start()

    def _chat_image_worker(self) -> None:
        # uma thread só para todas as imagens: histórico grande não abre 50 conexões
        while not self._chat_stop.is_set():
            try:
                message_id, image, placeholder = self._chat_image_queue.get(timeout=0.5)
            except queue.Empty:
                continue
            try:
                data = self.chat.fetch_image(message_id)
            except Exception:  # noqa: BLE001
                data = None
            GLib.idle_add(self._chat_show_image, image, placeholder, data)

    def _chat_show_image(self, image: Gtk.Image, placeholder: Gtk.Label, data) -> bool:
        if self._chat_stop.is_set():
            return False
        pixbuf = pixbuf_from_bytes(data) if data else None
        if pixbuf is None:
            placeholder.set_text("imagem indisponível")
            placeholder.set_visible(True)
            image.set_visible(False)
            return False
        image.set_from_pixbuf(scale_pixbuf(pixbuf, CHAT_THUMB_MAX))
        image.set_visible(True)
        placeholder.set_visible(False)
        self._chat_scroll_to_end()
        return False

    def _chat_scroll_to_end(self) -> bool:
        adjustment = self.chat_scroll.get_vadjustment()
        if adjustment is not None:
            adjustment.set_value(max(0.0, adjustment.get_upper() - adjustment.get_page_size()))
        return False

    def _pick_chat_image(self, _button=None) -> None:
        dialog = Gtk.FileDialog(title="Escolher imagem")
        filters = Gio.ListStore.new(Gtk.FileFilter)
        image_filter = Gtk.FileFilter()
        image_filter.set_name("Imagens")
        image_filter.add_mime_type("image/*")
        image_filter.add_pixbuf_formats()
        filters.append(image_filter)
        dialog.set_filters(filters)
        dialog.set_default_filter(image_filter)
        dialog.open(self, None, self._on_chat_image_chosen)

    def _on_chat_image_chosen(self, dialog: Gtk.FileDialog, result) -> None:
        try:
            file = dialog.open_finish(result)
        except GLib.Error:
            return  # usuário cancelou
        if file is None:
            return
        path = file.get_path()
        if not path:
            self._toast("Escolha uma imagem do disco.")
            return
        self._toast("Preparando a imagem...")

        def done(result):
            if isinstance(result, Exception):
                self._toast("Imagem inválida: " + str(result))
                return False
            self._set_chat_attachment(result)
            return False

        self._run(lambda: encode_image(path), done)

    def _set_chat_attachment(self, attachment: dict) -> None:
        self._chat_attachment = attachment
        pixbuf = attachment.get("pixbuf")
        if pixbuf is not None:
            self.chat_attachment_thumb.set_from_pixbuf(scale_pixbuf(pixbuf, 40))
        self.chat_attachment_label.set_text(attachment.get("name") or "imagem.jpg")
        self.chat_attachment_row.set_visible(True)
        self.chat_attachment_note.set_visible(True)

    def _clear_chat_attachment(self) -> None:
        self._chat_attachment = None
        self.chat_attachment_row.set_visible(False)
        self.chat_attachment_note.set_visible(False)
        self.chat_attachment_label.set_text("")

    def _send_chat(self) -> None:
        if self._chat_sending:
            return
        cfg = config.read_config()
        if not cfg["server"] or not cfg["token"]:
            self._toast("Configure o relay para conversar.")
            self._open_setup("existing")
            return
        text = self.chat_entry.get_text().strip()
        attachment = self._chat_attachment
        if not text and not attachment:
            return

        payload_image = None
        if attachment:
            payload_image = {
                "mime": attachment.get("mime"),
                "name": attachment.get("name"),
                "data": attachment.get("data"),
            }
        pixbuf = attachment.get("pixbuf") if attachment else None

        self._chat_sending = True
        self.chat_send_btn.set_sensitive(False)

        def work():
            return self.chat.send(text, payload_image)

        def done(result):
            self._chat_sending = False
            self.chat_send_btn.set_sensitive(True)
            if isinstance(result, Exception):
                if getattr(result, "status", None) in (404, 405, 501):
                    self._chat_set_status(None, outdated=True)
                self._toast("Não consegui enviar: " + str(result))
                return False
            self.chat_entry.set_text("")
            self._clear_chat_attachment()
            if isinstance(result, dict) and result.get("id") is not None:
                try:
                    message_id = int(result["id"])
                except (TypeError, ValueError):
                    message_id = None
                if message_id is not None:
                    self._chat_seen.add(message_id)
                    self._chat_last_id = max(self._chat_last_id, message_id)
                self._chat_add_message(result, pixbuf=pixbuf)
            self._toast("Mensagem enviada.")
            return False

        self._run(work, done)

    def dispose(self) -> None:
        self._chat_stop.set()
        for thread in (self._chat_thread, self._chat_image_thread):
            if thread is not None and thread.is_alive():
                thread.join(timeout=1.5)
        self._chat_thread = None
        self._chat_image_thread = None

    def _build_setup_page(self) -> Gtk.Widget:
        page = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=14, halign=Gtk.Align.CENTER)
        page.set_valign(Gtk.Align.CENTER)
        page.set_vexpand(True)
        icon = sf_icon("network", 64, ACCENT)
        icon.set_margin_bottom(6)
        title = Gtk.Label(label="Vamos conectar a sua ponte")
        title.add_css_class("title-1")
        description = Gtk.Label(
            label=(
                "A ponte tem duas pontas: este app no seu PC e um relay publicado "
                "na internet. A IA fala com o relay; o relay fala com este app."
            ),
            wrap=True,
            justify=Gtk.Justification.CENTER,
            max_width_chars=54,
        )
        description.add_css_class("dim-label")
        buttons = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=10, halign=Gtk.Align.CENTER)
        existing = sf_button("Já tenho uma ponte", "link", NEUTRAL)
        existing.connect("clicked", lambda _b: self._open_setup("existing"))
        create = sf_button("Criar uma ponte", "plus", WHITE)
        create.add_css_class("suggested-action")
        create.connect("clicked", lambda _b: self._open_setup("create"))
        buttons.append(existing)
        buttons.append(create)
        page.append(icon)
        page.append(title)
        page.append(description)
        page.append(buttons)
        return page

    # ------------------------------------------------------------- estado
    def _refresh_view(self) -> None:
        cfg = config.read_config()
        self.stack.set_visible_child_name("main" if cfg["server"] and cfg["token"] else "setup")
        self._update_header_subtitle(self.manager.state())
        self._sync_chat_visibility()

    def _update_header_subtitle(self, state: dict) -> None:
        status = state.get("status", "stopped")
        if status in ("connected", "starting", "reconnecting"):
            subtitle = f"{STATUS_LABEL.get(status, status)} · {config.MODE_LABELS.get(state.get('mode'), '')}"
        else:
            subtitle = STATUS_LABEL.get(status, status)
        self.title_widget.set_subtitle(subtitle)

    def _on_state(self, state: dict) -> bool:
        cfg = config.read_config()
        status = state.get("status", "stopped")
        self._update_header_subtitle(state)

        label = STATUS_LABEL.get(status, status)
        subtitle = f"{state.get('hostname') or 'este PC'}"
        if state.get("since") and status in ("connected", "starting", "reconnecting"):
            subtitle += f" · há {format_uptime(time.time() - state['since'])}"
        self.status_row.set_title(label)
        self.status_row.set_subtitle(subtitle)

        icon_name, icon_color = STATUS_SF.get(status, ("stop.circle.fill", NEUTRAL))
        set_sf_icon(self.status_image, icon_name, 20, icon_color)
        if status in ("starting", "reconnecting"):
            self.status_prefix.set_visible_child_name("spinner")
            self.status_spinner.start()
        else:
            self.status_spinner.stop()
            self.status_prefix.set_visible_child_name("icon")

        active = status in ("connected", "starting", "reconnecting", "stopping")
        self.btn_connect.set_sensitive(not active)
        set_sf_label(self.btn_connect, "Tentar de novo" if status == "error" else "Conectar")
        self.btn_disconnect.set_sensitive(active and status != "stopping")

        self.relay_row.set_subtitle(cfg["server"] or "não configurado")
        agent_version = config.read_agent_version(config.effective_agent_path()) or "—"
        pid = state.get("pid")
        self.agent_row.set_subtitle(f"v{agent_version}" + (f" · PID {pid}" if pid else ""))

        self._mode_guard = True
        mode = state.get("mode") or config.mode_from_config(cfg)
        try:
            index = config.VISIBLE_MODES.index(mode)
        except ValueError:
            index = 0
        if self.mode_row.get_selected() != index:
            self.mode_row.set_selected(index)
        self.mode_row.set_subtitle(config.MODE_HELP.get(mode, ""))
        self._mode_guard = False

        error = state.get("error")
        if error:
            self._toast(error)
        if state.get("approval"):
            self._show_approval(state["approval"])
        elif self._approval_dialog is not None:
            self._close_approval()

        if cfg["server"] and cfg["token"] and self.stack.get_visible_child_name() == "setup":
            self.stack.set_visible_child_name("main")
        return False

    def _tick(self) -> bool:
        state = self.manager.state()
        if state.get("since") and state.get("status") in ("connected", "starting", "reconnecting"):
            self.status_row.set_subtitle(
                f"{state.get('hostname') or 'este PC'} · há {format_uptime(time.time() - state['since'])}"
            )
        return True

    def _tick_mode(self) -> bool:
        self.manager.refresh_mode()
        return True

    def _clear_logs(self, _button=None) -> None:
        self.manager.clear_logs()
        self.log_buffer.set_text("")
        self._log_lines = 0

    def _append_log(self, entry: dict, scroll: bool = True) -> None:
        text = str(entry.get("text", ""))
        if not text:
            return
        end = self.log_buffer.get_end_iter()
        if self.log_buffer.get_char_count():
            self.log_buffer.insert(end, "\n")
        stamp = time.strftime("%H:%M:%S", time.localtime(entry.get("ts") or time.time()))
        end = self.log_buffer.get_end_iter()
        self.log_buffer.insert_with_tags_by_name(end, stamp + "  ", "ts")
        end = self.log_buffer.get_end_iter()
        stream = entry.get("stream")
        if stream == "stderr":
            self.log_buffer.insert_with_tags_by_name(end, text, "err")
        elif stream == "app":
            self.log_buffer.insert_with_tags_by_name(end, text, "app")
        else:
            self.log_buffer.insert(end, text)
        self._log_lines += 1
        if self._log_lines > 500:
            start = self.log_buffer.get_start_iter()
            cut = self.log_buffer.get_iter_at_line(min(100, self.log_buffer.get_line_count() - 1))
            self.log_buffer.delete(start, cut)
            self._log_lines = max(0, self._log_lines - 100)
        if scroll:
            GLib.idle_add(self.log_view.scroll_to_iter, self.log_buffer.get_end_iter(), 0.0, False, 0.0, 0.0)

    def _on_log(self, entry: dict) -> bool:
        self._append_log(entry)
        return False

    # ------------------------------------------------------------ ações
    def _run(self, fn, on_done=None) -> None:
        def worker():
            try:
                result = fn()
            except Exception as exc:  # noqa: BLE001
                result = exc
            if on_done:
                GLib.idle_add(on_done, result)

        threading.Thread(target=worker, daemon=True).start()

    def _connect(self) -> None:
        cfg = config.read_config()
        if not cfg["server"] or not cfg["token"]:
            self._open_setup("existing")
            return
        self._toast("Conectando...")

        def done(result):
            if isinstance(result, Exception):
                self._toast("Falha ao conectar: " + str(result))
            return False

        self._run(self.manager.start, done)

    def _disconnect(self) -> None:
        self._toast("Desconectando...")
        self._run(self.manager.stop)

    def restart_agent(self) -> None:
        self._toast("Reiniciando o agente...")

        def work():
            self.manager.stop()
            self.manager.start()

        self._run(work)

    def _apply_mode(self, mode: str) -> None:
        self._toast(f"Mudando para {config.MODE_LABELS.get(mode, mode)}...")

        def done(result):
            if isinstance(result, Exception):
                self._toast("Falha ao mudar o modo: " + str(result))
            return False

        self._run(lambda: self.manager.set_mode(mode), done)

    def _on_mode_selected(self, _row, _pspec) -> None:
        if self._mode_guard:
            return
        index = self.mode_row.get_selected()
        if index < 0 or index >= len(config.VISIBLE_MODES):
            return
        mode = config.VISIBLE_MODES[index]
        if mode == "god":
            self._confirm_god(mode)
        else:
            self._apply_mode(mode)

    def _confirm_god(self, mode: str) -> None:
        dialog = Adw.AlertDialog(
            heading="Ativar o modo Deus?",
            body=(
                "A IA passa a executar todos os comandos sem pedir confirmação. "
                "A trava anticatástrofe, o escopo na home, a lixeira e o log continuam ativos."
            ),
        )
        dialog.add_response("cancel", "Cancelar")
        dialog.add_response("god", "Ativar modo Deus")
        dialog.set_response_appearance("god", Adw.ResponseAppearance.DESTRUCTIVE)
        dialog.set_close_response("cancel")

        def on_response(_dialog, response):
            if response == "god":
                self._apply_mode(mode)
            else:
                self._reset_mode_combo()

        dialog.connect("response", on_response)
        dialog.present(self)

    def _reset_mode_combo(self) -> None:
        mode = self.manager.state().get("mode", "off")
        self._mode_guard = True
        try:
            self.mode_row.set_selected(config.VISIBLE_MODES.index(mode))
        except ValueError:
            self.mode_row.set_selected(0)
        self._mode_guard = False

    # ------------------------------------------------------------ aprovação
    def _show_approval(self, request: dict) -> bool:
        if self._approval_dialog is not None:
            return False
        dialog = Adw.AlertDialog(
            heading="A IA quer rodar um comando",
            body="Revise o comando. Sem resposta em 60 segundos, ele é rejeitado.",
        )
        dialog.add_response("reject", "Rejeitar")
        dialog.add_response("approve", "Aprovar e rodar")
        dialog.set_response_appearance("approve", Adw.ResponseAppearance.SUGGESTED)
        dialog.set_default_response("approve")
        dialog.set_close_response("reject")

        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=10)
        meta = Gtk.Label(
            label=(
                f"Pasta: {request.get('cwd') or '—'}\n"
                f"Timeout: {request.get('timeoutMin') or 3} min"
            ),
            xalign=0,
            wrap=True,
        )
        meta.add_css_class("dim-label")
        command = Gtk.Label(label=request.get("command") or "—", xalign=0, wrap=True, selectable=True)
        command.add_css_class("monospace")
        frame = Gtk.Frame()
        frame.set_child(command)
        frame.set_margin_top(2)
        self._countdown = Gtk.Label(label="60s restantes", xalign=0)
        self._countdown.add_css_class("dim-label")
        box.append(meta)
        box.append(frame)
        box.append(self._countdown)
        dialog.set_extra_child(box)

        self._approval_dialog = dialog
        self._approval_deadline = time.time() + 60
        dialog.connect("response", self._on_approval_response)
        dialog.present(self)
        if self._approval_timer:
            GLib.source_remove(self._approval_timer)
        self._approval_timer = GLib.timeout_add(500, self._tick_approval)
        return False

    def _tick_approval(self) -> bool:
        if self._approval_dialog is None:
            return False
        remaining = max(0, int(self._approval_deadline - time.time()))
        self._countdown.set_text(f"{remaining}s restantes")
        if remaining <= 0:
            self._answer_approval(False)
            return False
        return True

    def _on_approval_response(self, _dialog, response) -> None:
        self._answer_approval(response == "approve")

    def _answer_approval(self, ok: bool) -> None:
        if self._approval_timer:
            GLib.source_remove(self._approval_timer)
            self._approval_timer = None
        if self._approval_dialog is not None:
            self._approval_dialog.close()
            self._approval_dialog = None
        self.manager.answer_approval(ok)
        self._toast("Comando aprovado." if ok else "Comando rejeitado.")

    def _close_approval(self) -> None:
        if self._approval_timer:
            GLib.source_remove(self._approval_timer)
            self._approval_timer = None
        if self._approval_dialog is not None:
            self._approval_dialog.close()
            self._approval_dialog = None

    # ------------------------------------------------------------- setup
    def _open_setup(self, start_tab: str = "existing") -> None:
        self._setup_dialog = SetupDialog(self, start_tab)
        self._setup_dialog.present(self)

    def open_settings(self) -> None:
        self._settings_dialog = SettingsDialog(self)
        self._settings_dialog.present(self)

    def check_update(self) -> None:
        if not os.environ.get("APPIMAGE"):
            self._toast("O auto-update só funciona no app empacotado (AppImage).")
            return
        self._toast("Verificando atualizações...")
        self.updater.check()

    def show_about(self) -> None:
        about = Adw.AboutDialog(
            application_name=APP_NAME,
            application_icon=APP_ID,
            version=APP_VERSION,
            developer_name="MicaelSanPedro",
            website="https://github.com/micsxnn/ponte-local",
            issue_url="https://github.com/micsxnn/ponte-local/issues",
            comments=(
                "Sua IA opera seu PC pelo chat. O agente roda no seu computador; "
                "o relay é hospedado por você."
            ),
        )
        about.set_license_type(Gtk.License.MIT)
        about.present(self)

    # ------------------------------------------------------------- updater
    def _first_update_check(self) -> bool:
        self.updater.check()
        return False

    def _periodic_update_check(self) -> bool:
        self.updater.check()
        return True

    def _on_update(self, status: dict) -> bool:
        state = status.get("state")
        version = status.get("version")
        if state in ("available", "downloading"):
            pct = status.get("progress")
            self.banner.set_title(
                f"Baixando atualização {version or ''}..."
                if state == "downloading"
                else f"Atualização {version or ''} disponível"
            )
            self.banner.set_button_label("")
            self.banner.set_revealed(True)
        elif state == "downloaded":
            self.banner.set_title(f"Atualização {version or ''} pronta")
            self.banner.set_button_label("Reiniciar e atualizar")
            self.banner.set_revealed(True)
        elif state == "error":
            self.banner.set_revealed(False)
            if status.get("error"):
                self._toast("Auto-update: " + status["error"])
        else:
            self.banner.set_revealed(False)
        return False

    def _on_install_update(self, _banner=None) -> None:
        status = self.updater.get_status()
        if status.get("state") != "downloaded":
            self.check_update()
            return
        dialog = Adw.AlertDialog(
            heading="Reiniciar e atualizar?",
            body="O agente será desconectado, o AppImage será substituído e o app vai reabrir.",
        )
        dialog.add_response("cancel", "Agora não")
        dialog.add_response("update", "Reiniciar")
        dialog.set_response_appearance("update", Adw.ResponseAppearance.SUGGESTED)
        dialog.set_close_response("cancel")

        def on_response(_dialog, response):
            if response != "update":
                return
            self._toast("Aplicando atualização...")

            def work():
                self.manager.stop()
                ok, detail = self.updater.install()
                if not ok:
                    GLib.idle_add(self._toast, detail)
                    return
                self._quitting = True
                os.execv(detail, [detail])

            threading.Thread(target=work, daemon=True).start()

        dialog.connect("response", on_response)
        dialog.present(self)

    def _on_agent_update(self, info: dict) -> bool:
        if info.get("applied"):
            self._toast("Agente atualizado. Reconecte para usar a versão nova.")
        else:
            self._toast("Nova versão do agente baixada. Desconecte e conecte para aplicar.")
        return False

    # --------------------------------------------------------------- saída
    def request_quit(self) -> None:
        if self._quitting:
            return
        status = self.manager.state().get("status")
        if status in ("connected", "starting", "reconnecting"):
            dialog = Adw.AlertDialog(
                heading="Desconectar e sair?",
                body="O agente vai parar de rodar no seu PC até você abrir o app de novo.",
            )
            dialog.add_response("cancel", "Cancelar")
            dialog.add_response("quit", "Desconectar e sair")
            dialog.set_response_appearance("quit", Adw.ResponseAppearance.DESTRUCTIVE)
            dialog.set_close_response("cancel")

            def on_response(_dialog, response):
                if response == "quit":
                    self._do_quit()

            dialog.connect("response", on_response)
            dialog.present(self)
            return
        self._do_quit()

    def _do_quit(self) -> None:
        if self._quitting:
            return
        self._quitting = True

        # para o agente e, se houver atualização baixada, aplica antes de sair
        def work():
            update = self.updater.get_status()
            self.manager.stop()
            if update.get("state") == "downloaded":
                self.updater.install()
            GLib.idle_add(self.app.quit)

        threading.Thread(target=work, daemon=True).start()

    def _on_close_requested(self, _window) -> bool:
        if self._quitting:
            return False
        self.request_quit()
        return True

    # --------------------------------------------------------------- util
    def _toast(self, message: str) -> None:
        self.toasts.add_toast(Adw.Toast.new(message))


class SetupDialog(Adw.Dialog):
    def __init__(self, window: MainWindow, start_tab: str = "existing"):
        super().__init__()
        self.window = window
        self.set_title("Configurar a ponte")
        self.set_content_width(640)
        self.set_content_height(720)
        self.tokens = {"admin": config.generate_token(32), "agent": config.generate_token(32)}

        self.header = Adw.HeaderBar()
        toolbar = Adw.ToolbarView()
        toolbar.add_top_bar(self.header)
        self.stack = Gtk.Stack(transition_type=Gtk.StackTransitionType.SLIDE_LEFT_RIGHT)
        self.stack.add_named(self._build_choose(), "choose")
        self.stack.add_named(self._build_existing(), "existing")
        self.stack.add_named(self._build_create(), "create")
        toolbar.set_content(self.stack)
        self.set_child(toolbar)
        self.stack.set_visible_child_name(start_tab if start_tab in ("existing", "create") else "choose")

    def _build_choose(self) -> Gtk.Widget:
        page = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12, halign=Gtk.Align.CENTER)
        page.set_valign(Gtk.Align.CENTER)
        page.set_vexpand(True)
        page.append(sf_icon("server.rack", 56, ACCENT))
        title = Gtk.Label(label="Como você quer começar?")
        title.add_css_class("title-1")
        description = Gtk.Label(
            label=(
                "Se você já tem a URL do relay e o token desta máquina, conecte agora. "
                "Se ainda não tem, o app gera os tokens e mostra o passo a passo."
            ),
            wrap=True,
            justify=Gtk.Justification.CENTER,
            max_width_chars=46,
        )
        description.add_css_class("dim-label")
        buttons = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=10, halign=Gtk.Align.CENTER)
        existing = sf_button("Já tenho uma ponte", "link", NEUTRAL)
        existing.connect("clicked", lambda _b: self.stack.set_visible_child_name("existing"))
        create = sf_button("Criar uma ponte", "plus", WHITE)
        create.add_css_class("suggested-action")
        create.connect("clicked", lambda _b: self.stack.set_visible_child_name("create"))
        buttons.append(existing)
        buttons.append(create)
        page.append(title)
        page.append(description)
        page.append(buttons)
        return page

    def _build_existing(self) -> Gtk.Widget:
        page = Adw.PreferencesPage()
        group = Adw.PreferencesGroup(title="Conexão", description="Dados que você recebeu de quem hospedou o relay.")
        cfg = config.read_config()
        self.existing_server = Adw.EntryRow(title="URL pública do relay")
        self.existing_server.set_text(cfg["server"])
        self.existing_token = Adw.PasswordEntryRow(title="Token desta máquina")
        self.existing_home = Adw.EntryRow(title="Pasta de trabalho (opcional)")
        self.existing_home.set_text(cfg["home"])
        group.add(self.existing_server)
        group.add(self.existing_token)
        group.add(self.existing_home)
        group.add(self._connect_box(self._save_existing))
        page.add(group)
        return page

    def _build_create(self) -> Gtk.Widget:
        page = Adw.PreferencesPage()

        group = Adw.PreferencesGroup(
            title="1. Publique o relay",
            description="VPS, Railway, Render ou outro host com HTTPS. O app não hospeda o relay.",
        )
        guide = Adw.ActionRow(title="Guia do relay", subtitle="Passo a passo no README do projeto")
        guide_btn = sf_button("Abrir", "arrow.up.right.square", NEUTRAL)
        guide_btn.set_valign(Gtk.Align.CENTER)
        guide_btn.connect("clicked", lambda _b: open_url(README_URL))
        guide.add_suffix(guide_btn)
        group.add(guide)
        page.add(group)

        tokens = Adw.PreferencesGroup(
            title="2. Tokens",
            description="Cole este bloco no .env do relay. O token da máquina fica só neste app.",
        )
        self.admin_token_row = Adw.ActionRow(title="Token do admin (para a IA)")
        self.agent_token_row = Adw.ActionRow(title="Token da máquina (para este app)")
        self._render_token_rows()
        for row, kind in ((self.admin_token_row, "admin"), (self.agent_token_row, "agent")):
            copy_btn = sf_button("Copiar", "document.on.document", NEUTRAL)
            copy_btn.set_valign(Gtk.Align.CENTER)
            copy_btn.connect("clicked", lambda _b, k=kind: self._copy_token(k))
            row.add_suffix(copy_btn)
            tokens.add(row)
        regen = sf_button("Gerar novos tokens", "arrow.clockwise", NEUTRAL)
        regen.connect("clicked", lambda _b: self._regen_tokens())
        tokens.add(self._button_box(regen))
        self.env_view = Gtk.TextView(
            editable=False,
            cursor_visible=False,
            monospace=True,
            top_margin=10,
            bottom_margin=10,
            left_margin=10,
            right_margin=10,
        )
        self.env_view.get_buffer().set_text(self._env_block())
        env_scroll = Gtk.ScrolledWindow()
        env_scroll.set_min_content_height(86)
        env_scroll.set_child(self.env_view)
        env_frame = Gtk.Frame()
        env_frame.set_child(env_scroll)
        tokens.add(env_frame)
        copy_env = sf_button("Copiar bloco .env", "document.on.document", NEUTRAL)
        copy_env.connect("clicked", lambda _b: clip(self._env_block()))
        tokens.add(self._button_box(copy_env))
        page.add(tokens)

        connect_group = Adw.PreferencesGroup(
            title="3. Conecte",
            description="Depois de publicar o relay, cole a URL pública e o token da máquina.",
        )
        self.create_server = Adw.EntryRow(title="URL pública do relay")
        self.create_server.set_text(config.read_config()["server"])
        self.create_token = Adw.PasswordEntryRow(title="Token desta máquina")
        self.create_token.set_text(self.tokens["agent"])
        connect_group.add(self.create_server)
        connect_group.add(self.create_token)
        connect_group.add(self._connect_box(self._save_create))
        page.add(connect_group)
        return page

    def _connect_box(self, callback) -> Gtk.Widget:
        box = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=8, halign=Gtk.Align.END)
        box.set_margin_top(12)
        button = sf_button("Conectar", "play.fill", WHITE)
        button.add_css_class("suggested-action")
        button.connect("clicked", lambda _b: callback())
        box.append(button)
        return box

    def _button_box(self, button: Gtk.Button) -> Gtk.Widget:
        box = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, halign=Gtk.Align.START)
        box.set_margin_top(6)
        box.append(button)
        return box

    def _render_token_rows(self) -> None:
        self.admin_token_row.set_subtitle(self.tokens["admin"])
        self.agent_token_row.set_subtitle(self.tokens["agent"])

    def _env_block(self) -> str:
        return f"PONTE_ADMIN_TOKEN={self.tokens['admin']}\nPONTE_TOKEN_MAQUINA_1={self.tokens['agent']}"

    def _regen_tokens(self) -> None:
        self.tokens = {"admin": config.generate_token(32), "agent": config.generate_token(32)}
        self._render_token_rows()
        self.env_view.get_buffer().set_text(self._env_block())
        self.create_token.set_text(self.tokens["agent"])

    def _copy_token(self, kind: str) -> None:
        clip(self.tokens[kind])
        self.window._toast("Token copiado.")

    def _save_existing(self) -> None:
        server = self.existing_server.get_text().strip()
        token = self.existing_token.get_text()
        home = self.existing_home.get_text().strip()
        if not server:
            self.window._toast("Informe a URL pública do relay.")
            return
        if not token and not config.read_config()["token"]:
            self.window._toast("Informe o token desta máquina.")
            return
        cfg = config.merge_config(config.read_config(), {"server": server, "token": token, "home": home})
        config.write_config(cfg)
        self.close()
        self.window._refresh_view()
        self.window._connect()

    def _save_create(self) -> None:
        server = self.create_server.get_text().strip()
        token = self.create_token.get_text()
        if not server:
            self.window._toast("Informe a URL pública do relay.")
            return
        if not token:
            self.window._toast("Informe o token desta máquina.")
            return
        cfg = config.merge_config(config.read_config(), {"server": server, "token": token})
        config.write_config(cfg)
        self.close()
        self.window._refresh_view()
        self.window._connect()


class SettingsDialog(Adw.PreferencesDialog):
    def __init__(self, window: MainWindow):
        super().__init__()
        self.window = window
        self.set_title("Configurações")
        page = Adw.PreferencesPage()

        group = Adw.PreferencesGroup(title="Conexão", description="A mesma config usada pelo CLI.")
        self.server_row = Adw.EntryRow(title="URL pública do relay")
        self.token_row = Adw.PasswordEntryRow(title="Token desta máquina")
        self.home_row = Adw.EntryRow(title="Pasta de trabalho")
        cfg = config.read_config()
        self.server_row.set_text(cfg["server"])
        self.home_row.set_text(cfg["home"])
        self.token_row.set_tooltip_text("Deixe em branco para manter o token atual.")
        group.add(self.server_row)
        group.add(self.token_row)
        group.add(self.home_row)
        save = sf_button("Salvar", "checkmark", WHITE)
        save.add_css_class("suggested-action")
        save.connect("clicked", lambda _b: self._save())
        box = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, halign=Gtk.Align.END)
        box.set_margin_top(12)
        box.append(save)
        group.add(box)
        page.add(group)

        about_group = Adw.PreferencesGroup(title="Sobre")
        self.app_row = Adw.ActionRow(title="Aplicativo", subtitle=APP_VERSION)
        self.agent_row = Adw.ActionRow(
            title="Agente",
            subtitle="v" + (config.read_agent_version(config.effective_agent_path()) or "—"),
        )
        self.data_row = Adw.ActionRow(title="Pasta de dados", subtitle=str(config.data_dir()))
        about_group.add(self.app_row)
        about_group.add(self.agent_row)
        about_group.add(self.data_row)
        actions = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=6)
        actions.set_margin_top(12)
        check = sf_button("Verificar atualizações", "arrow.clockwise", NEUTRAL)
        check.connect("clicked", lambda _b: self.window.check_update())
        open_data = sf_button("Abrir pasta", "folder", NEUTRAL)
        open_data.connect("clicked", lambda _b: open_folder(config.data_dir()))
        quit_btn = sf_button("Sair do app", "power", RED)
        quit_btn.add_css_class("destructive-action")
        quit_btn.connect("clicked", lambda _b: self.window.request_quit())
        actions.append(check)
        actions.append(open_data)
        actions.append(quit_btn)
        about_group.add(actions)
        page.add(about_group)
        self.add(page)

    def _save(self) -> None:
        server = self.server_row.get_text().strip()
        token = self.token_row.get_text()
        home = self.home_row.get_text().strip()
        if not server:
            self.window._toast("Informe a URL do relay.")
            return
        before = config.read_config()
        after = config.merge_config(before, {"server": server, "token": token, "home": home})
        config.write_config(after)
        changed = (before["server"], before["token"], before["home"]) != (
            after["server"],
            after["token"],
            after["home"],
        )
        self.close()
        self.window._refresh_view()
        self.window._toast("Configuração salva.")
        if changed and self.window.manager.state().get("status") in ("connected", "starting", "reconnecting"):
            self.window.restart_agent()
