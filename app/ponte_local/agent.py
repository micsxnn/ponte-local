"""Ciclo de vida do `agent.js` e leitura do que ele imprime."""

from __future__ import annotations

import os
import re
import signal
import subprocess
import threading
import time
from pathlib import Path

from . import config

ANSI_RE = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")
MAX_LOG_LINES = 500
START_TIMEOUT_S = 25
STOP_TIMEOUT_S = 6
APPROVAL_TIMEOUT_S = 58


def _clean(text: str) -> str:
    return ANSI_RE.sub("", str(text or "")).replace("\r", "").rstrip()


def _alive(pid: int | None) -> bool:
    if not pid:
        return False
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


class AgentManager:
    def __init__(
        self,
        on_state=None,
        on_log=None,
        on_approval=None,
        on_agent_update=None,
    ):
        self.on_state = on_state or (lambda _state: None)
        self.on_log = on_log or (lambda _entry: None)
        self.on_approval = on_approval or (lambda _request: None)
        self.on_agent_update = on_agent_update or (lambda _info: None)

        self._lock = threading.RLock()
        self._proc: subprocess.Popen | None = None
        self._pid: int | None = None
        self._status = "stopped"
        self._error: str | None = None
        self._since: float | None = None
        self._stopping = False
        self._logs: list[dict] = []
        self._approval: dict | None = None
        self._approval_timer: threading.Timer | None = None
        self._start_timer: threading.Timer | None = None
        self._stdout_buffer = ""
        self._collecting = False
        self._collect: list[str] = []
        self._mode = config.mode_from_config(config.read_config())
        self._pid_file = config.data_dir() / "app-agent.pid"

    # ------------------------------------------------------------ estado
    def state(self) -> dict:
        with self._lock:
            return {
                "status": self._status,
                "mode": self._mode,
                "since": self._since,
                "pid": self._pid,
                "error": self._error,
                "hostname": os.uname().nodename if hasattr(os, "uname") else os.environ.get("COMPUTERNAME", "este PC"),
                "approval": dict(self._approval) if self._approval else None,
            }

    def _emit_state(self) -> None:
        self.on_state(self.state())

    def _set_status(self, status: str, error: str | None = None) -> None:
        with self._lock:
            if status == self._status and error == self._error:
                return
            self._status = status
            self._error = error
        self._emit_state()

    def get_logs(self) -> list[dict]:
        with self._lock:
            return list(self._logs)

    def clear_logs(self) -> None:
        with self._lock:
            self._logs = []

    def log(self, text: str, stream: str = "app") -> None:
        line = _clean(text)
        if not line:
            return
        entry = {"ts": time.time(), "stream": stream, "text": line}
        with self._lock:
            self._logs.append(entry)
            if len(self._logs) > MAX_LOG_LINES:
                del self._logs[: len(self._logs) - MAX_LOG_LINES]
        self.on_log(entry)
        self._parse(line)

    # ------------------------------------------------------------- ciclo
    def start(self) -> dict:
        if self._proc is not None and self._status == "error":
            self.stop()
        with self._lock:
            if self._proc is not None or self._status in ("starting", "connected", "reconnecting"):
                return self.state()
            cfg = config.read_config()
            if not cfg["server"] or not cfg["token"]:
                self._set_status("error", "Informe a URL do relay e o token antes de conectar.")
                return self.state()
            node = config.node_path()
            agent = config.effective_agent_path()
            if not node or not Path(node).exists():
                self._set_status("error", "O Node.js não foi encontrado dentro do aplicativo.")
                return self.state()
            if not agent.exists():
                self._set_status("error", "O agent.js não foi encontrado no aplicativo.")
                return self.state()

        self._kill_stale()
        self._error = None
        self._since = time.time()
        self._set_status("starting")
        self.log("Iniciando o agente...")
        env = os.environ.copy()
        env["PONTE_HOME"] = str(config.data_dir())
        try:
            proc = subprocess.Popen(
                [str(node), str(agent)],
                cwd=str(config.data_dir()),
                env=env,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                bufsize=1,
                encoding="utf-8",
                errors="replace",
            )
        except Exception as exc:
            self._set_status("error", "Não consegui iniciar o agente: " + str(exc))
            return self.state()

        with self._lock:
            self._proc = proc
            self._pid = proc.pid
            self._stopping = False
            try:
                config.data_dir().mkdir(parents=True, exist_ok=True, mode=0o700)
                self._pid_file.write_text(str(proc.pid), encoding="ascii")
                os.chmod(self._pid_file, 0o600)
            except OSError:
                pass

        threading.Thread(target=self._reader, args=(proc.stdout, "stdout"), daemon=True).start()
        threading.Thread(target=self._reader, args=(proc.stderr, "stderr"), daemon=True).start()
        threading.Thread(target=self._waiter, args=(proc,), daemon=True).start()
        self._start_timer = threading.Timer(START_TIMEOUT_S, self._start_timeout)
        self._start_timer.daemon = True
        self._start_timer.start()
        return self.state()

    def _start_timeout(self) -> None:
        if self._status == "starting":
            self._set_status("error", "O agente não conseguiu falar com o relay. Confira a URL e a rede.")

    def _reader(self, pipe, stream: str) -> None:
        try:
            for line in iter(pipe.readline, ""):
                self._on_data(stream, line)
        except Exception:
            pass
        finally:
            try:
                pipe.close()
            except Exception:
                pass

    def _on_data(self, stream: str, text: str) -> None:
        # linhas podem chegar quebradas; mantém o resto para a próxima
        self._stdout_buffer += text
        while "\n" in self._stdout_buffer:
            line, self._stdout_buffer = self._stdout_buffer.split("\n", 1)
            self.log(line, stream)
        if len(self._stdout_buffer) > 8000:
            self.log(self._stdout_buffer, stream)
            self._stdout_buffer = ""

    def _waiter(self, proc: subprocess.Popen) -> None:
        code = proc.wait()
        for pipe in (proc.stdin, proc.stdout, proc.stderr):
            try:
                if pipe:
                    pipe.close()
            except Exception:
                pass
        with self._lock:
            if self._proc is not proc:
                return
            self._proc = None
            self._pid = None
            self._approval = None
            if self._approval_timer:
                self._approval_timer.cancel()
                self._approval_timer = None
            try:
                self._pid_file.unlink(missing_ok=True)
            except OSError:
                pass
            stopping = self._stopping
            self._stopping = False
        if stopping:
            self._set_status("stopped")
        else:
            self._set_status("error", f"O agente encerrou (código {code}).")
        self._emit_state()

    def stop(self) -> None:
        with self._lock:
            proc = self._proc
            if proc is None:
                self._set_status("stopped")
                return
            self._stopping = True
        self._set_status("stopping")
        try:
            if os.name == "nt":
                proc.terminate()
            else:
                proc.send_signal(signal.SIGTERM)
        except Exception:
            pass
        try:
            proc.wait(timeout=STOP_TIMEOUT_S)
        except subprocess.TimeoutExpired:
            try:
                if os.name == "nt":
                    proc.kill()
                else:
                    proc.kill()
            except Exception:
                pass
            try:
                proc.wait(timeout=2)
            except Exception:
                pass
        for pipe in (proc.stdin, proc.stdout, proc.stderr):
            try:
                if pipe:
                    pipe.close()
            except Exception:
                pass
        with self._lock:
            self._proc = None
            self._pid = None
            self._stopping = False
            self._approval = None
            if self._approval_timer:
                self._approval_timer.cancel()
                self._approval_timer = None
            try:
                self._pid_file.unlink(missing_ok=True)
            except OSError:
                pass
        self._set_status("stopped")

    def set_mode(self, mode: str) -> dict:
        cfg = config.apply_mode(config.read_config(), mode)
        config.write_config(cfg)
        with self._lock:
            self._mode = config.mode_from_config(cfg)
            was_running = self._proc is not None or self._status in ("starting", "connected", "reconnecting")
        self._emit_state()
        if was_running:
            self.stop()
            self.start()
        return cfg

    def refresh_mode(self) -> None:
        mode = config.mode_from_config(config.read_config())
        with self._lock:
            changed = mode != self._mode
            self._mode = mode
        if changed:
            self._emit_state()

    def dispose(self) -> None:
        self.stop()
        if self._start_timer:
            self._start_timer.cancel()

    # --------------------------------------------------------- aprovação
    def answer_approval(self, ok: bool) -> bool:
        with self._lock:
            proc = self._proc
            if not self._approval or not proc or not proc.stdin:
                return False
            try:
                proc.stdin.write("s\n" if ok else "n\n")
                proc.stdin.flush()
            except Exception:
                return False
            self._approval = None
            if self._approval_timer:
                self._approval_timer.cancel()
                self._approval_timer = None
        self.log("Comando aprovado pelo app." if ok else "Comando rejeitado pelo app.")
        self._emit_state()
        return True

    def _finish_approval(self) -> None:
        cwd = ""
        timeout_min = None
        command = ""
        inside = False
        for raw in self._collect:
            line = re.sub(r"^\s*│\s?", "", raw)
            line = re.sub(r"\s*│\s*$", "", line)
            match = re.search(r"Diretório:\s*(.*)$", line, re.I)
            if match:
                cwd = match.group(1).strip()
            match = re.search(r"Timeout\s*:\s*([0-9]+)", line, re.I)
            if match:
                timeout_min = int(match.group(1))
            if "comando proposto pela ia" in line.lower():
                inside = True
                continue
            stripped = line.lstrip()
            if stripped.startswith("└"):
                inside = False
                continue
            if inside:
                command += (("\n" if command else "") + line.strip())
        command = command.strip()
        if not command:
            return
        self._collecting = False
        with self._lock:
            self._approval = {"command": command, "cwd": cwd, "timeoutMin": timeout_min}
            if self._approval_timer:
                self._approval_timer.cancel()
            self._approval_timer = threading.Timer(APPROVAL_TIMEOUT_S, lambda: self.answer_approval(False))
            self._approval_timer.daemon = True
            self._approval_timer.start()
        self.on_approval(dict(self._approval))
        self._emit_state()

    # ------------------------------------------------------------ parser
    def _parse(self, line: str) -> None:
        if re.search(r"Conectado à ponte", line, re.I):
            if self._start_timer:
                self._start_timer.cancel()
                self._start_timer = None
            self._set_status("connected")
            return
        if re.search(r"Conexão caiu", line, re.I):
            self._set_status("reconnecting")
            return
        if re.search(r"RELAY RECUSOU O TOKEN|relay recusou o token|Ainda recusando o token", line, re.I):
            self._set_status("error", "O relay recusou o token. Confira a URL e o token.")
            return
        if re.search(r"Falta o servidor|Falta o token", line, re.I):
            self._set_status("error", "Configuração incompleta: informe a URL e o token.")
            return
        match = re.search(r"Nova versao do agente: v([0-9.]+)", line, re.I)
        if match:
            self.on_agent_update({"version": match.group(1), "applied": False})
            return
        if re.search(r"Agente atualizado para v", line, re.I):
            self.on_agent_update({"version": None, "applied": True})
            return
        if re.search(r"PEDIDO DE COMANDO", line, re.I):
            self._collecting = True
            self._collect = []
            return
        if self._collecting:
            self._collect.append(line)
            if re.search(r"└[─-]", line):
                self._finish_approval()

    # ------------------------------------------------------------- stale
    def _kill_stale(self) -> None:
        try:
            pid = int(self._pid_file.read_text(encoding="ascii").strip())
        except Exception:
            return
        if pid == os.getpid() or not _alive(pid):
            self._pid_file.unlink(missing_ok=True)
            return
        self.log(f"Encerrando agente anterior (pid {pid})...")
        try:
            if os.name == "nt":
                subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True, timeout=10)
            else:
                os.kill(pid, signal.SIGTERM)
                for _ in range(30):
                    if not _alive(pid):
                        break
                    time.sleep(0.1)
                if _alive(pid):
                    os.kill(pid, signal.SIGKILL)
        except Exception:
            pass
        self._pid_file.unlink(missing_ok=True)
