"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const {
  normalize,
  readConfig,
  writeConfig,
  mergeConfig,
  modeFromConfig,
  applyMode,
  generateToken,
  copyBundledAgent,
} = require("../src/config");
const { agentVersion, compareVersions, isNewer } = require("../src/versions");

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "ponte-app-test-"));
}

function agentSource(version) {
  return '#!/usr/bin/env node\nconst VERSION = "' + version + '";\nmodule.exports = {};\n';
}

test("normaliza servidor, home e flags", () => {
  const c = normalize({
    server: "https://relay.example.com///",
    home: "~",
    run: true,
    auto: true,
  });
  assert.equal(c.server, "https://relay.example.com");
  assert.equal(c.auto, true);
  const off = normalize({ run: false, auto: true });
  assert.equal(off.auto, false, "auto sem run deve ser rebaixado");
});

test("token em branco nao apaga o token salvo", () => {
  const atual = normalize({ server: "https://x", token: "segredo-123" });
  assert.equal(mergeConfig(atual, { token: "" }).token, "segredo-123");
  assert.equal(mergeConfig(atual, {}).token, "segredo-123");
  assert.equal(mergeConfig(atual, { token: "novo-456" }).token, "novo-456");
  const home = mergeConfig(atual, { home: "" }).home;
  assert.ok(home.length > 1, "home em branco não pode virar o cwd");
});

test("mapa de modos ida e volta", () => {
  const base = normalize({ server: "https://x", token: "t" });
  const esperado = {
    off: { run: false, auto: false, godMode: false },
    supervised: { run: true, auto: false, godMode: false },
    auto: { run: true, auto: true, godMode: false },
    god: { run: true, auto: false, godMode: true },
  };
  for (const [modo, flags] of Object.entries(esperado)) {
    const c = applyMode(base, modo);
    assert.deepEqual(
      { run: c.run, auto: c.auto, godMode: c.godMode },
      flags,
      "flags de " + modo
    );
    assert.equal(modeFromConfig(c), modo);
  }
  assert.throws(() => applyMode(base, "invalido"));
});

test("grava config em 0600 e le de volta", { skip: process.platform === "win32" }, () => {
  const dir = tmpDir();
  const cfg = writeConfig(dir, { server: "https://relay", token: "abc", run: true });
  const file = path.join(dir, "ponte.config.json");
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(cfg.token, "abc");
  assert.equal(readConfig(dir).server, "https://relay");
});

test("agentVersion e comparacao de versoes", () => {
  assert.equal(agentVersion(agentSource("1.20.3")), "1.20.3");
  assert.equal(agentVersion("sem marcador"), null);
  assert.equal(compareVersions("1.20.3", "1.20.3"), 0);
  assert.equal(compareVersions("1.20.4", "1.20.3"), 1);
  assert.equal(compareVersions("1.9.9", "1.10.0"), -1);
  assert.equal(isNewer("2.0.0", "1.99.99"), true);
});

test("copia agent.js do app so quando ele e mais novo", () => {
  const dir = tmpDir();
  const bundled = path.join(dir, "bundled.js");
  const data = path.join(dir, "data");
  fs.mkdirSync(data, { recursive: true });

  fs.writeFileSync(bundled, agentSource("1.20.4"));
  fs.writeFileSync(path.join(data, "agent.js"), agentSource("1.20.3"));
  assert.equal(copyBundledAgent(bundled, data).updated, true);
  assert.match(fs.readFileSync(path.join(data, "agent.js"), "utf8"), /1\.20\.4/);

  // local mais novo: nao faz downgrade
  fs.writeFileSync(path.join(data, "agent.js"), agentSource("1.21.0"));
  assert.equal(copyBundledAgent(bundled, data).updated, false);
  assert.match(fs.readFileSync(path.join(data, "agent.js"), "utf8"), /1\.21\.0/);
});

test("generateToken gera token longo e distinto", () => {
  const a = generateToken();
  const b = generateToken();
  assert.ok(a.length >= 24, "token precisa de 24+ caracteres");
  assert.notEqual(a, b);
  assert.match(a, /^[A-Za-z0-9_-]+$/);
});
