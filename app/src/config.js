"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { readAgentVersion, isNewer } = require("./versions");

const DEFAULTS = Object.freeze({
  server: "",
  token: "",
  home: os.homedir(),
  run: false,
  auto: false,
  godMode: false,
  godModeDeclined: false,
});

const MODES = Object.freeze(["off", "supervised", "auto", "god"]);

function defaultDataDir() {
  return process.env.PONTE_HOME
    ? path.resolve(String(process.env.PONTE_HOME))
    : path.join(os.homedir(), "ponte-agent");
}

function configFile(dataDir) {
  return path.join(dataDir || defaultDataDir(), "ponte.config.json");
}

function normalize(cfg) {
  const out = Object.assign({}, DEFAULTS, cfg || {});
  out.server = String(out.server || "").trim().replace(/\/+$/, "");
  out.token = String(out.token || "");
  out.home = path.resolve(String(out.home || os.homedir()));
  out.run = !!out.run;
  out.auto = !!out.auto;
  out.godMode = !!out.godMode;
  out.godModeDeclined = !!out.godModeDeclined;
  if (!out.run) out.auto = false;
  if (out.godMode) out.run = true;
  return out;
}

function readConfig(dataDir) {
  try {
    return normalize(JSON.parse(fs.readFileSync(configFile(dataDir), "utf8")));
  } catch (_) {
    return normalize({});
  }
}

function writeConfig(dataDir, cfg) {
  const dir = dataDir || defaultDataDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = configFile(dir);
  const tmp = file + ".tmp-" + process.pid;
  const body = JSON.stringify(normalize(cfg), null, 2) + "\n";
  fs.writeFileSync(tmp, body, { encoding: "utf8", mode: 0o600 });
  try {
    fs.renameSync(tmp, file);
  } catch (_) {
    fs.writeFileSync(file, body, { encoding: "utf8", mode: 0o600 });
    try {
      fs.unlinkSync(tmp);
    } catch (_) {
      /* tmp sobrando não impede a configuração */
    }
  }
  try {
    fs.chmodSync(file, 0o600);
  } catch (_) {
    /* sistemas sem chmod (Windows) usam o ACL padrão */
  }
  return readConfig(dir);
}

/**
 * Mescla um patch na configuração. Token vazio/indefinido MANTÉM o atual —
 * é o que impede a tela de settings de apagar o token quando o campo fica
 * em branco.
 */
function mergeConfig(current, patch) {
  const base = normalize(current);
  const p = patch || {};
  const next = Object.assign({}, base);
  if (p.server !== undefined) next.server = p.server;
  if (p.token !== undefined && String(p.token) !== "") next.token = p.token;
  if (p.home !== undefined && String(p.home).trim() !== "") next.home = p.home;
  if (p.run !== undefined) next.run = !!p.run;
  if (p.auto !== undefined) next.auto = !!p.auto;
  if (p.godMode !== undefined) next.godMode = !!p.godMode;
  if (p.godModeDeclined !== undefined) next.godModeDeclined = !!p.godModeDeclined;
  return normalize(next);
}

function modeFromConfig(cfg) {
  const c = normalize(cfg);
  if (c.godMode) return "god";
  if (!c.run) return "off";
  return c.auto ? "auto" : "supervised";
}

function applyMode(cfg, mode) {
  if (!MODES.includes(mode)) throw new Error("Modo inválido: " + mode);
  const c = normalize(cfg);
  if (mode === "off") return normalize(Object.assign({}, c, { run: false, auto: false, godMode: false }));
  if (mode === "supervised")
    return normalize(Object.assign({}, c, { run: true, auto: false, godMode: false }));
  if (mode === "auto") return normalize(Object.assign({}, c, { run: true, auto: true, godMode: false }));
  return normalize(Object.assign({}, c, { run: true, auto: false, godMode: true, godModeDeclined: false }));
}

/** Gera um token aleatório compatível com o relay (base64url, 24+ chars). */
function generateToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString("base64url");
}

/**
 * Copia o agent.js que veio no app para a pasta de dados somente quando ele
 * é mais novo. Se o agente já se auto-atualizou (versão maior local), a
 * versão local ganha — o app não faz downgrade.
 */
function copyBundledAgent(bundledPath, dataDir) {
  const dir = dataDir || defaultDataDir();
  const dest = path.join(dir, "agent.js");
  const bundled = readAgentVersion(bundledPath);
  const local = readAgentVersion(dest);
  if (!bundled) return { updated: false, from: local, to: local, motivo: "agent.js do app inválido" };
  if (local && !isNewer(bundled, local)) {
    return { updated: false, from: local, to: local, motivo: "local já está na mesma versão ou mais nova" };
  }
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmp = dest + ".tmp-" + process.pid;
  fs.copyFileSync(bundledPath, tmp);
  try {
    fs.chmodSync(tmp, 0o755);
  } catch (_) {}
  try {
    fs.renameSync(tmp, dest);
  } catch (_) {
    fs.copyFileSync(tmp, dest);
    try {
      fs.unlinkSync(tmp);
    } catch (_) {}
  }
  try {
    fs.chmodSync(dest, 0o755);
  } catch (_) {}
  return { updated: true, from: local, to: bundled, motivo: "agent.js do app é mais novo" };
}

module.exports = {
  DEFAULTS,
  MODES,
  defaultDataDir,
  configFile,
  normalize,
  readConfig,
  writeConfig,
  mergeConfig,
  modeFromConfig,
  applyMode,
  generateToken,
  copyBundledAgent,
};
