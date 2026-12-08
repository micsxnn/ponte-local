// Teste do chat ao vivo por lane (v1.6.0):
//  - mensagens de texto user/ai, cursor `chatSince` e isolamento por lane;
//  - imagem base64: metadados, bytes iguais em readChatImage, lane errada = null;
//  - o snapshot guarda SÓ metadados (nenhum base64 de imagem no disco);
//  - validações: mime, magic bytes, texto vazio, id inválido.
// Roda com: node --experimental-strip-types auditoria/teste-chat.mjs
import fs from "fs";
import path from "path";
import os from "os";
import { fileURLToPath } from "url";

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "ponte-chat-"));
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
const esperaErro = (fn, msg) => {
  let erro = null;
  try {
    fn();
  } catch (e) {
    erro = e;
  }
  ok(erro !== null, msg + (erro ? "" : " (não lançou erro)"));
};

// PNG 1x1 válido (magic bytes + IHDR/IEND mínimos)
const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PNG_BYTES = Buffer.from(PNG_1X1, "base64");

// ---------------------------------------------------------------- texto
const m1 = mod.addChatMessage("maquina_1", "user", "text", "ola da maquina 1");
const m2 = mod.addChatMessage("maquina_1", "ai", "text", "ola da IA");
const m3 = mod.addChatMessage("maquina_2", "user", "text", "ola da maquina 2");

ok(m1.from === "user" && m1.kind === "text" && m1.text === "ola da maquina 1", "mensagem de texto do usuário gravada");
ok(m2.from === "ai" && m2.text === "ola da IA", "mensagem de texto da IA gravada");
ok(m1.id < m2.id && m2.id < m3.id, "ids do chat são crescentes e globais");

const l1 = mod.chatSince(0, "maquina_1");
ok(l1.length === 2, "chatSince(0, maquina_1) devolve 2 mensagens (obtido: " + l1.length + ")");
ok(l1.every((m) => m.lane === "maquina_1"), "chatSince não vaza mensagem de outra lane");
ok(l1[0].id < l1[1].id, "chatSince ordena por id");
ok(mod.chatSince(m1.id, "maquina_1").length === 1, "chatSince(m1.id) devolve só as seguintes");
ok(mod.chatSince(0, "maquina_2").length === 1, "maquina_2 vê só a própria mensagem");
ok(mod.chatLastId("maquina_1") === m2.id, "chatLastId da lane = id da última mensagem");
ok(mod.chatLastId("lane_inexistente") === 0, "chatLastId de lane vazia = 0");

// ---------------------------------------------------------------- imagem
const img = mod.addChatMessage("maquina_1", "user", "image", "olha isso", {
  mime: "image/png",
  name: "pixel.png",
  data: PNG_1X1,
});
ok(img.kind === "image" && img.image, "mensagem de imagem gravada");
ok(img.image.mime === "image/png", "mime da imagem preservado");
ok(img.image.name === "pixel.png", "nome da imagem preservado");
ok(img.image.size === PNG_BYTES.length, "size = bytes decodificados (obtido: " + img.image.size + ")");
ok(img.text === "olha isso", "legenda da imagem preservada");
ok(!("data" in img.image) && !("data" in img), "mensagem NÃO carrega os bytes no estado");

const arqImg = path.join(DATA, "ponte-chat", img.id + ".png");
ok(fs.existsSync(arqImg), "arquivo da imagem em ponte-chat/<id>.png");
if (fs.existsSync(arqImg)) {
  const modo = fs.statSync(arqImg).mode & 0o777;
  ok(modo === 0o600, "arquivo da imagem em 0600 (obtido: " + modo.toString(8) + ")");
  ok(Buffer.compare(fs.readFileSync(arqImg), PNG_BYTES) === 0, "bytes no disco = bytes enviados");
}
const modoDirChat = fs.statSync(path.join(DATA, "ponte-chat")).mode & 0o777;
ok(modoDirChat === 0o700, "pasta ponte-chat em 0700 (obtido: " + modoDirChat.toString(8) + ")");

const lido = mod.readChatImage(img.id);
ok(!!lido && lido.mime === "image/png", "readChatImage devolve mime correto");
ok(!!lido && Buffer.compare(lido.data, PNG_BYTES) === 0, "readChatImage devolve os mesmos bytes");
ok(!!mod.readChatImage(img.id, "maquina_1"), "readChatImage com lane dona devolve a imagem");
ok(mod.readChatImage(img.id, "maquina_2") === null, "readChatImage com lane errada devolve null");
ok(mod.readChatImage(999999) === null, "readChatImage de id inexistente devolve null");
ok(mod.readChatImage(m1.id, "maquina_1") === null, "readChatImage de mensagem de texto devolve null");
ok(mod.readChatImage(0) === null && mod.readChatImage(-1) === null && mod.readChatImage(1.5) === null, "readChatImage recusa id inválido");
ok(mod.readChatImage(Number(NaN)) === null, "readChatImage recusa NaN (sem path traversal)");

// ---------------------------------------------------------------- validações
esperaErro(() => mod.addChatMessage("MAQUINA_1", "user", "text", "x"), "lane inválida é recusada");
esperaErro(() => mod.addChatMessage("maquina_1", "sistema", "text", "x"), "from inválido é recusado");
esperaErro(() => mod.addChatMessage("maquina_1", "user", "audio", "x"), "kind inválido é recusado");
esperaErro(() => mod.addChatMessage("maquina_1", "user", "text", "   "), "texto vazio é recusado");
esperaErro(() => mod.addChatMessage("maquina_1", "user", "text", "a".repeat(8001)), "texto > 8000 chars é recusado");
ok(!!mod.addChatMessage("maquina_1", "user", "text", "a".repeat(8000)), "texto de 8000 chars é aceito");
esperaErro(
  () => mod.addChatMessage("maquina_1", "user", "image", undefined, { mime: "image/svg+xml", name: "x.svg", data: PNG_1X1 }),
  "mime não permitido (svg) é recusado"
);
esperaErro(
  () => mod.addChatMessage("maquina_1", "user", "image", undefined, { mime: "image/png", name: "x.png", data: "nao-e-base64!!" }),
  "base64 inválido é recusado"
);
esperaErro(
  () => mod.addChatMessage("maquina_1", "user", "image", undefined, { mime: "image/png", name: "x.png", data: Buffer.from("GIF89a....").toString("base64") }),
  "conteúdo que não bate com o mime é recusado"
);
esperaErro(
  () => mod.addChatMessage("maquina_1", "user", "image", undefined, undefined),
  "imagem sem payload é recusada"
);

// ---------------------------------------------------------------- snapshot
const antes = mod.chatSince(0, "maquina_1").length;
mod.saveSnapshot(mod.ponte());
const snapPath = path.join(DATA, ".ponte-estado.json");
const snapTexto = fs.readFileSync(snapPath, "utf8");
const snap = JSON.parse(snapTexto);
ok(snap.v === 2, "snapshot continua v2");
ok(snap.chatSeq === mod.ponte().chatSeq, "snapshot guarda chatSeq");
ok(Array.isArray(snap.chat) && snap.chat.length >= antes, "snapshot guarda o chat");
const snapImg = snap.chat.find((m) => m.id === img.id);
ok(!!snapImg && snapImg.image && snapImg.image.mime === "image/png", "snapshot guarda os metadados da imagem");
ok(!snapTexto.includes(PNG_1X1), "snapshot NÃO contém o base64 da imagem");
ok(!snapTexto.includes(PNG_1X1.slice(0, 40)), "snapshot não contém sequer um prefixo do base64");
const modoSnap = fs.statSync(snapPath).mode & 0o777;
ok(modoSnap === 0o600, "snapshot em 0600 (obtido: " + modoSnap.toString(8) + ")");

// ---------------------------------------------------------------- presença
// Chat NÃO marca presença: só o /poll do agent.js faz isso. O app pode estar
// aberto com o agente parado — /status não pode dizer "conectada".
const ultimaVezAntes = mod.ponte().lanes["maquina_1"]?.lastSeen ?? 0;
mod.addChatMessage("maquina_1", "user", "text", "olá");
mod.addChatMessage("maquina_1", "ai", "text", "oi");
mod.chatSince(0, "maquina_1");
const ultimaVezDepois = mod.ponte().lanes["maquina_1"]?.lastSeen ?? 0;
ok(ultimaVezDepois === ultimaVezAntes, "chat não altera lastSeen da lane");
ok(mod.isConnected("maquina_1") === false, "chat não faz /status reportar a lane como conectada");

// snapshot antigo sem chat/chatSeq (v2 legado) é aceito como vazio — carga
// simulada chamando o mesmo caminho de carga num processo novo:
const scriptCarga = `
  process.env.PONTE_DATA_DIR = ${JSON.stringify(DATA)};
  const m = await import(${JSON.stringify(new URL("../relay/ponte-store.ts", import.meta.url).href)});
  const s = m.ponte();
  console.log(JSON.stringify({ chatSeq: s.chatSeq, chat: s.chat.length }));
  process.exit(0);
`;
const { execFileSync } = await import("child_process");
// grava um snapshot sem os campos novos e reabre num processo limpo
const legado = { ...snap };
delete legado.chat;
delete legado.chatSeq;
fs.writeFileSync(snapPath, JSON.stringify(legado), { mode: 0o600 });
const saida = execFileSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e", scriptCarga], {
  encoding: "utf8",
});
const carregado = JSON.parse(saida.trim().split("\n").pop());
ok(carregado.chatSeq === 0 && carregado.chat === 0, "snapshot v2 antigo carrega com chat vazio / chatSeq 0");

// ---------------------------------------------------------------- prune por lane
// 205 mensagens numa lane: sobram as últimas 200; a imagem antiga some do disco.
const imagemAntiga = mod.addChatMessage("maquina_2", "user", "image", undefined, {
  mime: "image/png",
  name: "velha.png",
  data: PNG_1X1,
});
const arqAntigo = path.join(DATA, "ponte-chat", imagemAntiga.id + ".png");
ok(fs.existsSync(arqAntigo), "imagem antiga existe antes do prune");
for (let i = 0; i < 205; i++) mod.addChatMessage("maquina_2", "user", "text", "msg " + i);
const daLane2 = mod.chatSince(0, "maquina_2");
ok(daLane2.length === 200, "prune mantém 200 mensagens por lane (obtido: " + daLane2.length + ")");
ok(!daLane2.some((m) => m.id === imagemAntiga.id), "a mensagem mais antiga saiu da lane");
ok(!fs.existsSync(arqAntigo), "arquivo da imagem podada foi apagado");
ok(mod.chatSince(0, "maquina_1").length > 0, "prune de uma lane não apaga a outra");
ok(!!mod.readChatImage(img.id, "maquina_1"), "imagem da lane 1 continua legível após prune da lane 2");

// ---------------------------------------------------------------- limpeza
fs.rmSync(DATA, { recursive: true, force: true });

console.log("");
console.log(falhas === 0 ? "PASSOU — chat íntegro" : "RESULTADO: " + falhas + " FALHA(S)");
process.exit(falhas === 0 ? 0 : 1);
