"use strict";

const { EventEmitter } = require("events");
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const {
  readConfig,
  writeConfig,
  applyMode,
  modeFromConfig,
} = require("./config");

const MAX_LOG_LINES = 500;
const START_TIMEOUT_MS = 25000;
const STOP_TIMEOUT_MS = 6000;
const APPROVAL_TIMEOUT_MS = 58000;

const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;

function limparLinha(s) {
  return String(s || "")
    .replace(ANSI, "")
    .replace(/\r/g, "")
    .trimEnd();
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function ligado(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (_) {
    return false;
  }
}

class AgentManager extends EventEmitter {
  constructor(opts = {}) {
    super();
    this.dataDir = opts.dataDir || require("./config").defaultDataDir();
    this.agentPath = opts.agentPath;
    this.spawnImpl = opts.spawnImpl || spawn;
    this.nodePath = opts.nodePath || process.execPath;
    this.logs = [];
    this.child = null;
    this.status = "stopped";
    this.desde = null;
    this.pid = null;
    this.erro = null;
    this.startTimer = null;
    this.approval = null;
    this.approvalTimer = null;
    this.stopping = null;
    this._stdout = "";
    this._collecting = false;
    this._collect = [];
    this._mode = modeFromConfig(readConfig(this.dataDir));
    this._pidFile = path.join(this.dataDir, "app-agent.pid");
  }

  getState() {
    return {
      status: this.status,
      mode: this._mode,
      desde: this.desde,
      pid: this.pid,
      erro: this.erro,
      hostname: os.hostname(),
      conectado: this.status === "connected",
      approval: this.approval
        ? { command: this.approval.command, cwd: this.approval.cwd, timeoutMin: this.approval.timeoutMin }
        : null,
    };
  }

  getLogs() {
    return this.logs.slice();
  }

  clearLogs() {
    this.logs = [];
    this.emit("logs-cleared");
  }

  getConfig() {
    return readConfig(this.dataDir);
  }

  saveConfig(patch) {
    const cfg = require("./config").mergeConfig(readConfig(this.dataDir), patch);
    writeConfig(this.dataDir, cfg);
    this._mode = modeFromConfig(cfg);
    this._emitState();
    return cfg;
  }

  _setStatus(status, erro) {
    if (status === this.status && erro === this.erro) return;
    this.status = status;
    this.erro = erro || null;
    this._emitState();
  }

  _emitState() {
    this.emit("state", this.getState());
  }

  _log(stream, text) {
    const line = limparLinha(text);
    if (!line) return;
    const entry = { ts: Date.now(), stream, text: line };
    this.logs.push(entry);
    if (this.logs.length > MAX_LOG_LINES) this.logs.splice(0, this.logs.length - MAX_LOG_LINES);
    this.emit("log", entry);
    this._parse(line);
  }

  _parse(line) {
    if (/Conectado à ponte/i.test(line)) {
      if (this.startTimer) {
        clearTimeout(this.startTimer);
        this.startTimer = null;
      }
      this._setStatus("connected");
      return;
    }
    if (/Conexão caiu/i.test(line)) {
      this._setStatus("reconnecting");
      return;
    }
    if (/RELAY RECUSOU O TOKEN|relay recusou o token|Ainda recusando o token/i.test(line)) {
      this._setStatus("error", "O relay recusou o token. Confira a URL e o token.");
      return;
    }
    if (/Falta o servidor|Falta o token/i.test(line)) {
      this._setStatus("error", "Configuração incompleta: informe a URL e o token.");
      return;
    }
    const upd = line.match(/Nova versao do agente: v([0-9.]+)/i);
    if (upd) {
      this.emit("agent-update", { version: upd[1], applied: false });
      return;
    }
    if (/Agente atualizado para v/i.test(line)) {
      this.emit("agent-update", { version: null, applied: true });
      return;
    }
    if (/PEDIDO DE COMANDO/i.test(line)) {
      this._collecting = true;
      this._collect = [];
      return;
    }
    if (this._collecting) {
      this._collect.push(line);
      if (/└[─-]/.test(line)) this._finishApproval();
    }
  }

  _finishApproval() {
    this._collecting = false;
    let cwd = "";
    let timeoutMin = null;
    let command = "";
    let dentro = false;
    for (const raw of this._collect) {
      const line = raw.replace(/^\s*│\s?/, "").replace(/\s*│\s*$/, "");
      const dir = line.match(/Diretório:\s*(.*)$/i);
      if (dir) cwd = dir[1].trim();
      const to = line.match(/Timeout\s*:\s*([0-9]+)/i);
      if (to) timeoutMin = Number(to[1]);
      if (/comando proposto pela IA/i.test(line)) {
        dentro = true;
        continue;
      }
      const semEspaco = line.trimStart();
      if (/^└/.test(semEspaco)) {
        dentro = false;
        continue;
      }
      if (dentro) command += (command ? "\n" : "") + line.trim();
    }
    command = command.trim();
    if (!command) return;
    this.approval = { command, cwd, timeoutMin };
    this.emit("approval", this.getState().approval);
    if (this.approvalTimer) clearTimeout(this.approvalTimer);
    this.approvalTimer = setTimeout(() => {
      this.answerApproval(false);
    }, APPROVAL_TIMEOUT_MS);
    if (this.approvalTimer.unref) this.approvalTimer.unref();
  }

  answerApproval(ok) {
    if (!this.approval || !this.child || !this.child.stdin || this.child.stdin.destroyed) return false;
    const resposta = ok ? "s\n" : "n\n";
    try {
      this.child.stdin.write(resposta);
    } catch (_) {
      return false;
    }
    if (this.approvalTimer) clearTimeout(this.approvalTimer);
    this.approvalTimer = null;
    this.approval = null;
    this._log("app", ok ? "Comando aprovado pelo app." : "Comando rejeitado pelo app.");
    this._emitState();
    return true;
  }

  async _killStale() {
    try {
      const pid = Number(fs.readFileSync(this._pidFile, "utf8").trim());
      if (!pid || pid === process.pid) return;
      if (ligado(pid)) {
        this._log("app", "Encerrando agente anterior (pid " + pid + ")...");
        try {
          process.kill(pid, "SIGTERM");
        } catch (_) {}
        for (let i = 0; i < 30 && ligado(pid); i++) await sleep(100);
        if (ligado(pid)) {
          try {
            process.kill(pid, "SIGKILL");
          } catch (_) {}
        }
      }
    } catch (_) {
      /* sem pid salvo: primeira execução */
    }
    try {
      fs.unlinkSync(this._pidFile);
    } catch (_) {}
  }

  async start() {
    // "Tentar de novo" depois de token/URL errada: o processo antigo ainda
    // está de pé, tentando reconectar. Encerra antes de subir o novo.
    if (this.child && this.status === "error") await this.stop();
    if (this.child || this.status === "starting" || this.status === "connected" || this.status === "reconnecting")
      return this.getState();
    const cfg = readConfig(this.dataDir);
    if (!cfg.server || !cfg.token) {
      this._setStatus("error", "Informe a URL do relay e o token antes de conectar.");
      return this.getState();
    }
    if (!this.agentPath || !fs.existsSync(this.agentPath)) {
      this._setStatus("error", "agent.js não encontrado no aplicativo.");
      return this.getState();
    }
    await this._killStale();
    this.erro = null;
    this._setStatus("starting");
    this.desde = Date.now();
    this._log("app", "Iniciando o agente...");
    const env = Object.assign({}, process.env, {
      ELECTRON_RUN_AS_NODE: "1",
      PONTE_HOME: this.dataDir,
    });
    let child;
    try {
      child = this.spawnImpl(this.nodePath, [this.agentPath], {
        env,
        cwd: this.dataDir,
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });
    } catch (e) {
      this._setStatus("error", "Não consegui iniciar o agente: " + e.message);
      return this.getState();
    }
    this.child = child;
    this.pid = child.pid || null;
    if (this.pid) {
      try {
        fs.mkdirSync(this.dataDir, { recursive: true, mode: 0o700 });
        fs.writeFileSync(this._pidFile, String(this.pid), { mode: 0o600 });
      } catch (_) {}
    }
    child.stdout.on("data", (d) => this._onData("stdout", d));
    child.stderr.on("data", (d) => this._onData("stderr", d));
    child.on("error", (e) => {
      this._log("app", "Erro no processo do agente: " + e.message);
      this._setStatus("error", e.message);
    });
    child.on("exit", (code, signal) => {
      this.child = null;
      this.pid = null;
      this.approval = null;
      if (this.approvalTimer) clearTimeout(this.approvalTimer);
      this.approvalTimer = null;
      try {
        fs.unlinkSync(this._pidFile);
      } catch (_) {}
      if (this.stopping) {
        this._setStatus("stopped");
      } else {
        this._setStatus("error", "O agente encerrou" + (signal ? " (" + signal + ")" : " (código " + code + ")"));
      }
      this.stopping = null;
    });
    this.startTimer = setTimeout(() => {
      if (this.status === "starting")
        this._setStatus("error", "O agente não conseguiu falar com o relay. Confira a URL e a rede.");
    }, START_TIMEOUT_MS);
    if (this.startTimer.unref) this.startTimer.unref();
    return this.getState();
  }

  _onData(stream, buf) {
    this._stdout += buf.toString("utf8");
    const partes = this._stdout.split(/\n/);
    this._stdout = partes.pop() || "";
    for (const p of partes) this._log(stream, p);
    if (this._stdout.length > 8000) {
      this._log(stream, this._stdout);
      this._stdout = "";
    }
  }

  async stop() {
    if (this.stopping) return this.stopping;
    if (!this.child) {
      this._setStatus("stopped");
      return;
    }
    this.stopping = (async () => {
      this._setStatus("stopping");
      const child = this.child;
      const pid = child.pid;
      const morto = new Promise((resolve) => {
        if (!child || child.exitCode !== null) return resolve();
        child.once("exit", resolve);
      });
      try {
        if (process.platform === "win32") child.kill();
        else child.kill("SIGTERM");
      } catch (_) {}
      const venceu = await Promise.race([morto.then(() => true), sleep(STOP_TIMEOUT_MS).then(() => false)]);
      if (!venceu) {
        try {
          if (process.platform === "win32") child.kill();
          else process.kill(pid, "SIGKILL");
        } catch (_) {}
        await Promise.race([morto, sleep(2000)]);
      }
      this.stopping = null;
      this.child = null;
      this.pid = null;
      this._setStatus("stopped");
    })();
    return this.stopping;
  }

  async setMode(mode) {
    const cfg = applyMode(readConfig(this.dataDir), mode);
    writeConfig(this.dataDir, cfg);
    this._mode = modeFromConfig(cfg);
    const estavaRodando = !!(this.child || this.status === "connected" || this.status === "starting");
    this._emitState();
    if (estavaRodando) {
      await this.stop();
      await this.start();
    }
    return cfg;
  }

  refreshMode() {
    const cfg = readConfig(this.dataDir);
    const modo = modeFromConfig(cfg);
    if (modo !== this._mode) {
      this._mode = modo;
      this._emitState();
    }
  }

  dispose() {
    if (this.startTimer) clearTimeout(this.startTimer);
    if (this.approvalTimer) clearTimeout(this.approvalTimer);
    if (this.child) {
      try {
        this.child.kill();
      } catch (_) {}
    }
  }
}

module.exports = { AgentManager, limparLinha, MAX_LOG_LINES };
