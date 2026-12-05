"use strict";

const { app, BrowserWindow, Tray, Menu, ipcMain, shell, nativeImage } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");

const cfgmod = require("./config");
const { readAgentVersion } = require("./versions");
const { AgentManager } = require("./agent-manager");
const { criarUpdater } = require("./updater");

app.setName("Ponte Local");
app.disableHardwareAcceleration();

const ARGV = process.argv.slice(1);
function valorFlag(nome) {
  const i = ARGV.findIndex((a) => a === nome || a.startsWith(nome + "="));
  if (i < 0) return null;
  const a = ARGV[i];
  if (a.includes("=")) return a.slice(a.indexOf("=") + 1);
  return ARGV[i + 1] && !ARGV[i + 1].startsWith("--") ? ARGV[i + 1] : null;
}

const DEMO = ARGV.includes("--demo") || ARGV.includes("--screenshot") || !!valorFlag("--screenshot");
const SCREENSHOT = valorFlag("--screenshot");
const DATA_DIR = cfgmod.defaultDataDir();
const DEV = !app.isPackaged;
const BUNDLED_AGENT = DEV
  ? path.join(__dirname, "..", "..", "agente", "agent.js")
  : path.join(process.resourcesPath, "agente", "agent.js");
const AGENT_COPIADO = path.join(DATA_DIR, "agent.js");
const AGENT_PATH = fs.existsSync(AGENT_COPIADO) ? AGENT_COPIADO : BUNDLED_AGENT;

// Atualiza o agent.js da pasta de dados se o app trouxer uma versão mais nova.
try {
  cfgmod.copyBundledAgent(BUNDLED_AGENT, DATA_DIR);
} catch (_) {
  /* primeira execução sem permissão: segue com o agent.js do pacote */
}

const manager = new AgentManager({ dataDir: DATA_DIR, agentPath: AGENT_PATH });

// O modo deus pode ser ligado/desligado pela IA direto no config; a janela
// acompanha sem precisar de um comando novo do agente.
const timerModo = setInterval(() => manager.refreshMode(), 2000);
if (timerModo.unref) timerModo.unref();

let janela = null;
let bandeja = null;
let updater = null;
let saindo = false;
let ultimoUpdate = { estado: "dev", versao: null, progresso: null, erro: null };

function enviar(canal, payload) {
  try {
    if (janela && !janela.isDestroyed()) janela.webContents.send(canal, payload);
  } catch (_) {}
}

function configSegura(cfg) {
  return {
    server: cfg.server,
    home: cfg.home,
    hasToken: !!cfg.token,
    run: cfg.run,
    auto: cfg.auto,
    godMode: cfg.godMode,
    mode: cfgmod.modeFromConfig(cfg),
  };
}

function estadoCompleto() {
  return {
    agent: manager.getState(),
    config: configSegura(manager.getConfig()),
    appVersion: app.getVersion(),
    agentVersion: readAgentVersion(AGENT_PATH) || readAgentVersion(AGENT_COPIADO),
    dataDir: DATA_DIR,
    agentPath: AGENT_PATH,
    platform: process.platform,
    update: ultimoUpdate,
    demo: DEMO,
  };
}

function mostrarJanela() {
  if (!janela) return;
  if (janela.isMinimized()) janela.restore();
  janela.show();
  janela.focus();
}

function rotuloModo(s) {
  const m = s && s.agent ? s.agent.mode : "off";
  return { off: "Desligado", supervised: "Supervisionado", auto: "Autônomo", god: "Deus" }[m] || m;
}

function atualizarBandeja() {
  if (!bandeja) return;
  const s = estadoCompleto();
  const conectado = ["connected", "reconnecting", "starting"].includes(s.agent.status);
  bandeja.setToolTip(
    "Ponte Local — " +
      (s.agent.status === "connected"
        ? "conectado (" + rotuloModo(s) + ")"
        : s.agent.status === "starting"
          ? "conectando..."
          : s.agent.status === "reconnecting"
            ? "reconectando..."
            : "desconectado")
  );
  bandeja.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Abrir Ponte Local", click: mostrarJanela },
      { type: "separator" },
      {
        label: conectado ? "Desconectar" : "Conectar",
        click: () => (conectado ? manager.stop() : manager.start()),
      },
      { label: "Modo: " + rotuloModo(s), enabled: false },
      { type: "separator" },
      { label: "Sair", click: sairAgora },
    ])
  );
}

async function sairAgora() {
  if (saindo) return;
  saindo = true;
  try {
    await manager.stop();
  } catch (_) {}
  manager.dispose();
  app.quit();
}

function criarBandeja() {
  const icone = path.join(__dirname, "assets", "tray.png");
  const img = nativeImage.createFromPath(icone);
  bandeja = new Tray(img);
  bandeja.on("click", mostrarJanela);
  atualizarBandeja();
}

function criarJanela() {
  janela = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: "#100b07",
    title: "Ponte Local",
    show: false,
    icon: path.join(__dirname, "assets", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  const query = DEMO ? { demo: "1" } : {};
  janela.loadFile(path.join(__dirname, "renderer", "index.html"), { query });

  janela.once("ready-to-show", () => {
    janela.show();
  });

  janela.webContents.on("did-finish-load", () => {
    if (SCREENSHOT) setTimeout(capturarPrint, 900);
  });

  janela.on("close", (e) => {
    if (!saindo) {
      e.preventDefault();
      janela.hide();
    }
  });

  janela.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
}

function registrarEventos() {
  manager.on("state", () => {
    enviar("state", estadoCompleto());
    atualizarBandeja();
  });
  manager.on("log", (linha) => enviar("log", linha));
  manager.on("logs-cleared", () => enviar("logs-cleared", true));
  manager.on("approval", (pedido) => {
    enviar("approval", pedido);
    mostrarJanela();
    try {
      janela.flashFrame(true);
    } catch (_) {}
  });
  manager.on("agent-update", (info) => enviar("agent-update", info));
}

function registrarIpc() {
  ipcMain.handle("state:get", () => estadoCompleto());
  ipcMain.handle("logs:get", () => manager.getLogs());
  ipcMain.handle("logs:clear", () => {
    manager.clearLogs();
    return true;
  });

  ipcMain.handle("config:save", async (_e, patch) => {
    const antes = manager.getConfig();
    const p = patch && typeof patch === "object" ? patch : {};
    if (p.server && !/^https?:\/\//i.test(String(p.server)))
      return { ok: false, erro: "A URL precisa começar com http:// ou https://" };
    const depois = manager.saveConfig(p);
    const mudouConexao =
      antes.server !== depois.server || antes.token !== depois.token || antes.home !== depois.home;
    const rodando = ["connected", "reconnecting", "starting"].includes(manager.getState().status);
    if (rodando && mudouConexao) {
      await manager.stop();
      await manager.start();
    }
    return { ok: true, state: estadoCompleto() };
  });

  ipcMain.handle("agent:connect", async () => {
    const cfg = manager.getConfig();
    if (!cfg.server || !cfg.token)
      return { ok: false, erro: "Informe a URL do relay e o token antes de conectar." };
    await manager.start();
    return { ok: true, state: estadoCompleto() };
  });

  ipcMain.handle("agent:disconnect", async () => {
    await manager.stop();
    return { ok: true, state: estadoCompleto() };
  });

  ipcMain.handle("agent:mode", async (_e, modo) => {
    try {
      await manager.setMode(modo);
      return { ok: true, state: estadoCompleto() };
    } catch (e) {
      return { ok: false, erro: e.message };
    }
  });

  ipcMain.handle("agent:approval", (_e, ok) => manager.answerApproval(!!ok));

  ipcMain.handle("tokens:generate", () => ({
    admin: cfgmod.generateToken(32),
    agent: cfgmod.generateToken(32),
  }));

  ipcMain.handle("data:open", async () => {
    await shell.openPath(DATA_DIR);
    return true;
  });

  ipcMain.handle("external:open", async (_e, url) => {
    if (!/^https?:\/\//i.test(String(url || ""))) return false;
    await shell.openExternal(String(url));
    return true;
  });

  ipcMain.handle("update:check", () => {
    if (updater) updater.check();
    return ultimoUpdate;
  });

  ipcMain.handle("update:install", async () => {
    if (!updater || ultimoUpdate.estado !== "downloaded") return false;
    await manager.stop();
    saindo = true;
    updater.install();
    return true;
  });

  ipcMain.handle("app:quit", async () => {
    await sairAgora();
    return true;
  });
}

function iniciarAtualizador() {
  updater = criarUpdater({
    onStatus: (s) => {
      ultimoUpdate = s;
      enviar("update", s);
    },
  });
  ultimoUpdate = updater.getStatus();
}

async function capturarPrint() {
  if (!SCREENSHOT || !janela) return;
  try {
    janela.show();
    janela.focus();
    await new Promise((r) => setTimeout(r, 600));
    const img = await janela.webContents.capturePage();
    fs.writeFileSync(SCREENSHOT, img.toPNG());
    console.log("print salvo em " + SCREENSHOT);
  } catch (e) {
    console.error("falha no print: " + e.message);
  }
  saindo = true;
  app.quit();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", mostrarJanela);

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    registrarEventos();
    registrarIpc();
    criarJanela();
    criarBandeja();
    iniciarAtualizador();
  });

  app.on("activate", mostrarJanela);
  app.on("window-all-closed", () => {
    /* bandeja mantém o app vivo */
  });

  app.on("before-quit", async (e) => {
    if (saindo) return;
    e.preventDefault();
    await sairAgora();
  });
}
