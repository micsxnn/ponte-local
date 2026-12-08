"""Conversa ao vivo com a IA pelo relay (texto + imagens).

O app fala com o relay usando o token DESTA máquina (`x-ponte-token`). A
configuração é relida a cada chamada, então mudar a URL/token nas
configurações vale na hora, sem reiniciar o app.
"""

from __future__ import annotations

import base64
import json
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from . import config

CHAT_PATH = "/api/ponte/chat"
TIMEOUT_S = 20
MAX_BASE64 = 6 * 1024 * 1024  # 6 MB de base64 (~4,5 MB de imagem)
MAX_SIDE = 1600
JPEG_QUALITY = 82


class ChatError(RuntimeError):
    """Erro do relay (ou de rede) com o status HTTP quando existir."""

    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


def _pixbuf_module():
    import gi

    gi.require_version("GdkPixbuf", "2.0")
    from gi.repository import GdkPixbuf

    return GdkPixbuf


def _flatten(pixbuf):
    """JPEG não tem canal alpha: achata a imagem sobre fundo branco."""
    if not pixbuf.get_has_alpha():
        return pixbuf
    GdkPixbuf = _pixbuf_module()
    flat = GdkPixbuf.Pixbuf.new(
        GdkPixbuf.Colorspace.RGB, False, 8, pixbuf.get_width(), pixbuf.get_height()
    )
    flat.fill(0xFFFFFFFF)
    pixbuf.composite(
        flat,
        0,
        0,
        pixbuf.get_width(),
        pixbuf.get_height(),
        0,
        0,
        1.0,
        1.0,
        GdkPixbuf.InterpType.NEAREST,
        255,
    )
    return flat


def _scale_to_fit(pixbuf, max_side: int):
    GdkPixbuf = _pixbuf_module()
    width, height = pixbuf.get_width(), pixbuf.get_height()
    if width <= 0 or height <= 0:
        return pixbuf
    scale = min(1.0, float(max_side) / float(max(width, height)))
    if scale >= 1.0:
        return pixbuf
    new_width = max(1, int(round(width * scale)))
    new_height = max(1, int(round(height * scale)))
    return pixbuf.scale_simple(new_width, new_height, GdkPixbuf.InterpType.BILINEAR)


def encode_image(path, max_side: int = MAX_SIDE, quality: int = JPEG_QUALITY) -> dict:
    """Lê uma imagem, reduz para caber em `max_side` e devolve JPEG em base64."""
    GdkPixbuf = _pixbuf_module()
    source = Path(path)
    try:
        pixbuf = GdkPixbuf.Pixbuf.new_from_file(str(source))
    except Exception as exc:  # noqa: BLE001 - qualquer falha vira ValueError
        raise ValueError("não consegui abrir a imagem") from exc
    if pixbuf is None:
        raise ValueError("não consegui abrir a imagem")

    pixbuf = _flatten(_scale_to_fit(pixbuf, max_side))
    try:
        ok, raw = GdkPixbuf.Pixbuf.save_to_bufferv(
            pixbuf, "jpeg", ["quality"], [str(int(quality))]
        )
    except Exception as exc:  # noqa: BLE001
        raise ValueError("não consegui converter a imagem para JPEG") from exc
    if not ok or not raw:
        raise ValueError("não consegui converter a imagem para JPEG")
    data = bytes(raw)

    encoded = base64.b64encode(data).decode("ascii")
    if len(encoded) > MAX_BASE64:
        raise ValueError("imagem grande demais (máx. 6 MB depois de converter)")

    name = source.with_suffix(".jpg").name or "imagem.jpg"
    return {
        "mime": "image/jpeg",
        "name": name,
        "data": encoded,
        "size": len(data),
        "pixbuf": pixbuf,
    }


def _error_message(raw: bytes, status: int) -> str:
    try:
        payload = json.loads(raw.decode("utf-8"))
    except Exception:  # noqa: BLE001 - 404 de relay antigo vem em HTML
        payload = None
    if isinstance(payload, dict) and payload.get("error"):
        return str(payload["error"])
    if status in (404, 405, 501):
        return "o relay não tem a conversa (atualize o relay)"
    return f"o relay respondeu {status}"


class ChatClient:
    """Cliente fino do contrato `/api/ponte/chat` do relay."""

    def _base(self) -> tuple[str, str]:
        cfg = config.read_config()
        server = str(cfg.get("server") or "").rstrip("/")
        token = str(cfg.get("token") or "")
        if not server or not token:
            raise ChatError("configure a URL do relay e o token antes de conversar")
        return server, token

    def _request(
        self,
        method: str,
        suffix: str = "",
        body: dict | None = None,
        query: dict | None = None,
    ) -> tuple[bytes, str]:
        server, token = self._base()
        url = server + CHAT_PATH + suffix
        if query:
            url += "?" + urllib.parse.urlencode(query)

        headers = {"x-ponte-token": token, "accept": "application/json"}
        data = None
        if body is not None:
            data = json.dumps(body, ensure_ascii=False).encode("utf-8")
            headers["content-type"] = "application/json"

        request = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(request, timeout=TIMEOUT_S) as response:
                return response.read(), response.headers.get("content-type", "")
        except urllib.error.HTTPError as exc:
            raw = b""
            try:
                raw = exc.read()
            except Exception:  # noqa: BLE001
                pass
            finally:
                try:
                    exc.close()
                except Exception:  # noqa: BLE001
                    pass
            raise ChatError(_error_message(raw, exc.code), exc.code) from exc
        except urllib.error.URLError as exc:
            raise ChatError("relay indisponível: " + str(getattr(exc, "reason", exc))) from exc
        except (TimeoutError, OSError) as exc:
            raise ChatError("relay indisponível: " + str(exc)) from exc

    @staticmethod
    def _json(raw: bytes) -> dict:
        try:
            payload = json.loads(raw.decode("utf-8"))
        except Exception as exc:  # noqa: BLE001
            raise ChatError("resposta inválida do relay") from exc
        if not isinstance(payload, dict):
            raise ChatError("resposta inválida do relay")
        if not payload.get("ok"):
            raise ChatError(str(payload.get("error") or "o relay recusou a mensagem"))
        return payload

    def send(self, text: str | None = None, image: dict | None = None) -> dict:
        """Envia texto e/ou imagem; devolve a mensagem criada pelo relay."""
        body: dict = {}
        text = (text or "").strip()
        if image:
            body["kind"] = "image"
            body["image"] = {
                "mime": image.get("mime") or "image/jpeg",
                "name": image.get("name") or "imagem.jpg",
                "data": image.get("data") or "",
            }
            if text:
                body["text"] = text
        else:
            if not text:
                raise ChatError("mensagem vazia")
            body["kind"] = "text"
            body["text"] = text

        raw, _ctype = self._request("POST", body=body)
        payload = self._json(raw)
        message = payload.get("message")
        return message if isinstance(message, dict) else {}

    def poll(self, since: int = 0) -> dict:
        """Busca mensagens com id > `since` (user e ai)."""
        raw, _ctype = self._request("GET", query={"since": int(since)})
        return self._json(raw)

    def fetch_image(self, message_id: int) -> bytes | None:
        """Baixa os bytes da imagem de uma mensagem; None se não der."""
        try:
            raw, _ctype = self._request("GET", "/image", query={"id": int(message_id)})
        except Exception:  # noqa: BLE001 - a UI mostra "imagem indisponível"
            return None
        return raw or None


__all__ = ["ChatClient", "ChatError", "encode_image"]
