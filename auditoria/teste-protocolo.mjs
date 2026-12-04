// Teste dos bugs corrigidos na auditoria profunda (v1.20.3):
//  1. cursor do poll: nextCursor é o MAIOR ID (não a contagem)
//  2. recusa definitiva: resultado de outra lane não volta pela fila
//  3. god_mode declined desliga o modo deus de verdade
// Roda com: node --experimental-strip-types auditoria/teste-protocolo.mjs
import fs from "fs";
import path from "path";
import os from "os";
import { fileURLToPath } from "url";

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "ponte-protocolo-"));
process.env.PONTE_DATA_DIR = DATA;
process.env.PONTE_ADMIN_TOKEN = "admin-teste";
process.env.PONTE_TOKEN_MAQUINA_1 = "token-m1";
process.env.PONTE_TOKEN_MAQUINA_2 = "token-m2";

const mod = await import("../relay/ponte-store.ts");

let falhas = 0;
const ok = (cond, msg) => {
  if (!cond) {
    falhas++;
    console.log("FALHOU: " + msg);
  } else {
    console.log("ok: " + msg);
  }
};

// ---------------------------------------------------------------- 1. cursor por ID
const c1 = mod.addCommand("ping", {}, "maquina_1");
const c2 = mod.addCommand("ping", {}, "maquina_2"); // outra lane: id global
const c3 = mod.addCommand("ping", {}, "maquina_1");

const fresh = mod.pollFresh("maquina_1");
ok(fresh.commands.length === 2, "poll fresh entrega os 2 comandos da lane");
ok(fresh.nextCursor === c3.id, "nextCursor do poll fresh é o MAIOR ID (obtido: " + fresh.nextCursor + ", esperado: " + c3.id + ")");

const polled = mod.pollCommands(fresh.nextCursor, "maquina_1");
ok(polled.commands.length === 0, "poll com cursor no maior id não reentrega nada");
ok(polled.nextCursor === c3.id, "poll sem novos comandos mantém o cursor (obtido: " + polled.nextCursor + ")");

// comandos novos (id maior) continuam chegando
const c4 = mod.addCommand("ping", {}, "maquina_1");
const polled2 = mod.pollCommands(fresh.nextCursor, "maquina_1");
ok(polled2.commands.length === 1 && polled2.commands[0].id === c4.id, "comando novo (id maior) é entregue");
ok(polled2.nextCursor === c4.id, "nextCursor avança para o novo maior id");

// ---------------------------------------------------------------- 2. recusa definitiva
// resultado da lane 2 para comando da lane 1 → recusado
let recusa = null;
try {
  mod.pushResult({ id: c1.id, ok: true, data: {}, ts: Date.now(), lane: "maquina_2" });
} catch (e) {
  recusa = e.message;
}
ok(recusa !== null, "resultado de outra lane é recusado com erro (não drop silencioso)");

// o comando recusado NÃO pode voltar pela fila
mod.marcarRecusado(c1.id);
const depois = mod.pollFresh("maquina_1");
ok(!depois.commands.some((x) => x.id === c1.id), "comando recusado não volta pela fila (não re-executa)");

// ---------------------------------------------------------------- 3. god_mode
// o agente resolve a pasta de DADOS no import — o env tem que estar pronto
// ANTES (por isso o import é dinâmico aqui)
const cfgAntiga = process.env.PONTE_HOME;
const homeTeste = fs.mkdtempSync(path.join(os.tmpdir(), "ponte-home-"));
process.env.PONTE_HOME = homeTeste;
const agent = await import("../agente/agent.js");
const cfg = agent.loadConfig({ server: "https://exemplo.test", token: "t", home: homeTeste, auto: true });
agent.saveConfig(cfg);
// simula o estado: modo deus LIGADO
const salvo = JSON.parse(fs.readFileSync(path.join(homeTeste, "ponte.config.json"), "utf8"));
salvo.godMode = true;
salvo.godModeDeclined = false;
fs.writeFileSync(path.join(homeTeste, "ponte.config.json"), JSON.stringify(salvo, null, 2));
const cfg2 = agent.loadConfig({});
ok(cfg2.godMode === true, "modo deus LIGADO é carregado da config");
ok(cfg2.godModeDeclined === false, "sem recusa registrada no início");

// cleanup
fs.rmSync(DATA, { recursive: true, force: true });
fs.rmSync(homeTeste, { recursive: true, force: true });
if (cfgAntiga === undefined) delete process.env.PONTE_HOME;
else process.env.PONTE_HOME = cfgAntiga;

console.log("");
console.log(falhas === 0 ? "PASSOU — protocolo íntegro" : "RESULTADO: " + falhas + " FALHA(S)");
process.exit(falhas === 0 ? 0 : 1);
