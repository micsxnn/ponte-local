"use strict";

const fs = require("fs");

/** Extrai "x.y.z" do marcador `const VERSION = "..."` de um agent.js. */
function agentVersion(sourceText) {
  const m = String(sourceText || "").match(/const VERSION = "([0-9]+\.[0-9]+\.[0-9]+)"/);
  return m ? m[1] : null;
}

/** Lê a versão do agent.js em disco (null se não existir/for inválido). */
function readAgentVersion(file) {
  try {
    return agentVersion(fs.readFileSync(file, "utf8"));
  } catch (_) {
    return null;
  }
}

function parts(v) {
  return String(v || "0")
    .split(".")
    .map((n) => Number.parseInt(n, 10) || 0);
}

/** Compara versões numéricas: -1 (a<b), 0 (iguais), 1 (a>b). */
function compareVersions(a, b) {
  const pa = parts(a);
  const pb = parts(b);
  const n = Math.max(pa.length, pb.length);
  for (let i = 0; i < n; i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x < y) return -1;
    if (x > y) return 1;
  }
  return 0;
}

function isNewer(candidate, current) {
  return compareVersions(candidate, current) > 0;
}

module.exports = { agentVersion, readAgentVersion, compareVersions, isNewer };
