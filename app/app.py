#!/usr/bin/env python3
"""Entrada do Ponte Local (interface nativa GTK4/libadwaita)."""

from __future__ import annotations

import sys

import gi

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")

from gi.repository import Adw, Gdk, Gio, Gtk  # noqa: E402

from ponte_local import config  # noqa: E402
from ponte_local.agent import AgentManager  # noqa: E402
from ponte_local.ui import MainWindow  # noqa: E402
from ponte_local.version import APP_ID, APP_NAME, APP_VERSION  # noqa: E402


class PonteApplication(Adw.Application):
    def __init__(self):
        super().__init__(application_id=APP_ID, flags=Gio.ApplicationFlags.DEFAULT_FLAGS)
        self.window: MainWindow | None = None

    def do_startup(self):
        Adw.Application.do_startup(self)
        self._load_css()
        self._add("settings", self._settings)
        self._add("check-update", self._check_update)
        self._add("about", self._about)
        self._add("quit", self._quit)
        self.set_accels_for_action("app.settings", ["<primary>comma"])
        self.set_accels_for_action("app.check-update", ["<primary>r"])
        self.set_accels_for_action("app.quit", ["<primary>q"])

    @staticmethod
    def _load_css() -> None:
        provider = Gtk.CssProvider()
        provider.load_from_data(
            ".compact-button { padding: 2px 10px; min-height: 0; }\n"
            ".chat-card { padding: 10px 12px; }\n"
        )
        display = Gdk.Display.get_default()
        if display is not None:
            Gtk.StyleContext.add_provider_for_display(
                display, provider, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION
            )

    def _add(self, name: str, callback) -> None:
        action = Gio.SimpleAction.new(name, None)
        action.connect("activate", callback)
        self.add_action(action)

    def do_activate(self):
        if self.window is None:
            self.window = MainWindow(self)
        self.window.present()

    def do_shutdown(self):
        if self.window is not None:
            self.window.dispose()
            self.window.manager.dispose()
            self.window = None
        Adw.Application.do_shutdown(self)

    def _settings(self, *_args):
        if self.window:
            self.window.open_settings()

    def _check_update(self, *_args):
        if self.window:
            self.window.check_update()

    def _about(self, *_args):
        if self.window:
            self.window.show_about()

    def _quit(self, *_args):
        if self.window:
            self.window.request_quit()
        else:
            self.quit()


def selftest() -> int:
    """Smoke test para o AppImage: usa o Node e o agent.js empacotados."""
    import threading

    config.sync_bundled_agent()
    connected = threading.Event()

    def on_state(state):
        print("SELFTEST_STATE", state["status"], state["mode"], state.get("pid"))
        if state["status"] == "connected":
            connected.set()

    manager = AgentManager(on_state=on_state)
    manager.start()
    ok = connected.wait(20)
    print("SELFTEST", "OK" if ok else "FALHOU", manager.state())
    manager.stop()
    return 0 if ok else 1


def main() -> int:
    if "--version" in sys.argv or "-v" in sys.argv:
        print(APP_VERSION)
        return 0
    if "--help" in sys.argv or "-h" in sys.argv:
        print(f"{APP_NAME} {APP_VERSION}")
        print("Uso: ponte-local-app [--version]")
        return 0
    config.sync_bundled_agent()
    if "--selftest" in sys.argv:
        return selftest()
    app = PonteApplication()
    return app.run([sys.argv[0]])


if __name__ == "__main__":
    raise SystemExit(main())
