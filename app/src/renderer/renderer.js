"use strict";

const $ = (id) => document.getElementById(id);
const api = window.ponte;
const DEMO = new URLSearchParams(location.search).has("demo");

const MODE_LABEL = {
  off: "Desligado",
  supervised: "Supervisionado",
  auto: "Autônomo",
  god: "Deus",
};

const MODE_HELP = {
  off: "Só arquivos. A IA não executa comandos no seu PC.",
  supervised: "Cada comando aparece numa janela e só roda com o seu aceite.",
  auto: "Comandos rodam direto. A trava anticatástrofe continua ativa.",
  god: "Como o autônomo, sem confirmação. Use só enquanto estiver acompanhando.",
};

const STATUS_LABEL = {
  stopped: "Desconectado",
  starting: "Conectando...",
  connected: "Conectado",
  reconnecting: "Reconectando...",
  stopping: "Desconectando...",
  error: "Precisa de atenção",
};

const DEMO_STATE = {
  agent: {
    status: "connected",
    mode: "auto",
    desde: Date.now() - 1000 * 60 * 7 - 1000 * 24,
    pid: 4381,
    erro: null,
    hostname: "micael-pc",
    conectado: true,
    approval: null,
  },
  config: {
    server: "https://ponte.micsxnn.dev",
    home: "/home/micael",
    hasToken: true,
    run: true,
    auto: true,
    godMode: false,
    mode: "auto",
  },
  appVersion: "1.0.0",
  agentVersion: "1.20.3",
  dataDir: "/home/micael/ponte-agent",
  agentPath: "/home/micael/ponte-agent/agent.js",
  platform: "linux",
  update: { estado: "current", versao: "1.0.0", progresso: null, erro: null },
  demo: true,
};

const DEMO_LOGS = [
  { ts: Date.now() - 1000 * 60 * 9, stream: "app", text: "Iniciando o agente..." },
  { ts: Date.now() - 1000 * 60 * 9, stream: "stdout", text: "Conectado à ponte. Deixe esta janela aberta — é por aqui que eu trabalho." },
  { ts: Date.now() - 1000 * 60 * 7, stream: "stdout", text: "Comando #41 (file_info) → ok" },
  { ts: Date.now() - 1000 * 60 * 5, stream: "stdout", text: "Comando #42 (read_text) → ok" },
  { ts: Date.now() - 1000 * 60 * 3, stream: "stdout", text: "[AUTO] $ ls -la ~/Downloads" },
  { ts: Date.now() - 1000 * 60 * 3, stream: "stdout", text: "Comando #43 (run_command) → ok" },
  { ts: Date.now() - 1000 * 60 * 1, stream: "stdout", text: "Comando #44 (screenshot) → ok" },
];

let state = null;
let logs = [];
let tokens = { admin: "", agent: "" };
let approvalTimer = null;
let approvalDeadline = 0;
let toastTimer = null;
let uptimeTimer = null;

function text(node, value) {
  node.textContent = value == null || value === "" ? "—" : String(value);
}

function toast(msg, tipo = "") {
  const box = $("toast");
  box.textContent = msg;
  box.className = "toast " + tipo;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.add("hidden"), 4200);
}

function formatHora(ts) {
  try {
    return new Date(ts).toLocaleTimeString("pt-BR", { hour12: false });
  } catch (_) {
    return "--:--:--";
  }
}

function formatUptime(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const seg = s % 60;
  return h > 0
    ? h + "h " + String(m).padStart(2, "0") + "m"
    : String(m).padStart(2, "0") + ":" + String(seg).padStart(2, "0");
}

function statusClasse(status) {
  return ["connected", "starting", "reconnecting", "stopping", "error"].includes(status)
    ? status
    : "";
}

function render() {
  if (!state) return;
  const ag = state.agent || {};
  const cfg = state.config || {};
  const emSetup = !DEMO && (!cfg.server || !cfg.hasToken);

  $("main-view").classList.toggle("hidden", emSetup);
  $("setup-view").classList.toggle("hidden", !emSetup);

  text($("app-version"), "app " + (state.appVersion || "—"));
  text($("footer-agent"), "v" + (state.agentVersion || "—"));
  text($("footer-data"), state.dataDir || "—");

  if (emSetup) {
    if (!$("setup-server").value) $("setup-server").value = cfg.server || "";
    if (!$("setup-home").value) $("setup-home").value = cfg.home || "";
    renderTokens();
    return;
  }

  const st = ag.status || "stopped";
  $("status-dot").className = "dot " + statusClasse(st);
  text($("status-label"), STATUS_LABEL[st] || st);
  text($("hostname"), ag.hostname || "este computador");
  text($("platform"), state.platform === "win32" ? "Windows" : state.platform === "darwin" ? "macOS" : "Linux");
  text($("relay-url"), cfg.server || "relay não configurado");

  const modo = ag.mode || cfg.mode || "off";
  text($("mode-label"), MODE_LABEL[modo] || modo);
  text($("mode-help"), MODE_HELP[modo] || "");
  for (const b of document.querySelectorAll("#mode-control button"))
    b.classList.toggle("active", b.dataset.mode === modo);

  text($("agent-version"), "v" + (state.agentVersion || "—"));
  text($("pid"), ag.pid || "—");

  const ativo = ["connected", "starting", "reconnecting", "stopping"].includes(st);
  $("connect-btn").disabled = ativo;
  $("connect-btn").textContent = st === "error" ? "Tentar de novo" : ativo ? "Conectando..." : "Conectar";
  $("disconnect-btn").disabled = !ativo || st === "stopping";

  const erro = ag.erro;
  $("status-error").classList.toggle("hidden", !erro);
  if (erro) text($("status-error"), erro);

  if (ag.desde && ["connected", "starting", "reconnecting"].includes(st)) {
    text($("status-uptime"), "há " + formatUptime(Date.now() - ag.desde));
  } else {
    text($("status-uptime"), "");
  }

  renderUpdate();
  renderSettingsMeta();

  if (ag.approval) showApproval(ag.approval);
  else if (!$("approval-modal").classList.contains("hidden") && !ag.approval) hideApproval();
}

function renderTokens() {
  if (!tokens.admin && !tokens.agent) return;
  text($("token-admin"), tokens.admin || "—");
  text($("token-agent"), tokens.agent || "—");
  const bloco =
    "PONTE_ADMIN_TOKEN=" + (tokens.admin || "") + "\n" + "PONTE_TOKEN_MAQUINA_1=" + (tokens.agent || "");
  text($("env-block"), bloco);
}

function renderUpdate() {
  const u = (state && state.update) || { estado: "dev" };
  const pill = $("update-pill");
  let label = "";
  if (u.estado === "available") label = "atualização disponível";
  else if (u.estado === "downloading") label = "baixando " + (u.progresso == null ? "" : u.progresso + "%");
  else if (u.estado === "downloaded") label = "reiniciar para atualizar";
  else if (u.estado === "error") label = "erro ao atualizar";
  pill.classList.toggle("hidden", !label);
  pill.textContent = label;
  text(
    $("update-detail"),
    u.estado === "downloaded"
      ? "Versão " + (u.versao || "nova") + " baixada. Reinicie para aplicar."
      : u.estado === "checking"
        ? "Verificando atualizações..."
        : u.estado === "current"
          ? "Você está na versão mais nova."
          : u.estado === "downloading"
            ? "Baixando atualização" + (u.progresso == null ? "..." : " (" + u.progresso + "%)")
            : u.estado === "dev"
              ? "Auto-update só funciona no app empacotado."
              : u.erro || ""
  );
}

function renderSettingsMeta() {
  if (!state) return;
  text($("settings-app-version"), state.appVersion || "—");
  text($("settings-agent-version"), "v" + (state.agentVersion || "—"));
  text($("settings-data"), state.dataDir || "—");
}

function renderLogs(rolar = true) {
  const box = $("logs");
  const noFim = box.scrollTop + box.clientHeight >= box.scrollHeight - 40;
  box.textContent = "";
  if (!logs.length) {
    const vazio = document.createElement("div");
    vazio.className = "log-empty";
    vazio.textContent = "Nada por aqui ainda. Conecte para ver a atividade do agente.";
    box.appendChild(vazio);
    return;
  }
  for (const l of logs) {
    const linha = document.createElement("div");
    linha.className = "log-line " + (l.stream === "stderr" ? "stderr" : l.stream === "app" ? "app" : "");
    const hora = document.createElement("span");
    hora.className = "ts";
    hora.textContent = formatHora(l.ts);
    const txt = document.createElement("span");
    txt.className = "txt";
    txt.textContent = l.text;
    linha.appendChild(hora);
    linha.appendChild(txt);
    box.appendChild(linha);
  }
  if (rolar || noFim) box.scrollTop = box.scrollHeight;
}

function appendLog(l) {
  logs.push(l);
  if (logs.length > 500) logs.splice(0, logs.length - 500);
  renderLogs();
}

function mostrarTelaConfig(mostrar) {
  $("settings-modal").classList.toggle("hidden", !mostrar);
}

function abrirConfig() {
  if (!state) return;
  $("settings-server").value = state.config.server || "";
  $("settings-token").value = "";
  $("settings-home").value = state.config.home || "";
  $("update-detail").textContent = "";
  renderUpdate();
  renderSettingsMeta();
  mostrarTelaConfig(true);
}

function fecharModais() {
  for (const m of document.querySelectorAll(".modal")) m.classList.add("hidden");
}

function showApproval(p) {
  if (!p) return hideApproval();
  text($("approval-cwd"), p.cwd || "—");
  text($("approval-timeout"), (p.timeoutMin || 3) + " min");
  text($("approval-command"), p.command || "—");
  $("approval-modal").classList.remove("hidden");
  approvalDeadline = Date.now() + 60000;
  clearInterval(approvalTimer);
  const tick = () => {
    const resta = Math.max(0, Math.ceil((approvalDeadline - Date.now()) / 1000));
    text($("approval-countdown"), resta + "s");
    if (resta <= 0) {
      clearInterval(approvalTimer);
      approvalTimer = null;
      responderAprovacao(false);
    }
  };
  tick();
  approvalTimer = setInterval(tick, 500);
}

function hideApproval() {
  clearInterval(approvalTimer);
  approvalTimer = null;
  $("approval-modal").classList.add("hidden");
}

async function responderAprovacao(ok) {
  hideApproval();
  if (DEMO) return;
  try {
    await api.answerApproval(ok);
    toast(ok ? "Comando aprovado." : "Comando rejeitado.", ok ? "ok" : "");
  } catch (e) {
    toast("Falha ao responder: " + e.message, "error");
  }
}

async function aplicarModo(modo) {
  if (DEMO) {
    state.agent.mode = modo;
    state.config.mode = modo;
    render();
    toast("Modo " + MODE_LABEL[modo] + " aplicado (demo).");
    return;
  }
  try {
    const r = await api.setMode(modo);
    if (!r || !r.ok) return toast((r && r.erro) || "Não consegui trocar o modo.", "error");
    state = r.state;
    render();
    toast("Modo " + MODE_LABEL[modo] + " aplicado.");
  } catch (e) {
    toast("Falha ao trocar o modo: " + e.message, "error");
  }
}

async function conectar() {
  if (DEMO) return toast("Já está conectado (demo).");
  try {
    const r = await api.connect();
    if (!r || !r.ok) return toast((r && r.erro) || "Não consegui conectar.", "error");
    state = r.state;
    render();
  } catch (e) {
    toast("Falha ao conectar: " + e.message, "error");
  }
}

async function desconectar() {
  if (DEMO) return toast("Desconectado (demo).");
  try {
    const r = await api.disconnect();
    if (r && r.state) state = r.state;
    render();
    toast("Agente desconectado.");
  } catch (e) {
    toast("Falha ao desconectar: " + e.message, "error");
  }
}

async function salvarConfigDoFormulario(prefixo) {
  const server = $(prefixo + "-server").value.trim();
  const token = $(prefixo + "-token").value;
  const home = $(prefixo + "-home") ? $(prefixo + "-home").value.trim() : undefined;
  if (!server) return toast("Informe a URL pública do relay.", "error");
  if (DEMO) {
    state.config.server = server;
    state.config.hasToken = !!token;
    if (home) state.config.home = home;
    render();
    return toast("Configuração salva (demo).", "ok");
  }
  try {
    const r = await api.saveConfig({ server, token, home });
    if (!r || !r.ok) return toast((r && r.erro) || "Não consegui salvar.", "error");
    state = r.state;
    render();
    return true;
  } catch (e) {
    toast("Falha ao salvar: " + e.message, "error");
    return false;
  }
}

function setTab(tab) {
  $("tab-existing-btn").classList.toggle("active", tab === "existing");
  $("tab-create-btn").classList.toggle("active", tab === "create");
  $("tab-existing").classList.toggle("hidden", tab !== "existing");
  $("tab-create").classList.toggle("hidden", tab !== "create");
  if (tab === "create" && !tokens.admin) gerarTokens();
}

async function gerarTokens() {
  if (DEMO) {
    tokens = {
      admin: "demo_admin_7Qm4xT2vL8pR5sN1kD6wY3cB0aF9hJ",
      agent: "demo_maquina_3Zr8yK5uP1nV7tM2qL9wS4xG6bC0dH",
    };
    renderTokens();
    return;
  }
  try {
    tokens = await api.generateTokens();
    renderTokens();
  } catch (e) {
    toast("Falha ao gerar tokens: " + e.message, "error");
  }
}

async function copiar(txt) {
  try {
    await navigator.clipboard.writeText(txt);
    return true;
  } catch (_) {
    try {
      const ta = document.createElement("textarea");
      ta.value = txt;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      return true;
    } catch (_) {
      return false;
    }
  }
}

function conectarEventos() {
  $("settings-btn").addEventListener("click", abrirConfig);
  $("connect-btn").addEventListener("click", conectar);
  $("disconnect-btn").addEventListener("click", desconectar);
  $("clear-logs").addEventListener("click", async () => {
    if (DEMO) {
      logs = [];
      renderLogs();
      return;
    }
    await api.clearLogs();
  });
  $("open-data").addEventListener("click", () => api.openDataDir());
  $("open-data-settings").addEventListener("click", () => api.openDataDir());
  $("quit-app").addEventListener("click", () => {
    if (window.confirm("Sair do Ponte Local e desconectar o agente?")) api.quit();
  });

  for (const b of document.querySelectorAll("#mode-control button")) {
    b.addEventListener("click", () => {
      const modo = b.dataset.mode;
      if (modo === "god") {
        $("god-modal").classList.remove("hidden");
      } else {
        aplicarModo(modo);
      }
    });
  }

  $("confirm-god").addEventListener("click", () => {
    $("god-modal").classList.add("hidden");
    aplicarModo("god");
  });

  for (const b of document.querySelectorAll("[data-close]"))
    b.addEventListener("click", () => $(b.dataset.close).classList.add("hidden"));

  $("tab-existing-btn").addEventListener("click", () => setTab("existing"));
  $("tab-create-btn").addEventListener("click", () => setTab("create"));
  $("gen-tokens").addEventListener("click", gerarTokens);
  $("open-guide").addEventListener("click", () =>
    api.openExternal("https://github.com/micsxnn/ponte-local#passo-2--relay-no-ar")
  );

  for (const b of document.querySelectorAll("[data-copy]")) {
    b.addEventListener("click", async () => {
      const valor = b.dataset.copy === "admin" ? tokens.admin : tokens.agent;
      if (await copiar(valor)) toast("Token copiado.", "ok");
      else toast("Não consegui copiar.", "error");
    });
  }

  $("copy-env").addEventListener("click", async () => {
    const bloco = "PONTE_ADMIN_TOKEN=" + tokens.admin + "\nPONTE_TOKEN_MAQUINA_1=" + tokens.agent;
    if (await copiar(bloco)) toast("Bloco .env copiado.", "ok");
    else toast("Não consegui copiar.", "error");
  });

  $("form-existing").addEventListener("submit", async (e) => {
    e.preventDefault();
    const ok = await salvarConfigDoFormulario("setup");
    if (ok === true) conectar();
  });

  $("form-create").addEventListener("submit", async (e) => {
    e.preventDefault();
    const ok = await salvarConfigDoFormulario("create");
    if (ok === true) conectar();
  });

  $("form-settings").addEventListener("submit", async (e) => {
    e.preventDefault();
    const server = $("settings-server").value.trim();
    const token = $("settings-token").value;
    const home = $("settings-home").value.trim();
    if (!server) return toast("Informe a URL do relay.", "error");
    if (DEMO) {
      mostrarTelaConfig(false);
      return toast("Configuração salva (demo).", "ok");
    }
    const r = await api.saveConfig({ server, token, home });
    if (!r || !r.ok) return toast((r && r.erro) || "Não consegui salvar.", "error");
    state = r.state;
    mostrarTelaConfig(false);
    render();
    toast("Configuração salva.", "ok");
  });

  $("check-update").addEventListener("click", async () => {
    if (DEMO) return toast("No app empacotado, esta checagem busca releases no GitHub.");
    await api.checkUpdate();
    toast("Verificando atualizações...");
  });

  $("update-pill").addEventListener("click", () => {
    if (!state) return;
    const u = state.update || {};
    if (u.estado === "downloaded") api.installUpdate();
    else api.checkUpdate();
  });

  $("approve-command").addEventListener("click", () => responderAprovacao(true));
  $("reject-command").addEventListener("click", () => responderAprovacao(false));

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      const aprovacaoAberta = !$("approval-modal").classList.contains("hidden");
      if (!aprovacaoAberta) fecharModais();
    }
  });
}

function ligarEventos() {
  if (DEMO || !api) return;
  api.onState((s) => {
    state = s;
    render();
  });
  api.onLog(appendLog);
  api.onLogsCleared(() => {
    logs = [];
    renderLogs();
  });
  api.onApproval(showApproval);
  api.onUpdate((u) => {
    if (state) state.update = u;
    renderUpdate();
    if (u.estado === "downloaded") toast("Atualização baixada. Use o botão no topo para reiniciar.", "ok");
    if (u.estado === "error" && u.erro) toast("Erro no auto-update: " + u.erro, "error");
  });
  api.onAgentUpdate((info) => {
    if (info.applied) toast("Agente atualizado. Reinicie o agente para usar a versão nova.", "ok");
    else toast("Nova versão do agente baixada. Desconecte e conecte para aplicar.", "ok");
  });
}

async function iniciar() {
  conectarEventos();
  ligarEventos();

  if (DEMO || !api) {
    state = JSON.parse(JSON.stringify(DEMO_STATE));
    state.agent.desde = Date.now() - 1000 * 60 * 7 - 1000 * 24;
    logs = DEMO_LOGS.map((l) => Object.assign({}, l, { ts: Date.now() - (Date.now() - l.ts) }));
    render();
    renderLogs();
  } else {
    try {
      const [s, ls] = await Promise.all([api.getState(), api.getLogs()]);
      state = s;
      logs = ls || [];
      render();
      renderLogs(false);
    } catch (e) {
      toast("Falha ao iniciar a interface: " + e.message, "error");
    }
  }

  uptimeTimer = setInterval(() => {
    if (!state || !state.agent) return;
    if (["connected", "starting", "reconnecting"].includes(state.agent.status) && state.agent.desde)
      text($("status-uptime"), "há " + formatUptime(Date.now() - state.agent.desde));
  }, 1000);
}

iniciar();
