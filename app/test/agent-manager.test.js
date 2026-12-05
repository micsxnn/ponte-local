"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { AgentManager } = require("../src/agent-manager");
const { writeConfig } = require("../src/config");

const FAKE = path.join(__dirname, "fixtures", "fake-agent.js");

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ponte-mgr-test-"));
  writeConfig(dir, {
    server: "https://relay.example.com",
    token: "token-de-teste",
    run: true,
    auto: false,
  });
  return dir;
}

function waitFor(evento, emitter, filtro, ms = 5000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      emitter.removeListener(evento, on);
      reject(new Error("tempo esgotado esperando " + evento));
    }, ms);
    function on(payload) {
      if (filtro && !filtro(payload)) return;
      clearTimeout(t);
      emitter.removeListener(evento, on);
      resolve(payload);
    }
    emitter.on(evento, on);
  });
}

async function parar(mgr) {
  await mgr.stop();
  mgr.dispose();
}

test("sobe, conecta e para o agente", async () => {
  const dir = setup();
  const mgr = new AgentManager({ dataDir: dir, agentPath: FAKE });
  await mgr.start();
  const st = await waitFor("state", mgr, (s) => s.status === "connected");
  assert.ok(st.pid > 0);
  assert.equal(st.mode, "supervised");
  await parar(mgr);
  assert.equal(mgr.getState().status, "stopped");
});

test("token recusado vira estado de erro explicito", async () => {
  const dir = setup();
  process.env.FAKE_MODE = "token";
  const mgr = new AgentManager({ dataDir: dir, agentPath: FAKE });
  try {
    await mgr.start();
    const st = await waitFor("state", mgr, (s) => s.status === "error");
    assert.match(st.erro, /token/i);
  } finally {
    delete process.env.FAKE_MODE;
    await parar(mgr);
  }
});

test("tentar de novo depois de erro reinicia o processo", async () => {
  const dir = setup();
  process.env.FAKE_MODE = "token";
  const mgr = new AgentManager({ dataDir: dir, agentPath: FAKE });
  try {
    await mgr.start();
    const antes = await waitFor("state", mgr, (s) => s.status === "error");
    await mgr.start();
    const depois = await waitFor("state", mgr, (s) => s.status === "error" && s.pid !== antes.pid);
    assert.notEqual(depois.pid, antes.pid);
  } finally {
    delete process.env.FAKE_MODE;
    await parar(mgr);
  }
});

test("start duplo nao cria dois agentes", async () => {
  const dir = setup();
  const mgr = new AgentManager({ dataDir: dir, agentPath: FAKE });
  await mgr.start();
  const st = await waitFor("state", mgr, (s) => s.status === "connected");
  const pid = st.pid;
  await mgr.start();
  assert.equal(mgr.getState().pid, pid);
  await parar(mgr);
});

test("trocar o modo reinicia uma vez e atualiza o estado", async () => {
  const dir = setup();
  const mgr = new AgentManager({ dataDir: dir, agentPath: FAKE });
  await mgr.start();
  const antes = await waitFor("state", mgr, (s) => s.status === "connected");
  await mgr.setMode("auto");
  const depois = await waitFor("state", mgr, (s) => s.status === "connected" && s.mode === "auto");
  assert.notEqual(depois.pid, antes.pid, "o processo precisa ser reiniciado");
  assert.equal(mgr.getConfig().auto, true);
  await parar(mgr);
});

test("pedido de confirmacao vira evento e aceita resposta", async () => {
  const dir = setup();
  process.env.FAKE_MODE = "approval";
  const mgr = new AgentManager({ dataDir: dir, agentPath: FAKE });
  try {
    await mgr.start();
    const pedido = await waitFor("approval", mgr, null, 8000);
    assert.equal(pedido.command, "echo oi");
    assert.equal(pedido.cwd, "/home/teste");
    assert.equal(pedido.timeoutMin, 3);
    assert.equal(mgr.answerApproval(true), true);
    const log = await waitFor("log", mgr, (l) => /RESPOSTA:s/.test(l.text), 5000);
    assert.match(log.text, /RESPOSTA:s/);
  } finally {
    delete process.env.FAKE_MODE;
    await parar(mgr);
  }
});

test("recusa do usuario escreve n", async () => {
  const dir = setup();
  process.env.FAKE_MODE = "approval";
  const mgr = new AgentManager({ dataDir: dir, agentPath: FAKE });
  try {
    await mgr.start();
    await waitFor("approval", mgr, null, 8000);
    mgr.answerApproval(false);
    const log = await waitFor("log", mgr, (l) => /RESPOSTA:n/.test(l.text), 5000);
    assert.match(log.text, /RESPOSTA:n/);
  } finally {
    delete process.env.FAKE_MODE;
    await parar(mgr);
  }
});
