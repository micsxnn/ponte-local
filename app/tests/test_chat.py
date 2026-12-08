import base64
import json
import os
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from ponte_local import config
from ponte_local.chat import ChatClient, ChatError, encode_image

TOKEN = "token-teste"
IMAGE_BYTES = b"\xff\xd8\xff\xe0" + b"imagem-falsa" * 8


class FakeRelay(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *_args):
        pass

    def _json(self, status, payload):
        corpo = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def _autorizado(self):
        if self.headers.get("x-ponte-token") != TOKEN:
            self._json(401, {"ok": False, "error": "Token inválido ou ausente"})
            return False
        return True

    def do_POST(self):
        if not self._autorizado():
            return
        if self.path != "/api/ponte/chat":
            self._json(404, {"ok": False, "error": "não encontrado"})
            return
        tamanho = int(self.headers.get("content-length") or 0)
        body = json.loads(self.rfile.read(tamanho).decode("utf-8"))
        self.server.recebidos.append(body)
        mensagem = {
            "id": len(self.server.recebidos),
            "lane": "pc",
            "from": "user",
            "kind": body.get("kind"),
            "ts": 1700000000000,
        }
        if body.get("text"):
            mensagem["text"] = body["text"]
        if body.get("image"):
            imagem = body["image"]
            dados = base64.b64decode(imagem["data"])
            self.server.imagens.append(dados)
            mensagem["image"] = {
                "mime": imagem["mime"],
                "name": imagem["name"],
                "size": len(dados),
            }
        self._json(200, {"ok": True, "message": mensagem})

    def do_GET(self):
        if not self._autorizado():
            return
        if self.path.startswith("/api/ponte/chat/image"):
            from urllib.parse import parse_qs, urlparse

            consulta = parse_qs(urlparse(self.path).query)
            indice = int(consulta.get("id", ["0"])[0]) - 1
            if not (0 <= indice < len(self.server.imagens)):
                self._json(404, {"ok": False, "error": "imagem não encontrada"})
                return
            corpo = self.server.imagens[indice]
            self.send_response(200)
            self.send_header("content-type", "image/jpeg")
            self.send_header("content-length", str(len(corpo)))
            self.end_headers()
            self.wfile.write(corpo)
            return
        if self.path.startswith("/api/ponte/chat"):
            from urllib.parse import parse_qs, urlparse

            consulta = parse_qs(urlparse(self.path).query)
            since = int(consulta.get("since", ["0"])[0])
            mensagens = [m for m in self.server.mensagens if m["id"] > since]
            last_id = max([m["id"] for m in self.server.mensagens] or [0])
            self._json(200, {"ok": True, "messages": mensagens, "lastId": last_id, "lane": "pc"})
            return
        self._json(404, {"ok": False, "error": "não encontrado"})


class ChatTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ["PONTE_HOME"] = self.tmp.name
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), FakeRelay)
        self.server.recebidos = []
        self.server.imagens = []
        self.server.mensagens = []
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)
        config.write_config(
            {
                "server": f"http://127.0.0.1:{self.server.server_address[1]}",
                "token": TOKEN,
                "home": self.tmp.name,
            }
        )
        self.client = ChatClient()

    def tearDown(self):
        os.environ.pop("PONTE_HOME", None)
        self.tmp.cleanup()

    def test_envia_texto(self):
        mensagem = self.client.send("olá IA")
        self.assertEqual(mensagem["kind"], "text")
        self.assertEqual(mensagem["text"], "olá IA")
        self.assertEqual(mensagem["from"], "user")
        self.assertEqual(self.server.recebidos[0], {"kind": "text", "text": "olá IA"})

    def test_envia_imagem_com_base64(self):
        imagem = {
            "mime": "image/jpeg",
            "name": "foto.jpg",
            "data": base64.b64encode(IMAGE_BYTES).decode("ascii"),
            "size": len(IMAGE_BYTES),
        }
        mensagem = self.client.send("", imagem)
        self.assertEqual(mensagem["kind"], "image")
        self.assertEqual(mensagem["image"]["name"], "foto.jpg")
        self.assertEqual(mensagem["image"]["size"], len(IMAGE_BYTES))
        enviado = self.server.recebidos[0]
        self.assertEqual(enviado["image"]["mime"], "image/jpeg")
        self.assertEqual(base64.b64decode(enviado["image"]["data"]), IMAGE_BYTES)
        self.assertNotIn("text", enviado)

    def test_poll_mensagens_user_e_ai(self):
        self.server.mensagens = [
            {"id": 1, "lane": "pc", "from": "user", "kind": "text", "text": "oi", "ts": 1},
            {"id": 2, "lane": "pc", "from": "ai", "kind": "text", "text": "olá", "ts": 2},
        ]
        payload = self.client.poll(0)
        self.assertTrue(payload["ok"])
        self.assertEqual([m["from"] for m in payload["messages"]], ["user", "ai"])
        self.assertEqual(payload["lastId"], 2)
        self.assertEqual(self.client.poll(2)["messages"], [])

    def test_fetch_image(self):
        self.server.imagens = [IMAGE_BYTES]
        self.assertEqual(self.client.fetch_image(1), IMAGE_BYTES)
        self.assertIsNone(self.client.fetch_image(99))

    def test_erro_do_relay_vira_runtime_error(self):
        config.write_config({**config.read_config(), "token": "errado"})
        with self.assertRaises(ChatError) as ctx:
            self.client.poll(0)
        self.assertEqual(ctx.exception.status, 401)
        self.assertIn("Token inválido", str(ctx.exception))

    def test_encode_image_reduz_e_vira_jpeg(self):
        import gi

        gi.require_version("GdkPixbuf", "2.0")
        from gi.repository import GdkPixbuf

        origem = Path(self.tmp.name) / "grande.png"
        pixbuf = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, True, 8, 2400, 1200)
        pixbuf.fill(0x336699FF)
        pixbuf.savev(str(origem), "png", [], [])

        resultado = encode_image(origem, max_side=800)
        self.assertEqual(resultado["mime"], "image/jpeg")
        self.assertEqual(resultado["name"], "grande.jpg")
        self.assertLessEqual(resultado["pixbuf"].get_width(), 800)
        self.assertLessEqual(resultado["pixbuf"].get_height(), 800)
        self.assertEqual(base64.b64decode(resultado["data"])[:2], b"\xff\xd8")
        self.assertEqual(len(base64.b64decode(resultado["data"])), resultado["size"])

    def test_encode_image_rejeita_arquivo_invalido(self):
        ruim = Path(self.tmp.name) / "nao-e-imagem.png"
        ruim.write_bytes(b"isto nao e uma imagem")
        with self.assertRaises(ValueError):
            encode_image(ruim)


if __name__ == "__main__":
    unittest.main()
