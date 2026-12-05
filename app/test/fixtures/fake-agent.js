#!/usr/bin/env node
"use strict";

const VERSION = "1.20.3";
const modo = process.env.FAKE_MODE || "ok";

function durma(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  if (modo === "token") {
    console.log("RELAY RECUSOU O TOKEN (401)");
    setInterval(() => {}, 1000);
    return;
  }
  if (modo === "approval") {
    process.stdout.write("╔═══════════════════════════════════════════════════════╗\n");
    await durma(20);
    process.stdout.write("║  PEDIDO DE COMANDO — MODO SUPERVISIONADO              ║\n");
    await durma(20);
    process.stdout.write("╚═══════════════════════════════════════════════════════╝\n");
    await durma(20);
    process.stdout.write("  Diretório: /home/teste\n");
    await durma(20);
    process.stdout.write("  Timeout  : 3 min\n");
    await durma(20);
    process.stdout.write("  ┌── comando proposto pela IA ──────────────\n");
    await durma(20);
    process.stdout.write("  │ echo oi\n");
    await durma(20);
    process.stdout.write("  └───────────────────────────────────────\n");
    process.stdin.resume();
    process.stdin.on("data", (d) => {
      console.log("RESPOSTA:" + String(d).trim());
    });
    setInterval(() => {}, 1000);
    return;
  }
  console.log("Conectado à ponte. Deixe esta janela aberta.");
  setInterval(() => {}, 1000);
}

main();
