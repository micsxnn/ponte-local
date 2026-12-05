"""Ícones SF Symbols (Apple), renderizados como SVG em runtime."""

from __future__ import annotations

import gi

gi.require_version("Gtk", "4.0")
gi.require_version("GdkPixbuf", "2.0")

from gi.repository import GdkPixbuf, Gio, GLib, Gtk  # noqa: E402

from . import config  # noqa: E402

NEUTRAL = "#8e8e93"
ACCENT = "#0a84ff"
GREEN = "#28cd41"
RED = "#ff3b30"
AMBER = "#ff9f0a"
WHITE = "#ffffff"

_cache: dict[tuple[str, str], GdkPixbuf.Pixbuf] = {}


def _pixbuf(name: str, color: str) -> GdkPixbuf.Pixbuf | None:
    key = (name, color)
    if key in _cache:
        return _cache[key]
    path = config.resource_path("icons") / (name + ".svg")
    try:
        text = path.read_text(encoding="utf-8")
    except OSError:
        return None
    text = text.replace("fill='black'", f"fill='{color}'")
    text = text.replace("stroke='black'", f"stroke='{color}'")
    text = text.replace('fill="black"', f'fill="{color}"')
    text = text.replace('stroke="black"', f'stroke="{color}"')
    text = text.replace("fill='currentColor'", f"fill='{color}'")
    text = text.replace('fill="currentColor"', f'fill="{color}"')
    try:
        stream = Gio.MemoryInputStream.new_from_bytes(GLib.Bytes.new(text.encode("utf-8")))
        pixbuf = GdkPixbuf.Pixbuf.new_from_stream(stream, None)
    except Exception:
        return None
    _cache[key] = pixbuf
    return pixbuf


def sf_icon(name: str, size: int = 16, color: str = NEUTRAL) -> Gtk.Image:
    pixbuf = _pixbuf(name, color)
    if pixbuf is None:
        return Gtk.Image(icon_name="image-missing-symbolic")
    image = Gtk.Image.new_from_pixbuf(pixbuf)
    image.set_pixel_size(size)
    return image


def set_sf_icon(image: Gtk.Image, name: str, size: int = 16, color: str = NEUTRAL) -> bool:
    pixbuf = _pixbuf(name, color)
    if pixbuf is None:
        image.set_from_icon_name("image-missing-symbolic")
        return False
    image.set_from_pixbuf(pixbuf)
    image.set_pixel_size(size)
    return True


def sf_button(label: str, icon: str | None = None, color: str = NEUTRAL) -> Gtk.Button:
    button = Gtk.Button()
    box = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=6, halign=Gtk.Align.CENTER)
    if icon:
        box.append(sf_icon(icon, 16, color))
    text = Gtk.Label(label=label)
    box.append(text)
    button.set_child(box)
    return button


def set_sf_label(button: Gtk.Button, label: str) -> None:
    child = button.get_child()
    widget = child.get_first_child() if child is not None else None
    while widget is not None:
        if isinstance(widget, Gtk.Label):
            widget.set_text(label)
            return
        widget = widget.get_next_sibling()
    button.set_label(label)


__all__ = [
    "NEUTRAL",
    "ACCENT",
    "GREEN",
    "RED",
    "AMBER",
    "WHITE",
    "sf_icon",
    "set_sf_icon",
    "sf_button",
    "set_sf_label",
]
