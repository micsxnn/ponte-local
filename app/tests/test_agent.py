import json
import os
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from ponte_local import config
from ponte_local.agent import AgentManager


class FakeRelay(BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def do_GET(self):
        corpo = json.dumps({"ok": True, "commands": [], "nextCursor": 0, "pollMs": 250}).encode()
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def do_POST(self):
        tamanho = int(self.headers.get("content-length") or 0)
        self.rfile.read(tamanho)
        corpo = b'{"ok":true}'
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)


class AgentTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        os.environ["PONTE_HOME"] = self.tmp.name
        self.manager = None

    def tearDown(self):
        if self.manager:
            self.manager.stop()
        os.environ.pop("PONTE_HOME", None)
        self.tmp.cleanup()

    def _config(self, server="http://127.0.0.1:9"):
        config.write_config(
            {
                **config.read_config(),
                "server": server,
                "token": "token-teste",
                "home": self.tmp.name,
                "run": True,
                "auto": True,
            }
        )

    def test_conecta_em_relay_falso_e_para(self):
        srv = HTTPServer(("127.0.0.1", 0), FakeRelay)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        self.addCleanup(srv.server_close)
        self.addCleanup(srv.shutdown)
        self._config(f"http://127.0.0.1:{srv.server_address[1]}")

        conectado = threading.Event()
        self.manager = AgentManager(on_state=lambda s: conectado.set() if s["status"] == "connected" else None)
        self.manager.start()
        self.assertTrue(conectado.wait(15), self.manager.state())
        self.assertEqual(self.manager.state()["status"], "connected")
        self.manager.stop()
        self.assertEqual(self.manager.state()["status"], "stopped")

    def test_aprova_comando_supervisionado(self):
        self._config()
        fake = Path(self.tmp.name) / "agent.js"
        fake.write_text(
            'const VERSION = "1.20.3";\n'
            'const linhas = [\n'
            '"╔═══════════════════════════════════════════════════════╗",\n'
            '"║  PEDIDO DE COMANDO — MODO SUPERVISIONADO              ║",\n'
            '"╚═══════════════════════════════════════════════════════╝",\n'
            '"  Diretório: /home/teste",\n'
            '"  Timeout  : 3 min",\n'
            '"  ┌── comando proposto pela IA ──────────────",\n'
            '"  │ echo oi",\n'
            '"  └───────────────────────────────────────",\n'
            "];\n"
            "(async () => { for (const l of linhas) { process.stdout.write(l + '\\n'); "
            "await new Promise(r => setTimeout(r, 25)); } process.stdin.resume(); "
            "process.stdin.on('data', d => console.log('RESPOSTA:' + String(d).trim())); })();\n"
            "setInterval(() => {}, 1000);\n",
            encoding="utf-8",
        )

        pedido = {}
        chegou = threading.Event()
        resposta = threading.Event()

        def on_approval(p):
            pedido.update(p)
            chegou.set()

        def on_log(entry):
            if "RESPOSTA:s" in entry["text"]:
                resposta.set()

        self.manager = AgentManager(on_approval=on_approval, on_log=on_log)
        self.manager.start()
        self.assertTrue(chegou.wait(8), self.manager.state())
        self.assertEqual(pedido["command"], "echo oi")
        self.assertEqual(pedido["cwd"], "/home/teste")
        self.assertTrue(self.manager.answer_approval(True))
        self.assertTrue(resposta.wait(3))


if __name__ == "__main__":
    unittest.main()
