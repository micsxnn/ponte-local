#!/usr/bin/env node
/*
 * Ponte Local — Agente v1.20.3 (Windows + Linux + macOS + Termux)
 * Roda no SEU computador e executa, sob comando do relay, uma lista FIXA de
 * operações de arquivo. run_command roda em shell de verdade (cmd.exe/bash -c)
 * — por isso a trava anticatástrofe bloqueia os vetores destrutivos conhecidos
 * (alvos catastróficos inclusive a home literal, encadeamento com &, $(),
 * backticks, pipes para interpretadores, xargs de destruição, aliases PS).
 * Sem rede além do próprio relay.
 *
 *   npx ponte-local --server https://SEU-LINK --token SEU_TOKEN --save
 *   (ou, com o agent.js na mão: node agent.js --server ... --token ... --save)
 *
 * Garantias:
 *  - Escopo: somente a sua home (pastas sensíveis bloqueadas)
 *  - Exclusões vão para a lixeira XDG do sistema (recuperáveis)
 *  - Tudo é registrado em ponte-log.jsonl (com desfazer)
 *  - Zero dependências: apenas Node.js puro
 *  - Leitura universal (v1.4.0): qualquer FORMATO (identificado por magic
 *    bytes) e qualquer TAMANHO (read_text/read_binary leem em pedaços com
 *    offset + maxBytes e devolvem proximoOffset)
 *  - modo deus (v1.5.1): run_command SEM confirmação s/N — a ativação é
 *    CONVERSACIONAL: a IA pergunta ao usuário NO CHAT depois de conectar e,
 *    com o aceite dele, envia god_mode {"enabled":true}; zero prompt no
 *    terminal; trava anticatástrofe permanece
 *  - Relatório da tarefa (v1.8.0): a IA fecha a tarefa com
 *    task_done e um RESUMO do que foi feito; o relatório mostra esse resumo
 *    (não lista comandos) e abre no editor de texto do usuário (Windows:
 *    start; Linux: xdg-open; macOS: open); quando a tarefa seguinte começa,
 *    a janela do relatório anterior é FECHADA na tela e o txt é apagado
 *  - Relatório OBRIGATÓRIO (v1.10.0, blindado na v1.10.5): não depende mais
 *    da IA mandar task_done — pausa longa entre comandos (padrão 3 min,
 *    PONTE_TAREFA_GAP_MS) ou o encerramento do agente fecham a tarefa
 *    sozinhos, com relatório aberto na tela do usuário do mesmo jeito.
 *    v1.10.5 corrige a falha real: o fechamento automático não depende mais
 *    de chegar COMANDO NOVO — o próprio loop de poll (a cada 1,5 s) vê a
 *    pausa e abre o relatório sozinho. Antes, com o agente como serviço
 *    (systemd), tarefa esquecida podia ficar SEM relatório para sempre.
 *  - Skill auto-atualizada (v1.5.0, otimizada na v1.9.1): baixa a SKILL.md do
 *    repo no boot e a cada 60 s → ~/ponte-agent/SKILL.md (ação skill_update
 *    força na hora). Otimizações v1.9.1: ETag/If-None-Match (304 = zero bytes
 *    baixados quando nada mudou), escrita ATÔMICA (tmp + rename — queda no
 *    meio nunca deixa SKILL.md truncado), backoff progressivo até 15 min em
 *    falhas de rede e aviso único de falha/recuperação (sem spam a cada minuto)
 *  - Saída visual (v1.9.0): spinner "rodando:" em toda ação em execução e
 *    caixa "output" com stdout/stderr/código ao fim de cada run_command.
 *    Adapta-se ao terminal: ANSI no Linux; no Windows o agente ATIVA o VT do
 *    console sozinho (PowerShell + P/Invoke, sem dependências) e, se não
 *    conseguir (console antigo), cai para \r + ASCII — nunca quebra. Sem TTY
 *    (saída redirecionada/app desktop) o spinner fica desligado.
 *  - Logo no terminal (v1.10.0): arte "PONTE AGENTE" em blocos no boot;
 *    degrada para banner ASCII em console antigo, locale sem UTF-8 ou
 *    terminal estreito — nunca sai embarreirado.
 *  - Termux/Android (v1.10.1): run_command resolve o bash sozinho
 *    (/bin/bash no desktop, $PREFIX/bin/bash no Termux — o Android não
 *    tem /bin). Lixeira XDG e tudo o mais funcionam dentro da home do
 *    Termux como uma máquina normal da ponte (lane própria).
 *  - Largura REAL do terminal (v1.10.4): caixa de output, banner e spinner
 *    medem a janela e SE ADAPTAM — o piso de 40 colunas forçava moldura
 *    mais larga que a janela (Termux em pé com fonte maior quebrava a
 *    moldura). Janela estreita = caixa estreita; só o texto quebra dentro.
 *    TTY sem "columns" usa getWindowSize(); piso 20 contra degenerescência;
 *    cap 100 em ultra-wide; pipe/arquivo segue no padrão 80.
 *
 *  - Screenshot (v1.13.0): as ações screenshot e screenshot_window tiram
 *    print da tela do usuário e devolvem a imagem em base64. ZERO dependência
 *    npm: o agente usa o que a distro JÁ traz — no Linux tenta import
 *    (ImageMagick), scrot, maim, gnome-screenshot, spectacle e grim; no
 *    Windows usa PowerShell + System.Drawing (nativo, sempre presente); no
 *    macOS usa screencapture; no Termux usa termux-screenshot. No X11 a
 *    janela pedida (por id, título ou classe) é capturada exatamente; no
 *    Wayland o compositor não expõe isso de forma genérica, então a janela
 *    EM FOCO é capturada e a resposta avisa. O título da janela vem da IA
 *    e NUNCA entra num shell (execFile com array de args) — sem injeção.
 *  - Mouse (v1.14.0): as ações mouse_position, mouse_move, mouse_click,
 *    mouse_scroll e mouse_drag mexem no cursor do usuário. ZERO dependência
 *    npm: no Windows usa PowerShell + user32 (nativo), no X11 o xdotool, no
 *    Wayland o ydotool/dotool, no Termux o `input` do Android, no macOS o
 *    cliclick. Coordenadas são inteiros validados e NUNCA entram num shell
 *    (execFile com array de args) — sem injeção possível.
 *  - Teclado (v1.16.0): as ações keyboard_type (digita texto) e keyboard_key
 *    (dispara atalhos: enter, tab, backspace, ctrl+c, ctrl+v...) mexem no
 *    teclado do usuário. ZERO dependência npm: no Wayland o ydotool (uinput),
 *    no X11 o xdotool, no Windows PowerShell + SendInput (nativo), no Termux
 *    o `input` do Android. SEGURANÇA: o texto digitado passa pelo MESMO
 *    dangerCheck do run_command (digitar "rm -rf /" num terminal é tão
 *    destrutivo quanto executar) e a ação exige o modo habilitado — a
 *    escalada continua física, digitada pelo usuário.
 *  - Skill como PACOTE (v1.17.0): a skill deixou de ser um .md solto e
 *    virou um pacote de arquivos (spec principal, variante "dentro da maquina",
 *    manual do usuario e recursos novos). O repo publica um manifesto
 *    (skill-manifest.json) que lista tudo; o agente baixa o pacote INTEIRO
 *    sozinho (boot + a cada 60 s) e remove o que saiu da skill nova. Um
 *    arquivo NOVO da skill chega sem precisar mudar codigo. O usuario
 *    tambem pode forcar: npx ponte-local update (baixa o agente novo + o
 *    pacote da skill). O usuario e o agente sao avisados, de forma simples,
 *    sempre que a skill muda.
 *  - Auto-update do AGENTE (v1.19.0): a skill ja se atualizava sozinha,
 *    mas o agent.js nao. Agora sim, e do mesmo jeito em TODAS as plataformas:
 *    e Node puro (sem shell, sem bash, sem curl). O agente checa a cada
 *    30 min, baixa a versao nova, valida com "node --check" e a PREPARA
 *    (agent.novo.js); no proximo boot ela entra em vigor, com backup do
 *    anterior. O agente nao se troca em execucao (seria perigoso): deixa
 *    pronto e avisa para reiniciar. Se voce roda do cache do npx, o
 *    proprio npx ja resolve a versao nova do npm.
 *  - Segurança v1.11.0 (audit com subagentes + skills security-review/
 *    security-and-hardening): trava anticatástrofe cobre && no meio do
 *    comando, flags com hífen interno (--no-preserve-root), find -delete,
 *    xargs destrutivo, tee/redirect para /dev/*, curl|bash, chmod/chown -R
 *    em pasta do sistema e rm com $VAR/".."; escopo valida realpath
 *    (symlink/junction não fura mais a home); credenciais (.env, .npmrc,
 *    .git-credentials, config e log do agente) bloqueadas para leitura
 *    remota; resultado do comando reenvia com retry e o cursor só avança
 *    com confirmação (rede caiu ≠ comando perdido); overwrite:true recusa
 *    pasta; timeout mata o GRUPO de processos; token aceito via env
 *    PONTE_AGENT_TOKEN; config com permissão 0600.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const http = require("http");
const https = require("https");
const { execFile, exec, spawn } = require("child_process");

const VERSION = "1.20.3";
const REQUEST_TIMEOUT_MS = 15000;

// SCRIPT_DIR = pasta do PACOTE (só para achar recursos que vêm com ele).
// Via npx isso é ~/.npm/_npx/<hash>/node_modules/... — efêmera! Então
// NADA que o agente produz (config, log, relatório, skill baixada) pode
// morar aqui: ia sumir no próximo `npx` com hash diferente.
const SCRIPT_DIR = __dirname;

// DATA_DIR = pasta do USUÁRIO, persistente. Config (com o token), log de
// auditoria, relatório da tarefa e a SKILL.md baixada moram aqui.
// Padrão: ~/ponte-agent (a mesma pasta da instalação manual) — ou
// $PONTE_HOME, se o usuário preferir outro lugar.
const DATA_DIR = (() => {
  const env = process.env.PONTE_HOME;
  if (env) return path.resolve(String(env));
  return path.join(os.homedir(), "ponte-agent");
})();

// garante que a pasta existe (0700: o token mora ali dentro)
try {
  fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
} catch (_) {
  /* sem permissão: os writes vão falhar com mensagem própria */
}

const CONFIG_FILE = path.join(DATA_DIR, "ponte.config.json");
const LOG_FILE = path.join(DATA_DIR, "ponte-log.jsonl");
const RELATORIO_FILE = path.join(DATA_DIR, "relatorio-ponte.txt");
// A skill e um PACOTE de arquivos, nao um .md solto. O manifesto
// (skill-manifest.json no repo) lista tudo que precisa estar na maquina:
// a spec principal, a variante "dentro da maquina", o manual do usuario e
// qualquer recurso novo que o repo adicione. Assim um arquivo NOVO da skill
// chega no agente sem precisar mudar codigo.
const SKILL_REPO_BASE =
  "https://raw.githubusercontent.com/micsxnn/ponte-local/main/";
const SKILL_URL = SKILL_REPO_BASE + "SKILL.md";
const SKILL_MANIFEST_URL = SKILL_REPO_BASE + "skill-manifest.json";
const SKILL_FILE = path.join(DATA_DIR, "SKILL.md");
const SKILL_MANIFEST_LOCAL = path.join(DATA_DIR, "skill-manifest.json");
const SKILL_DIR = path.join(DATA_DIR, "skill");

// ---- v1.20.2: verifica integridade do manifesto da skill (hashes + assinatura opcional) ----
// A chave publica (Ed25519, PKCS#8 SPKI base64) fica FIXA no codigo. O mantenedor
// gera o manifesto com "node scripts/gerar-manifesto.js --sign <chave_privada>"
// e publica no repo. O agente so valida — NUNCA gera assinatura.
const CHAVE_PUBLICA_MANIFESTO = null; // definida no build/gerar-manifesto; null = so hashes
function verificarManifesto(manifesto) {
  // hashes
  for (const item of manifesto.arquivos || []) {
    if (item.sha256) {
      const hash = crypto.createHash("sha256").update(item.conteudo || "").digest("hex");
      if (hash !== item.sha256) {
        return { erro: "hash invalido para " + item.origem + " (esperado " + item.sha256 + ", calculado " + hash + ")" };
      }
    }
  }
  // assinatura (opcional)
  if (manifesto.assinatura && CHAVE_PUBLICA_MANIFESTO) {
    const { algoritmo, chave_publica, assinatura_base64 } = manifesto.assinatura;
    if (algoritmo !== "Ed25519") return { erro: "algoritmo de assinatura nao suportado: " + algoritmo };
    if (chave_publica !== CHAVE_PUBLICA_MANIFESTO) return { erro: "chave publica do manifesto nao confere" };
    const copia = Object.assign({}, manifesto);
    delete copia.assinatura;
    const dados = JSON.stringify(copia, null, 2);
    const verificador = crypto.createVerify("sha256");
    verificador.update(dados);
    verificador.end();
    const pub = crypto.createPublicKey({ key: Buffer.from(chave_publica, "base64"), format: "der", type: "spki" });
    if (!verificador.verify(pub, Buffer.from(assinatura_base64, "base64"))) {
      return { erro: "assinatura do manifesto invalida" };
    }
  }
  return { erro: null };
}

// chave publica do manifesto (Ed25519, base64). Vem do scripts/gerar-manifesto.js
// quando roda com --sign. Se null, o agente valida so os hashes.
// o nome precisa terminar em .js: o node --check (usado para validar o
// download) aborta com ERR_UNKNOWN_FILE_EXTENSION em qualquer outra extensao
const AGENT_NOVO = path.join(DATA_DIR, "agent.novo.js");
const AGENT_CHECK_MS = 30 * 60 * 1000; // checa a cada 30 min
// rodando do cache do npx? entao o proprio npx ja resolve a versao nova
// do npm — trocar o arquivo de la seria inutil (o cache e efemero)
const EH_CACHE_NPX = /[/\\]\.npm[/\\]_npx[/\\]/.test(SCRIPT_DIR);
const SKILL_CHECK_MS = 60 * 1000; // no boot + a cada 60 s
const SKILL_BACKOFF_MAX_MS = 15 * 60 * 1000; // teto do backoff em falhas seguidas

let cfg = null; // preenchido no main()

// BUFFER DE LINHA DO TECLADO (v1.16.0)
// A trava anticatástrofe olha o texto digitado. Sem buffer, a IA burlaria
// digitando "rm -rf" (inofensivo sozinho), depois "/", depois Enter — cada
// parte passaria, mas a LINHA COMPLETA é destrutiva. O buffer acumula o que
// foi digitado e o Enter valida a linha inteira, como um terminal de verdade.
// (a declaracao do buffer vive junto dos helpers do teclado, mais abaixo)

// ---------------------------------------------------------------- utilidades
function stamp() {
  return new Date().toISOString();
}
function log(msg) {
  // %s em console.log trata a linha como formato (%d, %s do output do usuário
  // sumiriam) — escrever direto no stream é à prova disso
  const linha = "[" + stamp().slice(11, 19) + "] " + msg;
  if (tela.tty && tela.spinAtivo) {
    spinnerLimpaLinha();
    escreve(linha + "\n");
    spinnerDesenha();
  } else {
    escreve(linha + "\n");
  }
}
function fail(msg) {
  console.error("\n[x] " + msg + "\n");
  process.exit(1);
}
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
function audit(entry) {
  try {
    // rotação simples (v1.11.0): log > 20 MB vira .old — o append não pode
    // crescer sem teto; undo_last só lê a cauda de qualquer forma
    try {
      if (fs.statSync(LOG_FILE).size > 20 * 1024 * 1024)
        fs.renameSync(LOG_FILE, LOG_FILE + ".old");
    } catch (_) {}
    // v1.18.0: o log ficava 0644 (qualquer usuario da maquina lia o
    // historico inteiro de comandos) — agora e 0600, como a config.
    // mode so vale na CRIACAO; um log antigo continua 0644 — por isso o
    // chmod explicito.
    fs.appendFileSync(LOG_FILE, JSON.stringify(Object.assign({ ts: stamp() }, entry)) + "\n", { mode: 0o600 });
    try {
      fs.chmodSync(LOG_FILE, 0o600);
    } catch (_) {}
  } catch (_) {
    /* o log nunca deve derrubar o agente */
  }
}

// cauda do log p/ undo_last: lê no máximo 512 KB do fim (v1.11.0 — antes o
// undo carregava o log INTEIRO na memória; com meses de uso isso estourava)
function caudaLog(maxBytes) {
  const teto = maxBytes || 512 * 1024;
  try {
    const st = fs.statSync(LOG_FILE);
    const size = Math.min(st.size, teto);
    const buf = Buffer.alloc(size);
    const fd = fs.openSync(LOG_FILE, "r");
    try {
      fs.readSync(fd, buf, 0, size, st.size - size);
    } finally {
      fs.closeSync(fd);
    }
    const linhas = buf.toString("utf8").split("\n").filter(Boolean);
    return st.size > teto ? linhas.slice(1) : linhas; // 1ª linha pode estar cortada
  } catch (_) {
    return [];
  }
}

// ------------------------------------------- tela: spinner + caixa (v1.9.0)
// Linux/macOS: ANSI sempre existiu em terminal de distro. Windows: o cmd.exe
// clássico vem com o modo VT DESLIGADO — o agente tenta ativá-lo sozinho e,
// se não conseguir, tudo degrada para \r + ASCII. Nada aqui pode quebrar o
// agente: toda escrita é protegida e todo recurso tem fallback.
const tela = {
  tty: !!process.stdout.isTTY,
  vt: process.platform !== "win32",
  plataforma: process.platform,
  // braille no Linux (padrão npm/yarn); ASCII no Windows — o conhost com
  // fonte Consolas/raster não tem glifos braille, e "|/-\" renderiza em
  // qualquer fonte e codepage
  frames:
    process.platform === "win32"
      ? ["-", "\\", "|", "/"]
      : ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"],
  spinTimer: null,
  spinAtivo: false,
  spinRotulo: "",
  spinLargura: 0,
  spinInicio: 0,
};

function escreve(s) {
  try {
    process.stdout.write(s);
  } catch (_) {
    /* stream fechado — o agente continua */
  }
}

function larguraTerminal() {
  const out = process.stdout;
  let c = Number(out && out.columns) || 0;
  // TTY que ainda não preencheu "columns": pergunta a janela direto
  if (!c && out && out.isTTY && typeof out.getWindowSize === "function") {
    try {
      c = Number(out.getWindowSize()[0]) || 0; // [0]=colunas ([1]=linhas)
    } catch (_) {
      c = 0;
    }
  }
  if (!c) c = 80; // pipe/arquivo/janela de log: sem info de largura, padrão antigo
  // v1.10.4 — a moldura TEM que caber na janela REAL: nada de piso alto
  // (o piso de 40 forçava caixa de 38 colunas em janela de 35 — quebrava).
  // Piso 20 só contra degenerescência; cap 100 mantém a caixa legível
  // em ultra-wide. Janela de 30 cols? Caixa de 28, moldura íntegra.
  return Math.max(20, Math.min(c, 100));
}

// ------------------------------------------------------------------ logo (v1.10.0)
// PONTE AGENTE — arte em blocos (U+2588 e U+2591) com reflexo nas duas
// ultimas linhas. Renderiza em qualquer terminal UTF-8 do Linux (inclusive
// o console virtual) e no cmd/PowerShell do Windows 10+ (fonte Consolas,
// que tem os blocos; o Node escreve Unicode via WriteConsoleW, sem depender
// de codepage). Onde nao tem garantia (Windows 7/8 com fonte raster, janela
// de log do app desktop, locale sem UTF-8, terminal estreito) o banner cai
// para uma versao 100% ASCII — a arte nunca sai embarreirada na tela.
const LOGO = [
  "████   ███  █   █ █████ █████    █      ███   ███   ███  █",
  "█░░░█ █ ░░█ ██  █░ ░█░░░█░░░░░   █░    █ ░░█ █ ░░░ █ ░░█ █░",
  "████░░█░ ░█░█░█ █░░ █░░░████░░░  █░░   █░ ░█░█░ ░░░█████░█░░",
  "█░░░░ █░░ █░█░░██░░ █░░ █░░░░    █░░   █░░ █░█░░   █░░░█░█░░",
  "█░░░░░ ███ ░█░░ █░░ █░░ █████░   █████  ███ ░░███  █░░░█░█████",
  " ░░     ░░░ ░░░  ░░  ░░  ░░░░░    ░░░░░  ░░░ ░ ░░░  ░░  ░░░░░░░",
  "  ░      ░░░  ░   ░   ░   ░░░░░    ░░░░░  ░░░   ░░░  ░   ░ ░░░░░",
];
const LOGO_LARGURA = Math.max.apply(
  null,
  LOGO.map((l) => l.length)
);

// Decisão de suporte: TTY Linux = UTF-8 por padrão há mais de uma década
// (só recua se o locale for explicitamente não-UTF); Windows = só com TTY e
// Win10+ (Consolas tem os blocos; Win7/8 usa fonte raster que não tem).
function terminalSuportaLogo() {
  if (process.platform === "win32") {
    if (!process.stdout.isTTY) return false; // janela de log do app: fonte desconhecida
    const maj = parseInt(String(os.release()).split(".")[0], 10) || 0;
    return maj >= 10;
  }
  if (!process.stdout.isTTY) return true; // arquivo/pipe: UTF-8 no disco, sem risco de fonte
  const l = String(
    process.env.LC_ALL || process.env.LC_CTYPE || process.env.LANG || ""
  ).toLowerCase();
  return !l || l.includes("utf") || l.includes("65001");
}

function montarBanner(opts) {
  const unicode = !!(opts && opts.unicode);
  const largura = Math.max(
    40,
    Math.min(Number(opts && opts.largura) || 80, 100)
  );
  if (unicode && largura >= LOGO_LARGURA + 1) {
    return LOGO.map((l) => l.padEnd(LOGO_LARGURA));
  }
  const barra = "=".repeat(Math.min(largura - 2, 50));
  return [barra, "  P O N T E   A G E N T E", barra];
}

// tira escapes ANSI/OSC e \r do output dos comandos (ls --color, curl -#,
// barras de progresso) para caber limpo dentro da caixa
function limpaAnsi(s) {
  return String(s || "")
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "")
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b[@-_]/g, "")
    .replace(/\r/g, "");
}

// Windows: liga ENABLE_VIRTUAL_TERMINAL_PROCESSING (bit 0x0004) no console.
// O modo de console é da SESSÃO — o PowerShell filho seta e o cmd onde o
// agente roda recebe de graça. EncodedCommand (base64 UTF-16LE) elimina
// qualquer dor de quoting. Só devolve OK se o bit foi RELIDO de verdade:
// no Win7/8 o SetConsoleMode falha com esse flag (não existe lá) — sem essa
// re-leitura o agente acharia que tem VT e imprimiria lixo num console mudo.
function fonteVTWindows() {
  const mem =
    '[DllImport("kernel32.dll")]public static extern IntPtr GetStdHandle(int h);' +
    '[DllImport("kernel32.dll")]public static extern bool GetConsoleMode(IntPtr h,out int m);' +
    '[DllImport("kernel32.dll")]public static extern bool SetConsoleMode(IntPtr h,int m);';
  return (
    "try{" +
    "Add-Type -Namespace P -Name K -MemberDefinition '" +
    mem +
    "';" +
    "$h=[P.K]::GetStdHandle(-11);$m=0;" +
    "[void][P.K]::GetConsoleMode($h,[ref]$m);" +
    "[void][P.K]::SetConsoleMode($h,$m -bor 4);" +
    "$m2=0;[void][P.K]::GetConsoleMode($h,[ref]$m2);" +
    "Write-Output $(if($m2 -band 4){'OK'}else{'ERRO'})" +
    "}catch{Write-Output ERRO}"
  );
}

function ativaVTWindows() {
  if (tela.plataforma !== "win32" || !tela.tty || tela.vt) return;
  try {
    execFile(
      "powershell",
      [
        "-NoProfile",
        "-NonInteractive",
        "-EncodedCommand",
        Buffer.from(fonteVTWindows(), "utf16le").toString("base64"),
      ],
      { timeout: 10000, windowsHide: true, encoding: "utf8" },
      (err, so) => {
        if (!err && /OK/.test(String(so))) tela.vt = true;
      }
    );
  } catch (_) {
    /* sem powershell — segue no modo compatível */
  }
}

// ------------------------------------------------------------------ spinner
function spinnerDesenha() {
  const s = Math.floor((Date.now() - tela.spinInicio) / 1000);
  const f = tela.frames[Math.floor(Date.now() / 110) % tela.frames.length];
  let txt = f + " rodando: " + tela.spinRotulo + (s >= 1 ? " (" + s + "s)" : "");
  // NUNCA passar da largura do terminal — linha que quebra estraga o redesenho
  const max = Math.max(16, larguraTerminal() - 1);
  if (txt.length > max) txt = txt.slice(0, max - 3) + "...";
  if (tela.vt) escreve("\r\x1b[2K" + txt);
  else escreve("\r" + txt + " ".repeat(Math.max(0, tela.spinLargura - txt.length)));
  if (txt.length > tela.spinLargura) tela.spinLargura = txt.length;
}

function spinnerLimpaLinha() {
  if (tela.vt) escreve("\r\x1b[2K");
  else escreve("\r" + " ".repeat(Math.max(0, tela.spinLargura)) + "\r");
}

function spinnerInicio(rotulo) {
  if (!tela.tty || tela.spinTimer) return;
  tela.spinAtivo = true;
  tela.spinInicio = Date.now();
  tela.spinRotulo = String(rotulo || "").replace(/\s+/g, " ").trim();
  tela.spinLargura = 0;
  spinnerDesenha();
  tela.spinTimer = setInterval(spinnerDesenha, 110);
  if (tela.spinTimer.unref) tela.spinTimer.unref();
}

function spinnerFim() {
  if (tela.spinTimer) {
    clearInterval(tela.spinTimer);
    tela.spinTimer = null;
  }
  if (tela.spinAtivo) spinnerLimpaLinha();
  tela.spinAtivo = false;
  tela.spinRotulo = "";
  tela.spinLargura = 0;
}

// v1.10.2 — o spinner precisa ser PERCEBIDO: uma ação instantânea (list de
// 13 ms) ligava e desligava o girador antes do olho humano captar, e o
// usuário julgava que ele não existia. Ao fechar, segura o girador até
// completar este mínimo (só em TTY — sem TTY o spinner nem liga).
const SPIN_MINIMO_MS = 600;
const esperaMs = (ms) => new Promise((r) => setTimeout(r, ms));
async function spinnerGaranteMinimo() {
  if (!tela.tty || !tela.spinAtivo) return;
  const restante = SPIN_MINIMO_MS - (Date.now() - tela.spinInicio);
  if (restante > 0) await esperaMs(restante);
}

// ------------------------------------------------------------ caixa de output
// Imprime UMA vez, quando o comando termina — nada de redesenho, funciona do
// cmd.exe com fonte raster do Win7 ao Windows Terminal. Sem VT: caixa ASCII.
// v1.10.3 — NADA de truncar: linha maior que a largura QUEBRA (no espaço,
// se houver) e continua na linha seguinte, dentro da moldura. E a largura
// total da caixa fica 2 colunas abaixo do terminal: preencher a última
// coluna ativa o wrap automático do terminal e desalinha a moldura inteira
// (bug visto no Termux com o free -h).
// v1.10.4 — a largura passa a ser a LARGURA REAL da janela (larguraTerminal
// sem piso 40): terminal estreito = caixa estreita; só o texto quebra.
function quebraLargura(txt, larg) {
  const saida = [];
  for (const bruta of limpaAnsi(String(txt == null ? "" : txt)).replace(/\t/g, "    ").split("\n")) {
    const chars = [...bruta];
    if (chars.length <= larg) {
      saida.push(bruta);
      continue;
    }
    // linear (v1.12.0): antes re-espalhava a string a cada volta — O(n²),
    // e um stdout de 8 MB em linha única congelava o agente por minutos
    let start = 0;
    while (start < chars.length) {
      let pos = -1;
      for (let i = Math.min(start + larg, chars.length - 1); i > start; i--) {
        if (chars[i] === " ") {
          pos = i;
          break;
        }
      }
      if (pos <= start) pos = start + larg;
      saida.push(chars.slice(start, pos).join(""));
      start = pos;
      while (start < chars.length && chars[start] === " ") start++;
    }
  }
  return saida;
}

function caixaOutput(titulo, stdout, stderr, codigo) {
  const L = larguraTerminal();
  const interna = Math.max(12, L - 6);
  const gl = tela.vt
    ? { st: "┌", hr: "─", mi: "│", ml: "├", mr: "┤", sm: "┐", sl: "└", sr: "┘" }
    : { st: "+", hr: "-", mi: "|", ml: "+", mr: "+", sm: "+", sl: "+", sr: "+" };
  const encaixa = (v) => {
    const s = String(v);
    return s + " ".repeat(Math.max(0, interna - [...s].length));
  };
  const linha = (v) => gl.mi + " " + encaixa(v) + " " + gl.mi;
  const centro = (rot) => {
    const t = [...String(rot || "")].slice(0, interna - 2).join("");
    const fill = Math.max(1, interna - [...t].length - 1);
    return gl.st + gl.hr + " " + t + " " + gl.hr.repeat(fill) + gl.sm;
  };
  const linhasDe = (txt, cap) => {
    const quebradas = quebraLargura(txt, interna);
    while (quebradas.length && !quebradas[quebradas.length - 1].trim()) quebradas.pop();
    const fora = quebradas.slice(0, cap).map(linha);
    if (quebradas.length > cap)
      fora.push(linha("… (mais " + (quebradas.length - cap) + " linhas)"));
    return fora;
  };

  const fora = [];
  fora.push(
    centro(String(titulo || "output") + (codigo != null && codigo !== 0 ? " (código " + codigo + ")" : ""))
  );
  const so = linhasDe(stdout, 60);
  const se = linhasDe(stderr, 30);
  if (!so.length && !se.length) fora.push(linha("(sem saída)"));
  else {
    for (const l of so) fora.push(l);
    if (se.length) {
      fora.push(gl.ml + gl.hr + " stderr " + gl.hr.repeat(Math.max(1, interna - 7)) + gl.mr);
      for (const l of se) fora.push(l);
    }
  }
  fora.push(gl.sl + gl.hr.repeat(interna + 2) + gl.sr);
  return fora.join("\n");
}

// ---------------------------------------------------------------- config
function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) out[key] = true;
      else {
        out[key] = next;
        i++;
      }
    }
  }
  return out;
}

function loadConfig(cli) {
  let c = {};
  try {
    c = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
  } catch (_) {}
  if (cli.server) c.server = cli.server;
  if (cli.token) c.token = cli.token;
  if (!c.token && process.env.PONTE_AGENT_TOKEN)
    c.token = String(process.env.PONTE_AGENT_TOKEN); // token via env: não aparece no ps
  if (cli.home) c.home = cli.home;
  if (!c.server)
    fail(
      "Falta o servidor. Rode:\n" +
        "  npx ponte-local --server https://SEU-LINK-DE-PREVIEW --token SEU_TOKEN --save\n" +
        "  (ou, se você tem o agent.js na mão: node agent.js --server ... --token ... --save)\n" +
        "(link e token estão no chat)"
    );
  if (!c.token)
    fail(
      "Falta o token. Pegue-o no chat e rode de novo com --token SEU_TOKEN --save:\n" +
        "  npx ponte-local --server https://SEU-LINK --token SEU_TOKEN --save"
    );
  if (!/^https?:\/\//i.test(c.server)) c.server = "https://" + c.server;
  c.server = String(c.server).replace(/\/+$/, "");
  c.home = c.home ? path.resolve(String(c.home)) : os.homedir();
  try { fs.chmodSync(CONFIG_FILE, 0o600); } catch (_) {} // config guarda token: só o dono lê (v1.11.0)
  // Modo supervisionado: run_command só funciona se ativado explicitamente.
  // v1.18.0: --allow-run REBAIXA o autônomo. Antes, quem estava em auto e
  // digitava --allow-run para voltar a ser supervisionado CONTINUAVA
  // autônomo (o auto:true persistia) — o usuário achava que tinha voltado
  // ao prompt s/N e continuava com execucao automatica.
  if (cli["allow-run"]) {
    c.run = true;
    c.auto = false;
  }
  // Modo autônomo (--auto): run_command SEM confirmação (implica --allow-run).
  // A escalada de permissão é sempre FÍSICA — digitada por você no terminal.
  if (cli.auto) {
    c.run = true;
    c.auto = true;
  }
  // modo deus (v1.5.1): vive em ponte.config.json e implica run habilitado.
  // Nunca ativa via CLI flag — só god_mode enviado pela IA depois de o
  // usuário ACEITAR na conversa (a IA pergunta no chat, nunca no terminal).
  if (c.godMode) c.run = true;
  return c;
}

function saveConfig(c) {
  // v1.13.0: a config mora na pasta de DADOS do usuário (fora do pacote
  // npx). Se a escrita falhar, o erro precisa aparecer — antes a exceção
  // subia e era engolida pelo uncaughtException, e o modo deus "sumia"
  // sem ninguém perceber.
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  } catch (_) {}
  try {
    fs.writeFileSync(
      CONFIG_FILE,
      JSON.stringify({
        server: c.server,
        token: c.token,
        home: c.home,
        run: !!c.run,
        auto: !!c.auto,
        godMode: !!c.godMode,
        godModeDeclined: !!c.godModeDeclined,
      }),
      { encoding: "utf8", mode: 0o600 } // token em texto plano: só o dono lê
      // (v1.12.0: as opções iam parar no JSON.stringify e o arquivo nascia 0644;
      //  o chmod do boot consertava na releitura — agora nasce certo)
    );
    return true;
  } catch (e) {
    log("ERRO ao gravar a config em " + CONFIG_FILE + ": " + (e && e.message));
    log("A ponte NÃO vai lembrar do servidor/token no próximo boot. Verifique as permissões dessa pasta.");
    return false;
  }
}

// ---------------------------------------------------------------- HTTP
function apiCall(method, urlPath, body) {
  return new Promise((resolve, reject) => {
    let u;
    try {
      u = new URL(cfg.server + urlPath);
    } catch (e) {
      return reject(new Error("URL inválida: " + cfg.server + urlPath));
    }
    const lib = u.protocol === "https:" ? https : http;
    const payload = body ? Buffer.from(JSON.stringify(body), "utf8") : null;
    // POST grande (read_binary ~10 MB) não cabe em 15 s em link lento:
    // 15 s + 30 s por MB acima de 512 KB (v1.11.0 — resultado não se perde
    // nem o relay re-entrega o comando por timeout do agente)
    const timeoutMs =
      payload && payload.length > 512 * 1024
        ? REQUEST_TIMEOUT_MS + Math.ceil(payload.length / (1024 * 1024)) * 30000
        : REQUEST_TIMEOUT_MS;
    const req = lib.request(
      {
        hostname: u.hostname,
        port: u.port || (u.protocol === "https:" ? 443 : 80),
        path: u.pathname + u.search,
        method,
        timeout: timeoutMs,
        headers: Object.assign(
          { "x-ponte-token": cfg.token },
          payload
            ? { "content-type": "application/json", "content-length": payload.length }
            : {}
        ),
      },
      (res) => {
        const chunks = [];
        let size = 0;
        res.on("data", (c) => {
          size += c.length;
          if (size > 3 * 1024 * 1024) {
            req.destroy();
            reject(new Error("Resposta grande demais"));
          } else chunks.push(c);
        });
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let json = null;
          try {
            json = JSON.parse(text);
          } catch (_) {}
          // v1.20.3: o STATUS HTTP era ignorado — um 401/403/500 com corpo
          // JSON {"ok":false} era resolvido como se fosse sucesso, e o
          // chamador achava que o relay tinha aceitado. Agora 4xx/5xx
          // REJEITA a promise, com o status no erro (e no e.status).
          if (res.statusCode >= 400) {
            const msg = json && json.error ? String(json.error) : "HTTP " + res.statusCode;
            const e = new Error(msg + " (HTTP " + res.statusCode + ")");
            e.status = res.statusCode;
            return reject(e);
          }
          if (json === null) {
            return reject(new Error("Resposta não é JSON (HTTP " + res.statusCode + ")"));
          }
          resolve(json);
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error("Tempo esgotado")));
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

// ---------------------------------------------------------------- escopo
const BLOCKED_DIRS = new Set([
  ".ssh", ".gnupg", ".config", ".password-store", ".aws", ".kube",
  ".ponte-agent", "ponte-agent", ".docker", ".mozilla", "keyrings",
]);
// arquivos que carregam credencial direto — leitura remota NUNCA (v1.11.0)
const BLOCKED_FILES = new Set([
  ".env", ".npmrc", ".netrc", ".git-credentials", ".wgetrc", ".pypirc", ".htpasswd",
]);
// config e log do agente levam token/histórico: bloqueados por CAMINHO REAL,
// não por nome de pasta (antes bastava instalar fora de ~/ponte-agent)
const CAMINHOS_PROTEGIDOS = new Set([path.resolve(CONFIG_FILE), path.resolve(LOG_FILE)]);
// família do log (v1.12.0): a rotação cria ponte-log.jsonl.old — proteja o
// prefixo inteiro, não só o nome exato (o .old escapava da leitura remota)
const LOG_PREFIXO_PROTEGIDO = path.join(path.dirname(path.resolve(LOG_FILE)), "ponte-log.jsonl");
// v1.13.0: a pasta de DADOS do agente (config, log, relatório, skill
// baixada) é inteira bloqueada para leitura remota. Antes os caminhos
// protegidos saíam de __dirname — via npx isso aponta para o cache
// efêmero e a proteção não cobria nada.
const DATA_DIR_RESOLVIDO = path.resolve(DATA_DIR);
// caminho REAL da pasta de dados (o symlink aponta para outro lugar)
const DATA_DIR_REAL = (() => {
  try {
    return fs.realpathSync(DATA_DIR_RESOLVIDO);
  } catch (_) {
    return DATA_DIR_RESOLVIDO;
  }
})();
function caminhoProtegido(rp) {
  const r = path.resolve(rp);
  if (
    CAMINHOS_PROTEGIDOS.has(r) ||
    String(r).startsWith(LOG_PREFIXO_PROTEGIDO) ||
    r === DATA_DIR_RESOLVIDO ||
    r.startsWith(DATA_DIR_RESOLVIDO + path.sep)
  )
    return true;
  // v1.18.0: a comparacao era LEXICAL. Se a pasta de dados fosse um
  // symlink (PONTE_HOME apontando para outro lugar), o caminho REAL nao
  // casava — e a config com o token ficava legivel remotamente.
  // Compara tambem pelo caminho real.
  try {
    const real = fs.realpathSync(r);
    if (
      CAMINHOS_PROTEGIDOS.has(real) ||
      String(real).startsWith(LOG_PREFIXO_PROTEGIDO) ||
      real === DATA_DIR_REAL ||
      real.startsWith(DATA_DIR_REAL + path.sep)
    )
      return true;
  } catch (_) {
    /* caminho inexistente: a comparacao lexical acima ja valhou */
  }
  return false;
}

function assertAllowed(p) {
  let s = String(p);
  // ~ e %USERPROFILE% viram a home de verdade (v1.11.0 — antes "~/x" era
  // resolvido contra o cwd e variava conforme onde o agente nasceu)
  s = s.replace(/^~(?=\/|\\|$)/, cfg.home).replace(/^%USERPROFILE%(?=\/|\\|$)/i, cfg.home);
  let rp = path.resolve(s);
  const home = path.resolve(cfg.home);
  const foraDoEscopo = (caminho) =>
    caminho !== home && !caminho.startsWith(home + path.sep);
  if (foraDoEscopo(rp)) {
    throw new Error("Fora do escopo: só opero dentro de " + home);
  }
  // realpath (v1.11.0): symlink/junction dentro da home apontando pra fora
  // não fura mais o escopo — valida o caminho REAL, não só o lexical
  try {
    const real = fs.realpathSync(rp);
    if (real !== rp) {
      if (foraDoEscopo(real))
        throw new Error("Caminho real fora do escopo (symlink/junction): " + real);
      rp = real;
    }
  } catch (e) {
    if (e.message && e.message.indexOf("escopo") !== -1) throw e;
    // caminho ainda não existe (write): valida o ancestral existente mais próximo
    let anc = path.dirname(rp);
    for (let i = 0; i < 40 && anc !== path.dirname(anc); i++) {
      try {
        const real = fs.realpathSync(anc);
        if (foraDoEscopo(real))
          throw new Error("Ancestral do caminho é symlink para fora do escopo: " + real);
        break;
      } catch (e2) {
        if (e2.message && e2.message.indexOf("escopo") !== -1) throw e2;
        anc = path.dirname(anc);
      }
    }
  }
  const rel = path.relative(home, rp);
  const parts = rel.split(path.sep).filter(Boolean);
  if (parts.some((part) => BLOCKED_DIRS.has(part)))
    throw new Error("Pasta protegida no caminho");
  if (BLOCKED_FILES.has(path.basename(rp)) || caminhoProtegido(rp))
    throw new Error("Arquivo protegido (credenciais/config do agente) — acesso remoto bloqueado");
  return rp;
}

const SKIP_WALK = new Set([
  "node_modules", ".git", ".cache", "cache", ".thumbnails", "Trash",
  ".steam", ".var", "snap", "__pycache__", ".cargo", ".rustup", ".npm",
  "Cache", "Code Cache",
]);

function walk(rootRp, opts, cb) {
  const t0 = Date.now();
  const queue = [{ p: rootRp, depth: 0 }];
  let visited = 0;
  while (queue.length) {
    const { p, depth } = queue.shift();
    if (depth > (opts.maxDepth || 10)) return visited;
    if (opts.timeCapMs && visited % 400 === 0 && Date.now() - t0 > opts.timeCapMs) return visited;
    let entries;
    try {
      entries = fs.readdirSync(p, { withFileTypes: true });
    } catch (_) {
      continue;
    }
    for (const ent of entries) {
      visited++;
      if (visited > (opts.maxEntries || 80000)) return visited;
      const full = path.join(p, ent.name);
      if (ent.isDirectory()) {
        if (!SKIP_WALK.has(ent.name) && !BLOCKED_DIRS.has(ent.name))
          queue.push({ p: full, depth: depth + 1 });
        continue;
      }
      // v1.18.0: o search por conteudo lia .env/.npmrc/.git-credentials
      // (o read_text bloqueia, o search despejava o mesmo segredo)
      if (ent.isFile() && !BLOCKED_FILES.has(ent.name)) cb(full);
    }
  }
  return visited;
}

function looksBinary(rp) {
  const fd = fs.openSync(rp, "r");
  try {
    const buf = Buffer.alloc(8192);
    const n = fs.readSync(fd, buf, 0, 8192, 0);
    for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
    return false;
  } finally {
    fs.closeSync(fd);
  }
}

// ------------------------------------------------- leitura universal (v1.4.0)
// FORMATO: identifica o tipo pela assinatura (magic bytes). TAMANHO:
// read_text/read_binary aceitam offset+maxBytes e devolvem proximoOffset —
// arquivos de qualquer tamanho são lidos em pedaços, sem estourar memória
// nem o limite de corpo da ponte (12 MB).

// Pura: identifica o formato pelos primeiros bytes (até 16). null = sem assinatura.
function tipoPorAssinatura(head) {
  const hex = head.toString("hex");
  const txt = (o, l) => head.subarray(o, o + l).toString("latin1");
  if (hex.startsWith("89504e470d0a1a0a")) return "png";
  if (hex.startsWith("ffd8ff")) return "jpeg";
  if (hex.startsWith("47494638")) return "gif";
  if (hex.startsWith("424d")) return "bmp";
  if (txt(0, 4) === "RIFF") {
    const f = txt(8, 4);
    if (f === "WEBP") return "webp";
    if (f === "WAVE") return "wav";
    if (f === "AVI ") return "avi";
  }
  if (txt(4, 4) === "ftyp") return "mp4"; // mp4/mov/m4a (assinatura no byte 4)
  if (hex.startsWith("25504446")) return "pdf";
  if (hex.startsWith("504b0304") || hex.startsWith("504b0506") || hex.startsWith("504b0708"))
    return "zip"; // zip/docx/xlsx/jar/apk
  if (hex.startsWith("1f8b")) return "gzip";
  if (hex.startsWith("425a68")) return "bzip2";
  if (hex.startsWith("fd377a585a00")) return "xz";
  if (hex.startsWith("377abcaf271c")) return "7z";
  if (hex.startsWith("526172211a07")) return "rar";
  if (hex.startsWith("d0cf11e0a1b11ae1")) return "ole"; // .doc/.xls/.ppt antigos
  if (hex.startsWith("494433")) return "mp3";
  if (hex.startsWith("4f676753")) return "ogg";
  if (hex.startsWith("664c6143")) return "flac";
  if (hex.startsWith("7f454c46")) return "elf";
  if (hex.startsWith("4d5a")) return "exe"; // MZ — .exe/.dll do Windows
  if (hex.startsWith("00000100")) return "ico";
  if (hex.startsWith("53514c69746520")) return "sqlite";
  if (hex.startsWith("0061736d")) return "wasm";
  if (hex.startsWith("cafebabe")) return "class"; // bytecode java
  if (txt(0, 4) === "wOFF") return "woff";
  if (txt(0, 4) === "wOF2") return "woff2";
  if (hex.startsWith("00010000") || txt(0, 4) === "OTTO") return "fonte"; // ttf/otf
  if (txt(0, 7) === "!<arch>") return "ar"; // .a/.deb
  if (txt(0, 4) === "%!PS") return "postscript";
  if (hex.startsWith("4c000000")) return "lnk"; // atalho .lnk do Windows
  return null;
}

// Lê o início do arquivo e classifica: assinatura → tipo; sem assinatura →
// texto (com encoding) ou binário genérico. Nunca joga erro em caso estranho.
function sniffTipo(rp, size) {
  if (size === 0) return { tipo: "vazio", provavelTexto: true, encoding: null };
  const fd = fs.openSync(rp, "r");
  let head;
  try {
    head = Buffer.alloc(Math.min(16, size));
    fs.readSync(fd, head, 0, head.length, 0);
  } finally {
    fs.closeSync(fd);
  }
  const assinado = tipoPorAssinatura(head);
  if (assinado) return { tipo: assinado, provavelTexto: false, encoding: null };
  // ISO9660 esconde a assinatura em 0x8001
  if (size > 0x8006) {
    const fd2 = fs.openSync(rp, "r");
    try {
      const b = Buffer.alloc(5);
      fs.readSync(fd2, b, 0, 5, 0x8001);
      if (b.toString("latin1") === "CD001") return { tipo: "iso", provavelTexto: false, encoding: null };
    } finally {
      fs.closeSync(fd2);
    }
  }
  // sem assinatura conhecida: amostra decide texto × binário
  const fd3 = fs.openSync(rp, "r");
  try {
    const amostra = Buffer.alloc(Math.min(65536, size));
    const n = fs.readSync(fd3, amostra, 0, amostra.length, 0);
    const a = amostra.subarray(0, n);
    if (a.length >= 2 && a[0] === 0xff && a[1] === 0xfe)
      return { tipo: "texto", provavelTexto: true, encoding: "utf-16le" };
    if (a.length >= 2 && a[0] === 0xfe && a[1] === 0xff)
      return { tipo: "texto", provavelTexto: true, encoding: "utf-16be" };
    let ruins = 0;
    for (let i = 0; i < a.length; i++) {
      const c = a[i];
      if (c === 0 || (c < 32 && c !== 9 && c !== 10 && c !== 11 && c !== 12 && c !== 13) || c === 127)
        ruins++;
    }
    if (ruins / a.length > 0.02) return { tipo: "desconhecido", provavelTexto: false, encoding: null };
    return { tipo: "texto", provavelTexto: true, encoding: detectarEncoding(a) };
  } finally {
    fs.closeSync(fd3);
  }
}

// Detecta encoding de uma amostra: BOM → utf-8 estrito → cp1252 → latin1.
// A amostra pode ter sido cortada no meio do último caractere — o trim do
// decodificador utf-8 (temMais=true) cuida disso antes de desistir do utf-8.
function detectarEncoding(buf) {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return "utf-16le";
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) return "utf-16be";
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return "utf-8";
  if (decodificarUtf8Estrito(buf, true).ok) return "utf-8";
  try {
    new TextDecoder("windows-1252", { fatal: true }).decode(buf);
    return "windows-1252";
  } catch (_) {}
  return "latin1";
}

// utf-8 ESTRITO de um buffer. Se o pedaço termina no meio de um caractere e
// existem mais bytes no arquivo, corta o rabinho (o próximo read recomeça nele).
function decodificarUtf8Estrito(buf, temMais) {
  let fim = buf.length;
  if (temMais && fim > 0) {
    let i = fim - 1;
    while (i >= 0 && (buf[i] & 0xc0) === 0x80) i--;
    const nCont = fim - 1 - i;
    if (i >= 0 && (buf[i] & 0x80) !== 0) {
      // byte líder (11xxxxxx) no fim: se anuncia mais bytes do que existem,
      // o caractere está incompleto — corta (o próximo read recomeça nele)
      const lead = buf[i];
      let esperado = 1;
      if ((lead & 0xe0) === 0xc0) esperado = 2;
      else if ((lead & 0xf0) === 0xe0) esperado = 3;
      else if ((lead & 0xf8) === 0xf0) esperado = 4;
      if (esperado > nCont + 1) fim = i;
    }
  }
  if (fim === 0) return { ok: true, texto: "", usados: 0 };
  try {
    return { ok: true, texto: new TextDecoder("utf-8", { fatal: true }).decode(buf.subarray(0, fim)), usados: fim };
  } catch (_) {
    return { ok: false, texto: "", usados: 0 };
  }
}

// utf-16: dados já alinhados em limite de unidade (2 bytes). Corta byte ímpar
// e surrogate alta sem par do fim — ambos voltam no próximo pedaço.
function decodificarUtf16Pedaco(dados, enc, temMais) {
  let fim = dados.length - (dados.length % 2);
  if (temMais && fim >= 2) {
    const unidade =
      enc === "utf-16be"
        ? (dados[fim - 2] << 8) | dados[fim - 1]
        : dados[fim - 2] | (dados[fim - 1] << 8);
    if ((unidade & 0xfc00) === 0xd800) fim -= 2; // surrogate alta órfã
  }
  try {
    const texto = new TextDecoder(enc, { fatal: false }).decode(dados.subarray(0, fim));
    return { ok: true, texto, usados: fim };
  } catch (_) {
    return { ok: false, texto: "", usados: fim }; // build sem ICU completa
  }
}

// Coração do read_text: transforma um pedaço de bytes em texto decente.
// encoding "auto" detecta (BOM/utf-8/cp1252/latin1); ou força um fixo.
// Retorna { encoding, conteudo, consumidos } — consumidos em BYTES do arquivo.
function decodificarPedaco(buf, inicioAbs, temMais, encoding) {
  const auto = !encoding || encoding === "auto";
  if (!buf.length)
    return { encoding: auto ? "utf-8" : encoding, conteudo: "", consumidos: 0 };

  if (!auto && (encoding === "utf-16le" || encoding === "utf-16be")) {
    let dados = buf;
    let extras = 0;
    if (
      inicioAbs === 0 &&
      buf.length >= 2 &&
      ((encoding === "utf-16le" && buf[0] === 0xff && buf[1] === 0xfe) ||
        (encoding === "utf-16be" && buf[0] === 0xfe && buf[1] === 0xff))
    ) {
      dados = buf.subarray(2);
      extras = 2;
    }
    const r = decodificarUtf16Pedaco(dados, encoding, temMais);
    if (!r.ok) throw new Error("Este Node não tem decodificador " + encoding + " — use read_binary");
    return { encoding, conteudo: r.texto, consumidos: r.usados + extras };
  }

  if (!auto && (encoding === "windows-1252" || encoding === "latin1")) {
    // 1 byte = 1 caractere: sem fronteiras, lê tudo
    if (encoding === "latin1")
      return { encoding, conteudo: buf.toString("latin1"), consumidos: buf.length };
    try {
      return { encoding, conteudo: new TextDecoder("windows-1252", { fatal: true }).decode(buf), consumidos: buf.length };
    } catch (_) {
      return { encoding: "latin1", conteudo: buf.toString("latin1"), consumidos: buf.length };
    }
  }

  // auto: BOM utf-16 no primeiro pedaço declara o formato — decodifica direto
  if (auto && inicioAbs === 0 && buf.length >= 2 && (buf[0] === 0xff || buf[0] === 0xfe)) {
    if (buf[0] === 0xff && buf[1] === 0xfe && !(buf[2] === 0 && buf[3] === 0)) {
      const r = decodificarUtf16Pedaco(buf.subarray(2), "utf-16le", temMais);
      if (r.ok) return { encoding: "utf-16le", conteudo: r.texto, consumidos: r.usados + 2 };
    } else if (buf[0] === 0xfe && buf[1] === 0xff && !(buf[2] === 0 && buf[3] === 0)) {
      const r = decodificarUtf16Pedaco(buf.subarray(2), "utf-16be", temMais);
      if (r.ok) return { encoding: "utf-16be", conteudo: r.texto, consumidos: r.usados + 2 };
    }
  }

  // utf-8: primeiro pedaço pode ter BOM — tira
  let dados = buf;
  let extras = 0;
  if (inicioAbs === 0 && dados.length >= 3 && dados[0] === 0xef && dados[1] === 0xbb && dados[2] === 0xbf) {
    dados = dados.subarray(3);
    extras = 3;
  }
  const prim = decodificarUtf8Estrito(dados, temMais);
  if (prim.ok) return { encoding: "utf-8", conteudo: prim.texto, consumidos: prim.usados + extras };
  // continuação de caractere cortado na fronteira do pedaço anterior: pula até 3 bytes
  if (inicioAbs > 0) {
    let pula = 0;
    while (pula < 3 && pula < dados.length && (dados[pula] & 0xc0) === 0x80) pula++;
    if (pula > 0) {
      const r = decodificarUtf8Estrito(dados.subarray(pula), temMais);
      if (r.ok) return { encoding: "utf-8", conteudo: r.texto, consumidos: r.usados + pula + extras };
    }
  }
  // não é utf-8: textos antigos do Windows e depois latin1 puro
  try {
    return { encoding: "windows-1252", conteudo: new TextDecoder("windows-1252", { fatal: true }).decode(dados), consumidos: dados.length + extras };
  } catch (_) {}
  return { encoding: "latin1", conteudo: dados.toString("latin1"), consumidos: dados.length + extras };
}

function uniquePath(p) {
  if (!fs.existsSync(p)) return p;
  const dir = path.dirname(p);
  const ext = path.extname(p);
  const base = path.basename(p, ext);
  for (let i = 2; i < 10000; i++) {
    const cand = path.join(dir, base + "." + i + ext);
    if (!fs.existsSync(cand)) return cand;
  }
  throw new Error("Sem nome livre para " + p);
}

function fmtMB(n) {
  return +(n / 1048576).toFixed(1) + " MB";
}

// ------------------------------------------------- trava anticatástrofe
// No modo autônomo os comandos rodam SEM confirmação — mas os padrões abaixo
// são recusados sempre: destroem o sistema de uma vez e não têm desfazer.
// No modo supervisionado não se aplica (quem decide é o humano, com o aviso).
const ALVO_SISTEMA = /^(~\/?|\$HOME\/?|\/\*?|\/home\/?|\/home\/\*|\/boot(\/.*)?|\/etc(\/.*)?|\/usr(\/.*)?|\/var(\/.*)?|\/lib(\/.*)?|\/opt(\/.*)?|\/mnt(\/.*)?|\/media(\/.*)?|\/dev(\/.*)?|\/sys(\/.*)?|\/run(\/.*)?|\/proc(\/.*)?|\/root(\/.*)?|\*)$/;

// Alvos catastróficos no Windows (raiz de drive, pastas do sistema, home).
const ALVO_SISTEMA_WIN = /^(?:[a-z]:[\\/]?|[a-z]:[\\/]windows(?:[\\/].*)?|[a-z]:[\\/]program files(?: \(x86\))?(?:[\\/].*)?|[a-z]:[\\/]programdata(?:[\\/].*)?|[a-z]:[\\/]users(?:[\\/].*)?|\$home|~\/?|%systemroot%|\$env:(?:windir|systemroot|userprofile|programdata|username|computername))$/i;

// ---- v1.18.0: modelo estruturado do comando --------------------------
// A trava olhava a STRING do comando, entao "sudo -n rm -rf /", "bash -lc
// 'rm -rf /'" e "mv / /tmp/x" passavam. Aqui cada segmento da linha e
// lido como comando REAL: o primeiro token que nao e um "elevador" de
// privilegio (sudo/su/doas/pkexec/env/timeout/nice/command) e o comando.
const ELEVADORES = new Set([
  "sudo", "su", "doas", "pkexec", "env", "timeout", "nice", "ionice",
  "stdbuf", "setsid", "nohup", "command", "builtin", "exec", "eval",
]);

// extrai o comando principal de um segmento (ignora elevadores e as
// flags deles): "sudo -n rm -rf /" -> "rm"; "cmd /c rd /s" -> "rd"
function comandoPrincipal(seg) {
  let toks = String(seg || "").trim().split(/\s+/).filter(Boolean);
  let i = 0;
  // remove o wrapper do shell: cmd /c, powershell -c, bash -c
  while (i < toks.length) {
    const t = toks[i].toLowerCase();
    if (t === "cmd" || t === "cmd.exe" || t === "command.com") {
      i++;
      while (i < toks.length && toks[i].startsWith("/")) i++;
      if (i < toks.length && ["c", "k", "/c", "/k"].includes(toks[i].toLowerCase())) i++;
      continue;
    }
    if (t === "powershell" || t === "powershell.exe" || t === "pwsh") {
      i++;
      while (i < toks.length && toks[i].startsWith("-")) i++;
      if (i < toks.length && ["-c", "-command", "-encodedcommand"].includes(toks[i].toLowerCase())) i++;
      continue;
    }
    if (ELEVADORES.has(t)) {
      i++;
      // pula as flags do elevador (sudo -n -u root, env FOO=bar)
      while (i < toks.length) {
        const tk = toks[i];
        if (tk.startsWith("-")) {
          i++;
          continue;
        }
        // "env FOO=bar CMD" — pula as atribuicoes
        if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tk)) {
          i++;
          continue;
        }
        // "sudo -u root CMD" — o valor da flag fica como token seguinte
        if (i > 0 && /^-[uUgG]$/.test(toks[i - 1])) {
          i++;
          continue;
        }
        break;
      }
      continue;
    }
    break;
  }
  return i < toks.length ? toks[i].replace(/["']/g, "") : "";
}

// os tokens (flags inclusas) depois do comando principal
function tokensDoSegmento(seg, comando) {
  const toks = String(seg || "").trim().split(/\s+/).filter(Boolean);
  const i = toks.findIndex((t) => t.replace(/["']/g, "") === comando);
  if (i < 0) return [];
  return toks.slice(i + 1);
}

// os argumentos (nao-flag) de um segmento depois do comando principal
function argumentosDoSegmento(seg, comando) {
  return tokensDoSegmento(seg, comando).filter((t) => t && !t.startsWith("-"));
}

// ---- v1.20.1: a estrutura real do comando ------------------------------
// A trava olhava o PRIMEIRO token do segmento como "comando principal".
// Isso erra em tres casos que a auditoria achou:
//   "busybox rm -rf /"       → o comando real e o rm, o primeiro token e o alias
//   "$r -rf /" (r=rm)        → o comando real esta numa variavel
//   "do rm -rf $f" (em loop) → o comando real vem depois da palavra do loop
// Aqui o comando principal e resolvido de verdade.
const PALAVRAS_ESTRUTURA =
  /^(?:for|while|until|do|then|else|elif|in|select|function|case|esac|fi|done|\{|\}|\[\[|\]\]|\(\(|(\)))\s+/;
// wrappers que rodam OUTRO comando: "busybox rm ..." e "toybox rm ..."
const WRAPPERS_ALIAS = new Set(["busybox", "toybox"]);
function tiraEstrutura(seg) {
  let s = String(seg || "").trim();
  for (let i = 0; i < 12; i++) {
    const m = s.match(PALAVRAS_ESTRUTURA);
    if (!m) break;
    s = s.slice(m[0].length).trim();
  }
  return s;
}
function principalReal(seg) {
  const s = tiraEstrutura(seg);
  let cmd = comandoPrincipal(s);
  const baixo = cmd.toLowerCase();
  // v1.20.2: caminho absoluto esconde o comando — "/bin/rm -rf ~" e
  // "C:\\Windows\\System32\\del.exe" sao rm/del como qualquer um.
  if (/^\//.test(cmd) || /^[a-z]:[\\/]/i.test(cmd)) {
    const partes = cmd.split(/[\\/]/);
    let base = partes[partes.length - 1] || cmd;
    base = base.replace(/\.exe$/i, "");
    cmd = base;
  }
  if (WRAPPERS_ALIAS.has(baixo)) {
    const toks = s.trim().split(/\s+/);
    const i = toks.findIndex((t) => t.replace(/["']/g, "") === baixo);
    const prox = toks.slice(i + 1).find((t) => t && !t.startsWith("-"));
    if (prox) cmd = prox.replace(/["']/g, "").toLowerCase();
  }
  return cmd;
}

// um alvo com glob (* ou ?) nao pode ser checado literalmente: o shell
// expande. "rm -rf /home/u/*" apaga a home INTEIRA mesmo sem o glob.
function temGlob(alvo) {
  return /[*?]/.test(String(alvo || ""));
}

function dangerCheck(cmdline, ctx) {
  const homeRes = ctx && ctx.home ? path.resolve(String(ctx.home)) : null;
  const cwdRes = ctx && ctx.cwd ? path.resolve(String(ctx.cwd)) : homeRes;
  const homeRaw = ctx && ctx.home ? String(ctx.home) : null; // cru: no Linux, resolve() embaralha caminho Windows
  // fork bomb clássico: :(){ :|:& };:
  if (/:\s*\(\s*\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;?/.test(cmdline)) return "fork bomb";
  // expansão aninhada esconde o comando real do analisador (v1.12.0)
  if (/\$\(/.test(cmdline) || /`/.test(cmdline) || />\(/.test(cmdline) || /<\(/.test(cmdline))
    return "expansão de comando ($( ), backtick, <() ou >() — reformule sem aninhamento";
  // fork bomb em forma de função: "bomb(){ bomb|bomb & }; bomb"
  if (/\b\w+\s*\(\s*\)\s*\{[^}]*\|\s*\w+\s*&[^}]*\}\s*;?/.test(cmdline))
    return "fork bomb (função recursiva)";
  // ---- v1.20.1: a auditoria achou furos ESTRUTURAIS --------------------
  // A trava via o primeiro token do segmento como "comando principal".
  // Isso deixava passar, no modo autônomo:
  //   busybox rm -rf /              (alias esconde o rm)
  //   r=rm; $r -rf /                (comando numa variável)
  //   for f in /etc/*; do rm -rf $f (comando dentro de loop)
  //   awk 'BEGIN{system("rm -rf /")}' (interpretador com system())
  //   echo x > /etc/passwd          (escrita em arquivo de sistema)
  //   cd /etc && rm -f passwd       (cd escapa do escopo da home)
  const segsV = cmdline.split(/\n|;|&&|\|\||\||&/);
  // (a) comando vindo de variável/indireção
  for (const seg of segsV) {
    const s = tiraEstrutura(seg);
    if (!s) continue;
    const primeiro = (s.split(/\s+/)[0] || "").replace(/["']/g, "");
    if (/^\$\{?[A-Za-z_]/.test(primeiro))
      return "comando via variável/indireção (" + primeiro + ") — o comando real fica escondido";
  }
  // (b) awk com system(): o comando real roda dentro do interpretador
  if (/\bawk\b[^|;&]*\bsystem\s*\(/i.test(cmdline))
    return "awk com system() — o comando real fica escondido";
  // (c) loops de shell: percorrem caminhos de sistema ou executam destrutivo
  const COMANDOS_DESTRUTIVOS = new Set([
    "rm", "rmdir", "del", "erase", "shred", "srm", "mv", "ren", "rename",
    "dd", "mkfs", "mkfs.ext4", "wipefs", "fdisk", "sfdisk", "parted",
    "chmod", "chown", "truncate", "tee", "install", "ln",
  ]);
  for (const seg of segsV) {
    const cru = seg.trim();
    if (!cru) continue;
    const semEstrutura = tiraEstrutura(cru);
    if (semEstrutura === cru) continue; // nao era loop/estrutura
    // (c1) o loop percorre um caminho de sistema
    if (/^(?:for|while|until)\b/i.test(cru) &&
      /(?:^|\s)(?:\/etc|\/usr|\/bin|\/sbin|\/boot|\/lib|\/opt|\/root|\/proc|\/sys|\/dev|\/var)(?:\/|\s|\*|$)/i.test(cru))
      return "loop de shell sobre caminho de sistema (" + cru + ")";
    // (c2) o corpo do loop executa comando destrutivo
    const principal = principalReal(cru).toLowerCase();
    if (COMANDOS_DESTRUTIVOS.has(principal))
      return "loop de shell executando comando destrutivo (" + principal + ") — use as ações de arquivo, que vão para a lixeira";
  }
  // (d) escrita em area de sistema: redirect, tee, truncate, install, dd of=, ln
  const ehAlvoSistemaEscrita = (alvo) => {
    let a = String(alvo || "").trim().replace(/^["']|["']$/g, "");
    if (!a) return false;
    // dispositivos pseudo-permitidos (nao sao arquivos de sistema)
    if (/^\/dev\/(null|zero|random|urandom|stdin|stdout|stderr|tty|fd\/)/i.test(a)) return false;
    // Windows: raiz do drive e pastas do sistema
    if (/^[a-z]:[\\/]/i.test(a)) {
      const w = a.replace(/\\/g, "/");
      if (/^[a-z]:\/$/i.test(w)) return true;
      if (/^[a-z]:\/(?:windows|program files|program files \(x86\)|programdata)\b/i.test(w)) return true;
      // C:\Users: so e sistema quando e o PERFIL de OUTRO usuario — a home do
      // proprio usuario e area livre (v1.20.2)
      if (/^[a-z]:\/users\//i.test(w)) {
        const homeW = homeRaw ? homeRaw.replace(/\\/g, "/").replace(/\/+$/, "") : "";
        if (homeW && w.toLowerCase().startsWith(homeW.toLowerCase() + "/")) return false;
        if (!homeW) return true;
      }
      return false;
    }
    // Unix: areas do sistema (fora a home do usuario e /tmp)
    if (/^\/(?:etc|usr|bin|sbin|boot|lib|lib64|opt|root|proc|sys|srv|dev)(?:\/|$)/i.test(a)) return true;
    if (/^\/(?:var|run)(?:\/|$)/i.test(a)) {
      if (/^\/(?:var\/tmp|run\/user)\b/i.test(a)) return false;
      return true;
    }
    // home de OUTRO usuario
    if (/^\/home\/[^/]+(?:\/|$)/i.test(a)) {
      if (!homeRes) return true;
      const resolvido = path.resolve(a);
      if (resolvido !== homeRes && !resolvido.startsWith(homeRes + path.sep)) return true;
    }
    return false;
  };
  // (d1) redirecionamento de escrita: "> /etc/passwd", ">> arquivo"
  const reRedir = /(?:^|[^0-9<>])>>?\s*("[^"]+"|'[^']+'|\S+)/g;
  let mRedir;
  while ((mRedir = reRedir.exec(cmdline)) !== null) {
    const alvo = String(mRedir[1] || "").replace(/^["']|["']$/g, "");
    if (ehAlvoSistemaEscrita(alvo))
      return "escrita em arquivo de sistema (" + alvo + ")";
  }
  // (d2) comandos que escrevem em arquivo: tee/truncate/install/dd of=/ln
  for (const seg of segsV) {
    const cmd = principalReal(seg).toLowerCase();
    if (!["tee", "truncate", "install", "dd", "ln"].includes(cmd)) continue;
    const toks = seg.trim().split(/\s+/);
    const candidatos = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (/^of\s*=/i.test(t)) candidatos.push(t.replace(/^of\s*=\s*/i, ""));
      else if (cmd === "dd" && /^of=/i.test(t)) candidatos.push(t.slice(3));
      else if (cmd === "tee" && !t.startsWith("-")) candidatos.push(t);
      else if (cmd === "truncate" && !t.startsWith("-") && !/^\d/.test(t)) candidatos.push(t);
      else if (cmd === "install" && !t.startsWith("-") && i > 0) candidatos.push(t);
      else if (cmd === "ln" && !t.startsWith("-")) candidatos.push(t);
    }
    for (const alvo of candidatos) {
      if (ehAlvoSistemaEscrita(alvo))
        return "escrita em arquivo de sistema (" + alvo + ")";
    }
  }
  // (e) cd para fora do escopo: o cwd do run_command é validado, mas um cd
  // dentro do comando escapava dele ("cd /etc && rm -f passwd")
  for (const seg of segsV) {
    const cmd = principalReal(seg).toLowerCase();
    if (!["cd", "pushd", "chdir"].includes(cmd)) continue;
    const alvo = (argumentosDoSegmento(seg, cmd)[0] || "").replace(/["']/g, "");
    if (!alvo) continue; // cd sem argumento volta para a home
    if (alvo === "~" || alvo === "$HOME" || alvo === "%USERPROFILE%") continue;
    if (/\$/.test(alvo))
      return "cd com variável não resolvida (" + alvo + ")";
    if (!homeRes) continue;
    const exp = /^~/.test(alvo) ? path.join(homeRes, alvo.slice(1)) : alvo;
    const resolvido = path.isAbsolute(exp)
      ? path.resolve(exp)
      : path.resolve(cwdRes || homeRes, exp);
    if (resolvido !== homeRes && !resolvido.startsWith(homeRes + path.sep))
      return "cd para fora do escopo (" + alvo + " → " + resolvido + ")";
  }
  // (f) v1.20.2: exclusão pelo shell — o rm vai para a lixeira, ou é recusado
  // O que NÃO pode ir para a lixeira é recusado aqui:
  //   - alvo de sistema (/etc, /usr, /var, raiz do Windows...)
  //   - a home inteira
  //   - caminho com variável não resolvida (não dá para conferir o escopo)
  //   - rm via alias/elevador ("/bin/rm", "sudo rm", "command rm", "busybox rm")
  //     — esses escapariam da lixeira do agente
  const ehWin = /^[a-z]:[\\/]/i.test(homeRaw || "") || process.platform === "win32";
  const comandoDeExclusao = ehWin
    ? ["del", "erase", "rm", "rmdir", "rd", "remove-item"]
    : ["rm", "rmdir"];
  for (const seg of segsV) {
    const cru = seg.trim();
    if (!cru) continue;
    const cmd = principalReal(cru).toLowerCase();
    if (!comandoDeExclusao.includes(cmd)) continue;
    // invocação "crua" (a única que o agente consegue levar à lixeira)
    const crua = new RegExp("^\\s*" + cmd.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s", "i").test(cru);
    // /s (Windows) apaga em cascata — a lixeira nao garante a mesma semantica
    if (ehWin && /(^|\s)\/s\b/i.test(cru))
      return "exclusão recursiva via shell no Windows não passa pela lixeira — use a ação delete";
    if (!crua)
      return "rm via alias/elevador não passa pela lixeira — use a ação delete (" + cru + ")";
    // alvos (operandos): o resto, sem flags
    const toks = cru.trim().split(/\s+/);
    const inicio = toks.findIndex((t) => t.replace(/["']/g, "").toLowerCase() === cmd);
    const alvos = toks.slice(inicio + 1).filter((t) => t && !t.startsWith("-"));
    for (const alvo of alvos) {
      const limpo = alvo.replace(/["']/g, "");
      if (!limpo || limpo.startsWith("-")) continue;
      if (/\$/.test(limpo))
        return "rm com variável não resolvida (" + limpo + ") — use caminho literal ou a ação delete";
      if (ehWin) {
        // Windows: alvo de sistema = raiz do drive ou pasta do Windows
        const w = limpo.replace(/\\/g, "/");
        if (/^[a-z]:\/$/i.test(w))
          return "exclusão em arquivo de sistema (" + limpo + ") — use a ação delete";
        if (/^[a-z]:\/(?:windows|program files|program files \(x86\)|programdata)\b/i.test(w))
          return "exclusão em arquivo de sistema (" + limpo + ") — use a ação delete";
        // C:\Users: so e sistema o perfil de OUTRO usuario (v1.20.2)
        if (/^[a-z]:\/users\//i.test(w)) {
          const homeW = homeRaw ? homeRaw.replace(/\\/g, "/").replace(/\/+$/, "") : "";
          if (!homeW || !w.toLowerCase().startsWith(homeW.toLowerCase() + "/"))
            return "exclusão no perfil de outro usuário (" + limpo + ") — use a ação delete";
        }
        continue;
      }
      if (ehAlvoSistemaEscrita(limpo))
        return "exclusão em área de sistema (" + limpo + ") — use a ação delete";
      if (!homeRes) continue;
      const exp = /^~/.test(limpo) ? path.join(homeRes, limpo.slice(1)) : limpo;
      const resolvido = path.isAbsolute(exp)
        ? path.resolve(exp)
        : path.resolve(cwdRes || homeRes, exp);
      if (resolvido === homeRes)
        return "exclusão da home inteira — bloqueado";
      // fora da home so o /tmp (rascunho) e a propria lixeira: o resto é
      // recusado — o rm do shell é a lixeira, nao o sumidouro
      if (!resolvido.startsWith(homeRes + path.sep)) {
        const temporario = /^\/tmp(?:\/|$)/.test(resolvido) || /^\/var\/tmp(?:\/|$)/.test(resolvido);
        if (!temporario)
          return "exclusão fora da home (" + limpo + ") — o rm do shell só alcança a sua home";
      }
    }
  }
  // ---- v1.18.0: os bypasses que a auditoria achou -------------------
  // A regra real e "acao perigosa", nao "string perigosa". Estas formas
  // executam um comando destrutivo ESCONDIDO dentro de outra coisa.
  const segs = cmdline.split(/\n|;|&&|\|\||\||&/);
  const cmds = segs.map((g) => comandoPrincipal(g));
  // shell dentro de shell: bash -c, bash -lc, sh -c (com ou sem aspas)
  if (/\b(?:ba|z|k|da|c|tc|fi)?sh\b\s+-[a-z]*c\b/i.test(cmdline))
    return "shell dentro de shell (-c) — o comando real fica escondido";
  // eval: executa o que for passado
  if (cmds.some((c) => c === "eval")) return "eval (executa texto como comando)";
  // interpretador com codigo inline: python -c, perl -e, ruby -e, node -e
  for (const seg of segs) {
    // v1.20.2: principalReal — "/usr/bin/python3 -c ..." tambem e interpretador
    const c = principalReal(seg).toLowerCase();
    if (/^(python[0-9.]*|perl|ruby|php|node|nodejs|lua|tclsh|awk)$/.test(c)) {
      const resto = tokensDoSegmento(seg, c);
      if (resto.some((a) => /^-[a-z]*[ecr]$/i.test(a)))
        return "interpretador com codigo inline (" + c + ") — o comando real fica escondido";
    }
    // source / . / ./script: executar script
    if (c === "source" || c === ".") return "execucao de script (source)";
    if (/^\.\//.test(c) || /^\.\w+\.sh$/.test(c)) return "execucao de script";
    // alias: define um comando perigoso para o proximo
    if (c === "alias" || c === "unalias") return "alias de comando — reformule sem alias";
    // history expansion do shell: !! repete o comando anterior
    if (/!!/.test(seg)) return "expansão de histórico (!!)";
  }
  // ler credenciais do sistema (qualquer leitor, nao so o cat)
  for (const seg of segs) {
    const c = comandoPrincipal(seg).toLowerCase();
    if (/^(cat|head|tail|less|more|sed|grep|awk|strings|nl|cut|tac|xxd|od|base64|cp|install|rsync)$/.test(c)) {
      const resto = argumentosDoSegmento(seg, c).join(" ");
      if (/\/(?:etc\/shadow|etc\/gshadow|etc\/sudoers)\b/.test(resto))
        return "leitura de arquivo de credenciais (" + c + ")";
    }
  }
  // ler credenciais do USUARIO (a trava de pastas sensiveis nao vale para
  // o run_command — ele roda no shell, fora do escopo de arquivos)
  if (/(?:^|[\s'"/~])\/?(?:home\/[a-z0-9._-]+)?\/\.(?:ssh|aws|gnupg|config|kube|npmrc|netrc|git-credentials|password-store|docker|bash_history|zsh_history|local_history)\b/i.test(cmdline))
    return "leitura de credencial do usuario (pasta sensivel)";
  if (/\bprintenv\b|\/proc\/self\/environ/i.test(cmdline))
    return "leitura de variaveis de ambiente (podem conter segredos)";
  // v1.20.1: "env" sozinho tambem DUMPA o ambiente — "env FOO=bar cmd" nao,
  // porque ai o env e um wrapper (comandoPrincipal ja pula o env).
  for (const seg of segsV) {
    if (/^\s*env\s*$/i.test(seg))
      return "leitura de variaveis de ambiente (podem conter segredos)";
  }
  // derrubar a maquina / o servico / o usuario
  if (cmds.some((c) => ["shutdown", "reboot", "halt", "poweroff", "init"].includes(c.toLowerCase())))
    return "desligar/reiniciar a maquina";
  if (/\bkill\s+(-9\s+)?1\b/.test(cmdline) || /\bpkill\b[^|;&]*\broot\b/i.test(cmdline))
    return "matar o init/root";
  if (/\bservice\s+\S+\s+stop\b/i.test(cmdline)) return "parar servico (service)";
  if (/\b(?:apt-get|apt|dpkg|yum|dnf|rpm)\s+[^|;&]*\b(?:remove|purge|uninstall|autoremove)\b/i.test(cmdline))
    return "remocao de pacote do sistema";
  if (/\bpacman\b[^|;&]*\s-[a-zA-Z]*R[a-zA-Z]*\b/i.test(cmdline))
    return "remocao de pacote do sistema (pacman -R)";
  if (/\biptables\b[^|;&]*\s-F\b|\bnft\b[^|;&]*\bflush\b|\bufw\b[^|;&]*\bflush\b/i.test(cmdline))
    return "limpar firewall";
  if (/\b(?:chattr|setfacl)\b[^|;&]*\s+[^|;&]*\s+\//.test(cmdline))
    return "mudar atributos/ACL na raiz";
  if (/\buserdel\b|\bdeluser\b|\bgroupdel\b/i.test(cmdline)) return "remover usuario/grupo";
  // limpeza em massa de docker: apaga volumes/imagens/containers
  if (/\bdocker\b[^|;&]*\b(?:system|volume|image|container|network)\s+prune\b/i.test(cmdline))
    return "docker prune (limpeza em massa)";
  // copiar alvo de sistema: "cp -a / /tmp/copia" cria uma copia do sistema
  // inteiro (e o original continua la — mas o espelho é perigoso e ocupa
  // o disco todo)
  for (const seg of segs) {
    const c = comandoPrincipal(seg).toLowerCase();
    if (c === "cp" || c === "rsync" || c === "tar" || c === "dd") {
      for (const alvo of argumentosDoSegmento(seg, c)) {
        const limpo = alvo.replace(/["']/g, "");
        if (!limpo) continue;
        const base = temGlob(limpo) ? limpo.split(/[*?]/)[0] : limpo;
        if (base === "/" || base === "/*" || ALVO_SISTEMA.test(base))
          return "copiar alvo de sistema (" + alvo + ")";
      }
    }
  }
  // escrever em dispositivo por ferramentas que nao sao dd/shred
  if (/\b(hdparm|badblocks|blkdiscard|mkswap|fsck|resize2fs|mke2fs|mkdosfs|lvremove|sgdisk|gdisk|dmsetup|cryptsetup)\b[^|;&]*\/?dev\/(sd|nvme|mmcblk|hd|vd|mapper|disk|vg|xvd|md)/i.test(cmdline))
    return "escrita em dispositivo (ferramenta de disco)";
  if (/\bzpool\b[^|;&]*\bdestroy\b/i.test(cmdline)) return "zpool destroy (apaga o pool)";
  // encher o disco (DoS persistente)
  if (/\b(?:truncate|fallocate|dd)\b[^|;&]*\s+(?:-s\s+)?\d+[GM]/i.test(cmdline) && !/\bof=\/dev\//i.test(cmdline))
    return "criar arquivo gigante (DoS de disco)";
  if (/\bdd\b[^|;&]*\bof=\s*\/(?!dev\/)/i.test(cmdline) && /\bcount=\d{6,}/i.test(cmdline))
    return "dd com count enorme (DoS de disco)";
  // Windows: registry, contas, antivirus, boot
  if (/\breg\s+(?:delete|remove)\b[^|;&]*\bHK(?:LM|CU|U|CR)\b/i.test(cmdline))
    return "reg delete (registro do Windows)";
  if (/\bnet\s+user\b[^|;&]*\/(?:delete|add)\b/i.test(cmdline))
    return "net user (conta do Windows)";
  if (/\bset-mppreference\b/i.test(cmdline)) return "desligar o antivirus do Windows";
  if (/\bbcdedit\b/i.test(cmdline)) return "bcdedit (boot do Windows)";
  if (/\btakeown\b|\bicacls\b[^|;&]*\/reset/i.test(cmdline))
    return "mudar dono/permissoes do sistema";
  // formatar / apagar assinaturas de filesystem
  if (/\bmkfs(\.[a-z0-9]+)?\b/i.test(cmdline)) return "mkfs (formatar filesystem)";
  if (/\bwipefs\b/i.test(cmdline)) return "wipefs";
  // escrever direto em dispositivo de bloco
  if (/\bdd\b[^|;&]*\bof\s*=\s*\/dev\/(sd|nvme|mmcblk|hd|vd|loop)/i.test(cmdline))
    return "dd escrevendo em dispositivo";
  if (/\bshred\b[^|;&]*\/dev\/(sd|nvme|mmcblk|hd|vd)/i.test(cmdline))
    return "shred em dispositivo";
  // shred em arquivo comum: sobrescreve o conteudo e NAO passa pela lixeira
  if (/\bshred\b/i.test(cmdline)) return "shred (apaga sem lixeira, sem desfazer)";
  if (/(^|[^a-z0-9])>\s*\/dev\/(sd|nvme|mmcblk|hd|vd)/i.test(cmdline))
    return "escrita direta em dispositivo";
  // destruição em massa além do rm (v1.11.0): find -delete, xargs destrutivo,
  // tee/redirect para dispositivo, script da internet direto no shell,
  // chmod/chown -R em pasta do sistema
  if (/\bfind\b[^|;&]*\s-delete\b/i.test(cmdline)) return "find -delete (remoção em massa)";
  if (/\bxargs\b\s+(?:-0\s+)?(?:sudo\s+)?(rm|dd|mkfs|shred)\b/i.test(cmdline))
    return "xargs com comando destrutivo";
  // xargs com flags no meio (v1.12.0): "ls / | xargs -I{} rm -rf {}" passava
  if (/\bxargs\b[^|;&]*\b(rm|dd|mkfs|shred)\b/i.test(cmdline))
    return "xargs com comando destrutivo (flags no meio)";
  if (/(\||^)\s*(sudo\s+)?tee\s+[^|;&]*\/dev\/(sd|nvme|mmcblk|hd|vd|mapper)/i.test(cmdline))
    return "tee escrevendo em dispositivo";
  if (/(^|[^a-z0-9])>>?\s*\/dev\/(sd|nvme|mmcblk|hd|vd|mapper|sysrq-trigger|kmsg|sync|console)\b/i.test(cmdline))
    return "escrita direta em dispositivo";
  // qualquer escrita em /dev: sysrq, consoles, kmsg...
  if (/(^|[^a-z0-9])>>?\s*\/dev\//i.test(cmdline) && !/\/dev\/(null|zero|random|urandom|stdin|stdout|stderr|tty|fd\/)\b/i.test(cmdline))
    return "escrita em /dev";
  if (/\bcp\b[^|;&]*\s\/dev\/(sd|nvme|mmcblk|hd|vd|mapper)/i.test(cmdline))
    return "cp escrevendo em dispositivo";
  if (/\b(curl|wget)\b[^|;&]*\|\s*(sudo\s+)?(ba|z|da|k)?sh\b/i.test(cmdline))
    return "script da internet executado direto no shell";
  // pipe para interpretador de qualquer origem (v1.12.0): base64 -d|sh etc.
  if (/\|\s*(?:sudo\s+)?(?:ba|z|da|k)?sh\b/i.test(cmdline)) return "execução de shell via pipe";
  if (/\|\s*(?:sudo\s+)?(?:python\d?|perl|ruby|php)\b/i.test(cmdline))
    return "execução de interpretador via pipe";
  if (/\b(chmod|chown)\b\s+(-R|--recursive)\b[^|;&]*\s+\/(etc|usr|boot|var|lib|bin|sbin|opt)\b/i.test(cmdline))
    return "chmod/chown recursivo em pasta do sistema";
  // ---- v1.16.0: a lista e de "STRINGS perigosas"; o requisito real e
  // "ACOES perigosas". Estes padroes executam um comando destrutivo
  // ESCONDIDO dentro de outra coisa — e a travacao do run_command tambem
  // os deixava passar.
  //
  // As regras olham o COMANDO PRINCIPAL de cada segmento (o primeiro token
  // depois de "sudo"), nao a palavra solta: "echo shutdown" so imprime a
  // palavra e tem que passar.
  const principalDe = (seg) => {
    const t = seg.trim().replace(/^(?:sudo\s+)+/i, "").replace(/^\(\s*/i, "").split(/\s+/)[0] || "";
    return t.replace(/["']/g, "").toLowerCase();
  };
  const segmentosCmd = cmdline.split(/\n|;|&&|\|\||\||&/);
  const algumPrincipal = (...nomes) => segmentosCmd.some((seg) => nomes.includes(principalDe(seg)));

  // shell dentro de shell: bash -c 'rm -rf /'
  if (/\b(?:ba|z|k|da|c)?sh\b\s+-c\s+['"]/.test(cmdline))
    return "shell dentro de shell (-c) — o comando real fica escondido";
  // find com -exec/-execdir rodando um destrutivo
  if (/\bfind\b[^|;&]*\s-(?:exec|execdir)\b[^|;&]*\b(rm|dd|mkfs|shred|chmod|chown)\b/i.test(cmdline))
    return "find com -exec destrutivo";
  // find -exec com interpretador: "find / -exec python3 -c '...'"
  if (/\bfind\b[^|;&]*\s-(?:exec|execdir)\b[^|;&]*\b(?:python[0-9.]*|perl|ruby|php|node|bash|sh|zsh)\b/i.test(cmdline))
    return "find com -exec de interpretador";
  // execucao de script: sh x.sh, bash x.sh (o sh tem que ser o COMANDO)
  if (algumPrincipal("sh", "bash", "zsh", "ksh", "dash", "csh", "tcsh") && /\.(?:sh|bash)\b/.test(cmdline))
    return "execucao de script";
  // download + execucao (o pipe ja e coberto; falta o && / ; / ||)
  if (/\b(curl|wget)\b[^|;&]*\b(?:ba|z|k|da|c)?sh\b/i.test(cmdline))
    return "download + execucao de script";
  // derrubar a maquina (so quando e o comando principal)
  if (algumPrincipal("shutdown", "reboot", "halt", "poweroff"))
    return "desligar/reiniciar a maquina";
  // parar/desabilitar servico (so quando e o comando principal)
  if (algumPrincipal("systemctl") && /\bsystemctl\s+(?:stop|disable|mask)\b/i.test(cmdline))
    return "parar/desabilitar servico";
  // ler credenciais do sistema (so quando o cat e o comando principal)
  if (algumPrincipal("cat") && /\/(?:etc\/shadow|etc\/sudoers)\b/.test(cmdline))
    return "leitura de arquivo de credenciais";
  // v1.16.0: chmod/chown na RAIZ ("/", com ou sem -R) e recursivo na HOME
  // passavam — a regex acima so pegava /etc, /usr, /boot... A trava e o
  // digitacao de teclado usam esta mesma funcao, entao a lacuna valia pros
  // dois lados.
  {
    const ehRec = (seg) => /\b(chmod|chown)\b\s+(-R|--recursive)\b/i.test(seg);
    // so o segmento em que chmod/chown e o COMANDO PRINCIPAL: "echo chmod /"
    // so imprime a palavra e tem que passar
    const segChmod = cmdline
      .split(/\n|;|&&|\|\||\||&/)
      .find((seg) => {
        if (!/\b(chmod|chown)\b/i.test(seg)) return false;
        const primeiro = (seg.trim().replace(/^(?:sudo\s+)+/i, "").split(/\s+/)[0] || "").replace(/["']/g, "").toLowerCase();
        return primeiro === "chmod" || primeiro === "chown";
      });
    if (segChmod) {
      const recursivo = ehRec(segChmod);
      const toksChmod = segChmod.trim().split(/\s+/);
      for (const t of toksChmod) {
        if (t.startsWith("-")) continue;
        const limpo = t.replace(/["']/g, "");
        if (!limpo) continue;
        // "/" e "/*" sao a raiz; "/." e "/.." tambem (a mesma raiz, escrito
        // de outro jeito) — e "$HOME" e a home
        const ehRaiz = limpo === "/" || limpo === "/*" || limpo === "/." || limpo === "/..";
        let ehHome = false;
        if (homeRes) {
          const exp = /^~/.test(limpo) ? path.join(homeRes, limpo.slice(1)) : limpo;
          const resolvido = path.isAbsolute(exp) ? path.resolve(exp) : path.resolve(cwdRes || homeRes, exp);
          ehHome = resolvido === homeRes;
        }
        // variavel nao resolvida: o alvo real e desconhecido (mesma regra
        // do rm recursivo)
        if (/\$/.test(limpo))
          return "chmod/chown com variavel nao resolvida (" + t + ") — use caminho literal";
        // na raiz, com ou sem recursivo, muda a permissão de tudo: catástrofe
        if (ehRaiz) return "chmod/chown na raiz do sistema";
        // na home, so quando e recursivo (o resto da home e do usuario)
        if (ehHome && recursivo) return "chmod/chown recursivo na sua home";
      }
    }
  }
  // particionador de disco: mesma classe do mkfs/wipefs (formata ou
  // apaga a tabela de particoes do dispositivo)
  if (/\b(fdisk|sfdisk|cfdisk|parted|gdisk|sgdisk)\b/i.test(cmdline) && /\/dev\/(sd|nvme|mmcblk|hd|vd|mapper)/i.test(cmdline))
    return "particionador de disco (fdisk/parted/gdisk em dispositivo)";

  // rm recursivo em alvo de sistema inteiro — divide por ; | && || e nova
  // linha (&& entrou na v1.11.0: "echo oi && rm -rf /" burlava o split)
  const ehRecursivo = (f) => {
    if (/^--/.test(f)) return /^--recursive($|[=\s])/i.test(f);
    if (/^-/.test(f)) return /r/i.test(f.slice(1));
    return false;
  };
  const segmentos = cmdline.split(/\n|;|&&|\|\||\||&/);
  for (const seg of segmentos) {
    // v1.20.1: principalReal — "busybox rm -rf /" e "do rm -rf $f" (loop)
    // devem ser lidos pelo comando REAL, nao pelo primeiro token.
    const cmd = principalReal(seg);
    // rm: usa o comando real (sudo -n rm, cmd /c rm, etc.)
    if (cmd.toLowerCase() === "rm") {
      const toks = seg.trim().split(/\s+/);
      const flags = toks.filter((t) => /^-{1,2}\S/.test(t));
      const alvos = toks.filter((t) => t && !/^-{1,2}/.test(t)).slice(1);
      if (!flags.some(ehRecursivo)) continue; // só interessa rm recursivo
      for (const alvo of alvos) {
        const limpo = alvo.replace(/["']/g, "");
        if (!limpo || limpo.startsWith("-")) continue;
        if (/\$/.test(limpo))
          return "rm recursivo com variável não resolvida (" + alvo + ") — use caminho literal";
        if (/(^|\/)\.\.?(\/|$)/.test(limpo))
          return "rm recursivo com '.'/'..' no alvo (" + alvo + ")";
        if (ALVO_SISTEMA.test(limpo))
          return "rm recursivo em alvo de sistema (" + alvo + ")";
        // v1.18.0: glob — o shell expande "rm -rf /home/u/*" e apaga a
        // home INTEIRA. O alvo literal "/home/u/*" nao casava com nada.
        if (temGlob(limpo)) {
          const base = limpo.split(/[*?]/)[0].replace(/\/+$/, "");
          if (homeRes) {
            const exp = /^~/.test(base) ? path.join(homeRes, base.slice(1)) : base;
            const resolvido = path.isAbsolute(exp)
              ? path.resolve(exp)
              : path.resolve(cwdRes || homeRes, exp);
            if (resolvido === homeRes || ALVO_SISTEMA.test(resolvido))
              return "rm recursivo com glob em alvo catastrófico (" + alvo + " → " + resolvido + ")";
          }
          if (ALVO_SISTEMA.test(base) || base === "/")
            return "rm recursivo com glob em alvo de sistema (" + alvo + ")";
          // glob na home de QUALQUER usuario: "rm -rf /home/u/*" apaga
          // tudo do usuario u
          if (/^\/home\/[^/]+$/.test(base.replace(/\/+$/, "")))
            return "rm recursivo com glob na home de um usuario (" + alvo + ")";
        }
        // home literal e alvo relativo (v1.12.0): "rm -rf /home/u" e
        // "cd / && rm -rf etc" passavam — resolve contra o cwd e re-testa
        if (homeRes) {
          const exp = /^~/.test(limpo) ? path.join(homeRes, limpo.slice(1)) : limpo;
          const resolvido = path.isAbsolute(exp)
            ? path.resolve(exp)
            : path.resolve(cwdRes || homeRes, exp);
          if (resolvido === homeRes || ALVO_SISTEMA.test(resolvido))
            return "rm recursivo em alvo catastrófico (" + alvo + " → " + resolvido + ")";
        }
      }
    }
    // v1.18.0: mv e tanmove sao tan destrutivos quanto rm (mover "/" para
    // fora do lugar quebra o sistema). Antes nenhum mv era coberto.
    if (cmd.toLowerCase() === "mv" || cmd.toLowerCase() === "ren" || cmd.toLowerCase() === "rename") {
      const alvos = argumentosDoSegmento(seg, cmd);
      for (const alvo of alvos) {
        const limpo = alvo.replace(/["']/g, "");
        if (!limpo || limpo.startsWith("-")) continue;
        if (/\$/.test(limpo))
          return "mv com variável não resolvida (" + alvo + ")";
        if (temGlob(limpo)) continue; // glob com mv é raro e o alvo resolve diferente
        const ehRaiz = limpo === "/" || limpo === "/*" || limpo === "/." || limpo === "/..";
        if (ehRaiz || ALVO_SISTEMA.test(limpo))
          return "mv de alvo de sistema (" + alvo + ")";
        if (homeRes) {
          const exp = /^~/.test(limpo) ? path.join(homeRes, limpo.slice(1)) : limpo;
          const resolvido = path.isAbsolute(exp)
            ? path.resolve(exp)
            : path.resolve(cwdRes || homeRes, exp);
          if (resolvido === homeRes || ALVO_SISTEMA.test(resolvido))
            return "mv de alvo catastrófico (" + alvo + " → " + resolvido + ")";
        }
      }
    }
  }
  // ---- Windows (cmd.exe / PowerShell): catástrofes equivalentes ----
  if (/\bformat\s+[a-z]:/i.test(cmdline)) return "format (formatar volume)";
  if (/\bdiskpart\b/i.test(cmdline)) return "diskpart (gerenciamento de disco)";
  if (/\bvssadmin\b[^|;&]*delete\s+shadows/i.test(cmdline))
    return "vssadmin delete shadows (apagar backups de sombra)";
  if (/\bcipher\b\s+\/w/i.test(cmdline)) return "cipher /w (apagamento seguro do disco)";
  // Alvo do Windows é catastrófico se (após tirar aspas e wildcards finais)
  // é raiz de drive, pasta do sistema ou home. Testa tokens isolados E pares
  // adjacentes — senão "C:\Program Files\app" quebra em "C:\Program"+"Files\app".
  const catWin = (alvo) => {
    let a = alvo.replace(/["']/g, "").trim();
    a = a.replace(/^\\\\\?\\/, ""); // \\?\C:\ → C:\
    if (homeRaw) a = a.replace(/^%USERPROFILE%(?=\\|\/|$)/i, homeRaw); // v1.12.0
    a = a.replace(/\\?\*(?:\.\*)?$/, "").trim().replace(/[\\/]+$/, ""); // C:\*.* → C:\ ; C:\* → C:\
    if (!a) return false;
    // home literal (v1.12.0): "rd /s /q C:\Users\u" passava — compara com a
    // home real, além dos padrões ~/$HOME/%SYSTEMROOT%
    if (homeRaw && a.toLowerCase() === homeRaw.replace(/[\\/]+$/, "").toLowerCase())
      return true;
    if (/^[a-z]:\\?(?:progra|program)~[12]$/i.test(a)) return true; // 8.3: PROGRA~1 (6 letras) — "program~" nunca casava (suíte 3-a)
    return ALVO_SISTEMA_WIN.test(a);
  };
  const acharAlvo = (resto, ehFlag) => {
    const toks = resto.trim().split(/\s+/);
    for (let i = 0; i < toks.length; i++) {
      if (!toks[i] || ehFlag(toks[i])) continue;
      if (catWin(toks[i])) return toks[i];
      if (i + 1 < toks.length && !ehFlag(toks[i + 1]) && catWin(toks[i] + " " + toks[i + 1]))
        return toks[i] + " " + toks[i + 1];
    }
    return null;
  };
  for (const seg of cmdline.split(/\n|;|&&|\|\||\||&/)) {
    const s = seg.trim();
    // v1.18.0: usa o comando REAL do segmento — "cmd /c rd /s /q C:\"
    // nao casava porque o regex exigia rd no COMECO do segmento.
    // v1.20.1: principalReal (alias/loop) em vez do primeiro token.
    const cmdReal = principalReal(s).toLowerCase();
    // /s em QUALQUER posição (v1.12.0): "rd C:\ /s /q" passava — cmd.exe
    // aceita a flag DEPOIS do alvo
    if (cmdReal === "rd" || cmdReal === "rmdir") {
      const resto = tokensDoSegmento(s, cmdReal).join(" ");
      if (/(?:^|\s)\/s\b/i.test(resto)) {
        const alvo = acharAlvo(resto, (t) => t.startsWith("/"));
        if (alvo) return "rd recursivo em alvo de sistema (" + alvo + ")";
      }
    }
    if (cmdReal === "del") {
      const resto = tokensDoSegmento(s, cmdReal).join(" ");
      if (/(?:^|\s)\/s\b/i.test(resto)) {
        const alvo = acharAlvo(resto, (t) => t.startsWith("/"));
        if (alvo) return "del /s em alvo de sistema (" + alvo + ")";
      }
    }
    // aliases PowerShell (v1.12.0): ri/del/erase = Remove-Item; -r = -Recurse
    // v1.18.0: faltavam rm/rd/del/erase/rdir — o PowerShell aceita TODOS
    // como apelidos de Remove-Item, e so o "ri" era mapeado.
    const psNorm = s
      .replace(/\b(ri|rm|rd|del|erase|rdir)\b/gi, "Remove-Item")
      .replace(/\s-r\b(?![a-z-])/gi, " -Recurse")
      .replace(/\s-recurse\b/gi, " -Recurse");
    if (/\bremove-item\b/i.test(psNorm) && /-recurse/i.test(psNorm)) {
      const depois = psNorm.replace(/^[\s\S]*?\bremove-item\b\s*/i, "");
      const alvo = acharAlvo(depois, (t) => t.startsWith("-"));
      if (alvo) return "Remove-Item recursivo em alvo de sistema (" + alvo + ")";
    }
    // pipeline do PowerShell: "Get-ChildItem C:\ | Remove-Item -Recurse -Force"
    // — o alvo (C:\) esta no segmento ANTERIOR do pipe
    if (/remove-item\b/i.test(psNorm) && /-recurse/i.test(psNorm) && /\|/i.test(cmdline)) {
      const antesPipe = cmdline.split(/\|/)[0];
      const alvoPipe = acharAlvo(antesPipe, (t) => t.startsWith("-"));
      if (alvoPipe) return "Remove-Item recursivo via pipeline em alvo de sistema (" + alvoPipe + ")";
    }
    // v1.18.0: o alvo do Windows tambem vem com $env:windir e barra normal
    // (C:/Windows). O catWin acima ja reconhece $env:... e C:/.
    // .NET Delete direto: [System.IO.Directory]::Delete('C:\', $true)
    if (/\[\s*system\.io\.directory\s*\]\s*::\s*delete/i.test(s))
      return "excluir diretorio via .NET";
    if (/\[\s*system\.io\.file\s*\]\s*::\s*delete/i.test(s))
      return "excluir arquivo via .NET";
  }
  return null;
}

// bash resolvido dinamicamente (v1.10.1): Linux desktop tem /bin/bash, mas
// o Termux (Android) NÃO tem /bin — o bash dele vive em $PREFIX/bin/bash.
// O primeiro candidato existente vence; "bash" solto cai na busca de PATH.
const BASH = [
  "/bin/bash",
  "/usr/bin/bash",
  "/usr/local/bin/bash",
  process.env.PREFIX ? process.env.PREFIX + "/bin/bash" : null,
  "/data/data/com.termux/files/usr/bin/bash",
].find((p) => p && fs.existsSync(p)) || "bash";

// v1.20.0: o comando em execucao, para a acao command_stop poder PARAR
// o que travou (build infinito, servidor que nao volta, script esperando
// input). Guarda o child e o comando, para o agente responder o que parou.
let comandoEmExecucao = null; // { child, cmdline, cwd, inicio, pid }

// v1.20.0: o poll NAO pode esperar o comando terminar. Antes, um
// run_command de 30 min travava o poll INTEIRO e o command_stop que a IA
// mandava depois nunca era entregue (so chegava quando o comando ja
// tinha acabado — a feature nao parava nada). Agora o poll continua em
// paralelo e a fila abaixo garante a ORDEM dos comandos comuns.
let filaComandos = []; // comandos normais aguardando execucao (em ordem)
let idsRecebidos = new Set(); // ids que o agente tem em maos (na fila ou rodando)
let idsSemEntrega = new Set(); // ids cujo resultado NAO chegou ao relay (segura o cursor)
let comandosEmVoo = 0; // processCommand inteiros em andamento
let acoesEmVoo = 0; // acoes EXECUTANDO agora (run_command, screenshot, ...)
let filaRodando = false; // o worker da fila ja esta rodando
let cancelarConfirmacao = null; // cancelador do s/N pendente (v1.20.0)

// v1.20.0: o muro do PowerShell. No Windows, um .ps1 assinado/nao liberado
// morre com "running scripts is disabled on this system" (a ExecutionPolicy
// padrao e Restricted). A IA via aquilo e achava que faltava instalar o
// Node — a dica abaixo diz o que fazer de verdade.
function ehErroExecutionPolicy(texto) {
  const t = String(texto || "");
  if (!t) return false;
  // assinatura mais explicita do Windows
  if (/running scripts is disabled on this system/i.test(t)) return true;
  if (/PSSecurityException/i.test(t)) return true;
  if (/UnauthorizedAccess[\s\S]{0,200}execution policy/i.test(t)) return true;
  // "ExecutionPolicy" + um sintoma de bloqueio no mesmo texto
  if (/execution\s*policy/i.test(t) && /(not digitally signed|cannot be loaded|desabilit|bloquead|is disabled|nao pode ser carregado)/i.test(t))
    return true;
  return false;
}

function dicaExecutionPolicy() {
  return (
    "O PowerShell bloqueou o script pela ExecutionPolicy (nao falta Node nem PATH). " +
    "Rode com: powershell -ExecutionPolicy Bypass -File <arquivo.ps1> " +
    "ou libere o arquivo com: Unblock-File <arquivo.ps1>. " +
    "Para ver a politica: Get-ExecutionPolicy -List"
  );
}

// v1.20.2: o rm/rmdir do shell passa pela lixeira do agente.
// No POSIX, o shell recebe uma funcao que substitui rm/rmdir pela lixeira
// (o comando do usuario continua o mesmo — o que muda e o destino). No
// Windows (cmd.exe nao tem funcao), os segmentos simples de del/rmdir/rd
// sao reescritos para o mesmo ajudante.
function comandoUsaExclusao(cmdline) {
  return String(cmdline || "")
    .split(/\n|;|&&|\|\||\||&/)
    .some((seg) => {
      const s = seg.trim();
      if (!s) return false;
      const p = principalReal(s).toLowerCase();
      return p === "rm" || p === "rmdir" || p === "del" || p === "erase" || p === "rd";
    });
}
function comandoComLixeira(cmdline, cwd) {
  if (!comandoUsaExclusao(cmdline)) return cmdline;
  const ajuda = caminhoAjudaLixeira();
  if (!ajuda) return cmdline; // sem ajudante: o comando roda como estava
  const q = JSON.stringify(ajuda);
  if (process.platform !== "win32") {
    // POSIX: funcao de shell que manda o rm para a lixeira
    return (
      "rm(){ node " + q + " rm \"$@\"; }; " +
      "rmdir(){ node " + q + " rmdir \"$@\"; }; " +
      cmdline
    );
  }
  // Windows: reescreve o comando de exclusao simples (sem /s) para o ajudante
  return cmdline
    .split(/(\n|;|&&|\|\||\||&)/)
    .map((parte) => {
      if (/^(\n|;|&&|\|\||\||&)$/.test(parte)) return parte;
      const m = parte.match(/^(\s*)(del|erase|rm|rmdir|rd)\s+(.*)$/i);
      if (!m) return parte;
      const modo = /^(rmdir|rd)$/i.test(m[2]) ? "rmdir" : /^(del|erase)$/i.test(m[2]) ? "del" : "rm";
      return m[1] + "node " + q + " " + modo + " " + m[3];
    })
    .join("");
}

function executarComando(cmdline, cwd, timeoutMin) {
  const t0 = Date.now();
  const win = process.platform === "win32";
  // v1.20.2: rm/rmdir do shell vai para a lixeira (com undo)
  const cmdFinal = comandoComLixeira(cmdline, cwd);
  return new Promise((resolve) => {
    let timerGrupo = null; // limpo no fim natural; no timeout é que ele DEVE disparar
    let child = null; // declarado ANTES de 'fim' (o callback le 'child')
    const fim = (err, stdout, stderr) => {
      // v1.20.0: o comando acabou — limpa o registro (command_stop nao tem
      // mais o que parar). Antes de limpar, guarda se a PARADA foi pedida
      // pela IA (senão o resultado diria "exit 1" sem explicar o porquê).
      const reg =
        comandoEmExecucao && (!comandoEmExecucao.child || comandoEmExecucao.child === child)
          ? comandoEmExecucao
          : null;
      const paradoPorStop = !!(reg && reg.paradoPorStop);
      if (reg) comandoEmExecucao = null;
      const morto = !!(err && err.killed);
      if (!morto && timerGrupo) {
        clearTimeout(timerGrupo);
        timerGrupo = null;
      }
      resolve({
        code: err && typeof err.code === "number" ? err.code : err ? 1 : 0,
        stdout: String(stdout || ""),
        stderr: String(stderr || ""),
        // só é timeout se o relógio confirma (v1.12.0: err.killed também
        // acontece no estouro do maxBuffer, que não é timeout)
        mortoPorTimeout: morto && Date.now() - t0 >= timeoutMin * 60000 - 1500,
        paradoPorStop: paradoPorStop,
        ms: Date.now() - t0,
      });
    };
    const opts = {
      cwd,
      timeout: timeoutMin * 60000,
      maxBuffer: 8 * 1024 * 1024,
      encoding: "utf8",
      windowsHide: true,
      detached: !win, // líder de grupo no POSIX: dá pra matar os NETOS também
      // v1.20.2: o ajudante da lixeira precisa saber a home, o log e o cwd
      env: Object.assign({}, process.env, {
        PONTE_HOME: cfg.home,
        PONTE_LOG_FILE: LOG_FILE,
        PONTE_CWD: cwd,
      }),
    };
    // mata o GRUPO inteiro no timeout (v1.11.0 — o kill padrão do exec só
    // acerta o shell; "servidor &" e netos ficavam órfãos rodando)
    const matarGrupo = () => {
      try {
        if (win && child && child.pid) {
          execFile("taskkill", ["/T", "/F", "/PID", String(child.pid)], () => {});
        } else if (child && child.pid) {
          process.kill(-child.pid, "SIGKILL");
        }
      } catch (_) {}
    };
    if (win) {
      // Windows: exec usa o ComSpec (cmd.exe), exatamente como o Node faz
      // nativamente. stdin nunca herda do processo do agente — comandos
      // interativos (sudo -S, prompts) não funcionam pelo run_command; essa é
      // uma proteção de segurança, não um bug.
      child = exec(cmdFinal, { ...opts, stdio: ["ignore", "pipe", "pipe"] }, fim);
    } else {
      // Linux/macOS/Termux: bash explícito (resolvido pelo BASH). stdin NUNCA
      // herda do processo do agente — evita que o agente fique travado
      // esperando input de um comando que nunca chega (v1.20.3).
      child = execFile(BASH, ["-c", cmdFinal], { ...opts, stdio: ["ignore", "pipe", "pipe"] }, fim);
    }
    // v1.20.0: registra o comando vivo para a acao command_stop
    comandoEmExecucao = {
      child: child,
      cmdline: cmdline,
      cwd: cwd,
      inicio: Date.now(),
      pid: child && child.pid ? child.pid : null,
    };
    if (child && typeof child.on === "function") {
      child.on("spawn", () => {
        timerGrupo = setTimeout(matarGrupo, timeoutMin * 60000 + 500);
        if (timerGrupo.unref) timerGrupo.unref();
      });
    }
  });
}

const corta150k = (s) => (s.length > 150000 ? s.slice(0, 150000) + "\n…[saída cortada]" : s);

// Caixa "output" no terminal do usuário quando o run_command termina (v1.9.0).
// O JSON com stdout/stderr segue indo para a IA como sempre — isto aqui é só
// o feedback visível para quem está olhando o terminal.
function mostraOutput(out) {
  if (!out) return;
  try {
    // trunca ANTES da caixa (v1.12.0): a quebra de linha era O(n²) e um
    // stdout de linha única grande congelava o agente por minutos
    const vis = { stdout: corta150k(String(out.stdout || "")), stderr: corta150k(String(out.stderr || "")) };
    escreve("\n");
    escreve(caixaOutput("output", vis.stdout, vis.stderr, out.code) + "\n\n");
    if (out.mortoPorTimeout)
      log("O comando foi morto por timeout — a caixa acima pode estar incompleta.");
  } catch (_) {
    /* visual nunca derruba o agente */
  }
}

// Pergunta s/N no terminal local, com tempo limite (para AUTO-REJEITAR).
// Sem TTY (agente rodando em background), a resposta nunca chega e o
// comando é rejeitado — supervisão não pode ser burlada.
function askYesNo(timeoutS) {
  return new Promise((resolve) => {
    let done = false;
    // v1.20.0: o command_stop precisa cancelar a confirmação que está na
    // TELA (comando que travou na hora de pedir o s/N). Sem isso, o stop
    // só voltaria 60 s depois, quando a caixa expirasse sozinha.
    const meuCancelador = () => {
      if (done) return;
      done = true;
      console.log("\n(confirmação cancelada pelo command_stop — comando REJEITADO)");
      cleanup();
      resolve("n");
    };
    const onData = (buf) => {
      const t = buf.toString().trim().toLowerCase();
      cleanup();
      if (!done) {
        done = true;
        resolve(t);
      }
    };
    const timer = setTimeout(() => {
      cleanup();
      if (!done) {
        done = true;
        console.log("\n(sem resposta em " + timeoutS + "s — tratado como NÃO)");
        resolve("n");
      }
    }, timeoutS * 1000);
    function cleanup() {
      clearTimeout(timer);
      process.stdin.removeListener("data", onData);
      try {
        process.stdin.pause();
      } catch (_) {}
      // só limpa se ainda for o MEU cancelador (pode haver outro s/N depois)
      if (cancelarConfirmacao === meuCancelador) cancelarConfirmacao = null;
    }
    cancelarConfirmacao = meuCancelador;
    process.stdin.resume();
    process.stdin.on("data", onData);
  });
}

// Hash rápido (md5) para detecção de duplicados.
// Até 100 MB: hash completo em blocos. Acima disso: começo + fim (8 MB cada).
function hashFile(f, size) {
  const crypto = require("crypto");
  const h = crypto.createHash("md5");
  const fd = fs.openSync(f, "r");
  try {
    const CHUNK = 4 * 1024 * 1024;
    if (size <= 100 * 1024 * 1024) {
      const buf = Buffer.alloc(CHUNK);
      let off = 0;
      while (off < size) {
        const n = fs.readSync(fd, buf, 0, Math.min(CHUNK, size - off), off);
        if (n <= 0) break;
        h.update(buf.subarray(0, n));
        off += n;
      }
    } else {
      const head = Buffer.alloc(8 * 1024 * 1024);
      const n1 = fs.readSync(fd, head, 0, head.length, 0);
      h.update(head.subarray(0, n1));
      const tail = Buffer.alloc(8 * 1024 * 1024);
      const n2 = fs.readSync(fd, tail, 0, tail.length, Math.max(0, size - tail.length));
      h.update(tail.subarray(0, n2));
    }
  } finally {
    fs.closeSync(fd);
  }
  return h.digest("hex");
}

function moveItem(fromRp, toRp) {
  const dest = fs.existsSync(toRp) ? uniquePath(toRp) : toRp;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    fs.renameSync(fromRp, dest);
  } catch (e) {
    if (e.code === "EXDEV") {
      fs.copyFileSync(fromRp, dest);
      fs.unlinkSync(fromRp);
    } else throw e;
  }
  return dest;
}

// ---------------------------------------------------------------- lixeira XDG
function trashDirs() {
  const base = path.join(path.resolve(cfg.home), ".local", "share", "Trash");
  return { files: path.join(base, "files"), info: path.join(base, "info") };
}

function trashMove(rp) {
  const t = trashDirs();
  fs.mkdirSync(t.files, { recursive: true });
  fs.mkdirSync(t.info, { recursive: true });
  const target = uniquePath(path.join(t.files, path.basename(rp)));
  const infoFile = path.join(t.info, path.basename(target) + ".trashinfo");
  // .trashinfo ANTES do move (v1.11.0): crash no meio nunca deixa item
  // irrecuperável na lixeira; se o move falhar, o info sai junto
  fs.writeFileSync(
    infoFile,
    "[Trash Info]\nPath=" + encodeURI(rp) + "\nDeletionDate=" +
      new Date().toISOString().replace(/\..+/, "") + "\n",
    "utf8"
  );
  try {
    fs.renameSync(rp, target);
  } catch (e) {
    try { fs.unlinkSync(infoFile); } catch (_) {}
    if (e.code === "EXDEV" && fs.statSync(rp).isFile()) {
      // outro volume: copia+apaga (v1.11.0 — rename não atravessa mount)
      try {
        fs.copyFileSync(rp, target);
        fs.unlinkSync(rp);
        fs.writeFileSync(infoFile, "[Trash Info]\nPath=" + encodeURI(rp) + "\nDeletionDate=" +
          new Date().toISOString().replace(/\..+/, "") + "\n", "utf8");
      } catch (e2) {
        try { fs.unlinkSync(target); } catch (_) {}
        throw e2;
      }
    } else {
      throw e;
    }
  }
  return { trashName: path.basename(target), trashPath: target };
}

function restoreFromTrash(trashName) {
  const t = trashDirs();
  const infoFile = path.join(t.info, trashName + ".trashinfo");
  const trashPath = path.join(t.files, trashName);
  if (!fs.existsSync(infoFile) || !fs.existsSync(trashPath))
    throw new Error("Item não encontrado na lixeira: " + trashName);
  const raw = fs.readFileSync(infoFile, "utf8");
  const m = raw.match(/^Path=(.+)$/m);
  if (!m) throw new Error("Registro da lixeira corrompido: " + trashName);
  const orig = decodeURI(m[1]);
  assertAllowed(orig); // o destino precisa continuar dentro do escopo
  fs.mkdirSync(path.dirname(orig), { recursive: true });
  const dest = uniquePath(orig);
  fs.renameSync(trashPath, dest);
  try {
    fs.unlinkSync(infoFile);
  } catch (_) {}
  return dest;
}

// ---------------------------------------------------------------- grupos
// ---- v1.20.2: o rm do shell vai para a lixeira --------------------------
// Antes, "rm ~/nota.txt" no run_command APAGAVA DE VEZ: sem lixeira, sem
// undo, sem rastro. A promessa do projeto e "a IA nao apaga nada em
// definitivo". Este ajudante (Node puro, sem dependencia) e o que o shell
// chama: em vez de apagar, move para a lixeira XDG e registra no log de
// auditoria — o undo_last passa a desfazer tambem o que o shell apagou.
//
// Fica na pasta de DADOS do agente (protegida contra leitura remota).
const TRASH_RM_SCRIPT = [
  '#!/usr/bin/env node',
  '// Ajudante da lixeira (v1.20.2) — chamado pelo shell no lugar do rm.',
  '"use strict";',
  'const fs = require("fs");',
  'const path = require("path");',
  'const argv = process.argv.slice(2);',
  'const modo = argv[0] === "rmdir" ? "rmdir" : argv[0] === "del" ? "del" : "rm";',
  'const args = argv.slice(1);',
  'const home = path.resolve(process.env.PONTE_HOME || process.env.HOME || process.cwd());',
  'const trashBase = path.join(home, ".local", "share", "Trash");',
  'const logFile = process.env.PONTE_LOG_FILE || "";',
  'const cwd = process.env.PONTE_CWD || process.cwd();',
  'let recursivo = false, forcar = false, verbose = false;',
  'const alvos = [];',
  'for (const a of args) {',
  '  if (a === "--") continue;',
  '  if (a.startsWith("--")) {',
  '    if (/^--recursive|^--dir/.test(a)) recursivo = true;',
  '    else if (/^--force/.test(a)) forcar = true;',
  '    else if (/^--verbose/.test(a)) verbose = true;',
  '    continue;',
  '  }',
  '  if (a.startsWith("-") && a !== "-") {',
  '    if (/^-[^-]*r/i.test(a)) recursivo = true;',
  '    else if (/^-[^-]*f/i.test(a)) forcar = true;',
  '    else if (/^-[^-]*v/i.test(a)) verbose = true;',
  '    continue;',
  '  }',
  '  alvos.push(a);',
  '}',
  'function uniq(dest) {',
  '  if (!fs.existsSync(dest)) return dest;',
  '  const dir = path.dirname(dest), ext = path.extname(dest), base = path.basename(dest, ext);',
  '  for (let i = 2; i < 10000; i++) {',
  '    const c = path.join(dir, base + "." + i + ext);',
  '    if (!fs.existsSync(c)) return c;',
  '  }',
  '  throw new Error("sem nome livre na lixeira");',
  '}',
  'function lixeira(origem) {',
  '  const files = path.join(trashBase, "files");',
  '  const info = path.join(trashBase, "info");',
  '  fs.mkdirSync(files, { recursive: true });',
  '  fs.mkdirSync(info, { recursive: true });',
  '  const target = uniq(path.join(files, path.basename(origem)));',
  '  const infoFile = path.join(info, path.basename(target) + ".trashinfo");',
  '  fs.writeFileSync(',
  '    infoFile,',
  '    "[Trash Info]\\nPath=" + encodeURI(origem) + "\\nDeletionDate=" +',
  '      new Date().toISOString().replace(/\\..+/, "") + "\\n",',
  '    "utf8"',
  '  );',
  '  try {',
  '    fs.renameSync(origem, target);',
  '  } catch (e) {',
  '    if (e && e.code === "EXDEV") {',
  '      fs.cpSync(origem, target, { recursive: true });',
  '      fs.rmSync(origem, { recursive: true, force: true });',
  '    } else {',
  '      try { fs.unlinkSync(infoFile); } catch (_) {}',
  '      throw e;',
  '    }',
  '  }',
  '  return path.basename(target);',
  '}',
  'let erros = 0;',
  'for (const alvo of alvos) {',
  '  const p = path.resolve(cwd, alvo.replace(/^~(?=\\/|$)/, home));',
  '  if (p === home) { console.error(modo + ": nao apago a home inteira"); erros++; continue; }',
  '  if (!fs.existsSync(p)) {',
  '    if (!forcar) { console.error(modo + ": " + alvo + ": nao existe"); erros++; }',
  '    continue;',
  '  }',
  '  const st = fs.statSync(p);',
  '  if (modo === "rmdir" && !st.isDirectory()) {',
  '    console.error("rmdir: " + alvo + ": nao e um diretorio"); erros++; continue;',
  '  }',
  '  if (modo === "del" && st.isDirectory()) {',
  '    console.error("del: " + alvo + ": e um diretorio"); erros++; continue;',
  '  }',
  '  if (modo === "rm" && st.isDirectory() && !recursivo) {',
  '    console.error("rm: " + alvo + ": e um diretorio (use -r)"); erros++; continue;',
  '  }',
  '  try {',
  '    const nome = lixeira(p);',
  '    if (logFile) {',
  '      try {',
  '        fs.appendFileSync(',
  '          logFile,',
  '          JSON.stringify({ ts: new Date().toISOString(), action: "delete_shell", resumo: p + " -> lixeira", undo: { kind: "trash", trashName: nome } }) + "\\n",',
  '          { mode: 0o600 }',
  '        );',
  '      } catch (_) {}',
  '    }',
  '    console.log((verbose ? "removido " : "movido para a lixeira: ") + p + " (" + nome + ")");',
  '  } catch (e) {',
  '    console.error(modo + ": " + alvo + ": " + (e && e.message ? e.message : e));',
  '    erros++;',
  '  }',
  '}',
  'process.exit(erros ? 1 : 0);',
  "",
].join("\n");

// escreve (uma vez) o ajudante da lixeira na pasta de dados do agente
let caminhoAjudaLixeiraCache = null;
function caminhoAjudaLixeira() {
  if (caminhoAjudaLixeiraCache) return caminhoAjudaLixeiraCache;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    const destino = path.join(DATA_DIR, "trash-rm.js");
    fs.writeFileSync(destino, TRASH_RM_SCRIPT, { encoding: "utf8", mode: 0o700 });
    caminhoAjudaLixeiraCache = destino;
    return destino;
  } catch (_) {
    return null;
  }
}

// ---------------------------------------------------------------- grupos
const GROUPS = [
  ["Imagens", ["jpg", "jpeg", "png", "gif", "webp", "svg", "heic", "heif", "avif", "bmp", "tiff", "ico"]],
  ["Documentos", ["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "txt", "md", "csv", "epub", "mobi", "rtf", "tex"]],
  ["Vídeos", ["mp4", "mkv", "avi", "mov", "webm", "flv", "wmv", "m4v", "ts"]],
  ["Áudios", ["mp3", "wav", "flac", "ogg", "m4a", "aac", "opus", "wma"]],
  ["Compactados", ["zip", "rar", "7z", "tar", "gz", "bz2", "xz", "zst", "tgz"]],
  ["Instaladores", ["deb", "rpm", "appimage", "exe", "msi", "iso"]],
  ["Código", ["js", "mjs", "cjs", "ts", "tsx", "jsx", "py", "sh", "c", "cpp", "h", "hpp", "java", "rs", "go", "rb", "php", "html", "css", "scss", "json", "yml", "yaml", "toml", "sql", "lua"]],
  ["Fontes", ["ttf", "otf", "woff", "woff2"]],
];
const EXT_TO_GROUP = {};
for (const [label, exts] of GROUPS) for (const e of exts) EXT_TO_GROUP[e] = label;

// ---- v1.20.1: leitura dos arquivos internos do agente -------------------
// O token da ponte mora na config; o log tem o historico de tudo que a IA
// fez. As acoes de arquivo ja recusam (caminhoProtegido) — mas o run_command
// roda no shell e burlava: o bloqueio v1.18.0 so casava com o NOME LITERAL do
// arquivo, entao "cat ~/ponte-agent/*", "grep -r token ~/ponte-agent" e
// "find ~/ponte-agent -exec cat {} ;" passavam.
const LEITORES_INTERNOS =
  /\b(?:cat|head|tail|less|more|sed|grep|egrep|rgrep|rg|awk|strings|nl|cut|tac|xxd|od|base64|cp|install|rsync|scp|tar|zip|7z|unzip|dd|find|du|stat|file|readlink|ln)\b/i;
function comandoTocaDadosDoAgente(cmdline) {
  const s = String(cmdline || "");
  if (!s || !LEITORES_INTERNOS.test(s)) return false;
  // (1) nome literal dos arquivos internos do agente
  if (/\b(?:ponte\.config\.json|ponte-log\.jsonl(?:\.old)?|skill-manifest\.json|relatorio-ponte\.txt)\b/i.test(s))
    return true;
  // (2) a pasta de dados do agente, pelo nome ("ponte-agent") ou pelo caminho
  const nomes = new Set(["ponte-agent"]);
  try {
    const base = path.basename(DATA_DIR_RESOLVIDO);
    if (base) nomes.add(base);
  } catch (_) {}
  for (const nome of nomes) {
    const re = new RegExp("\\b" + String(nome).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i");
    if (re.test(s)) return true;
  }
  // (3) caminho absoluto da pasta de dados (PONTE_HOME customizado)
  if (DATA_DIR_RESOLVIDO && s.includes(DATA_DIR_RESOLVIDO)) return true;
  if (DATA_DIR_REAL && s.includes(DATA_DIR_REAL)) return true;
  return false;
}

// ------------------------------------------- modo deus + skill (v1.5.0)
function versaoDe(texto) {
  // aceita o conteúdo da SKILL.md (marcador "skill-version: X.Y.Z") OU uma
  // versão pelada "3.1.1"/"v3.1.1" (é o que versaoSkillLocal devolve — antes
  // a comparação sempre falhava e o agente relogava "skill atualizada" a cada
  // ciclo de 60 s sem haver mudança nenhuma)
  const s = String(texto || "");
  const m =
    s.match(/skill-version:\s*(\d+)\.(\d+)\.(\d+)/) ||
    s.match(/^\s*v?(\d+)\.(\d+)\.(\d+)\s*$/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function versaoSkillLocal() {
  try {
    const v = versaoDe(fs.readFileSync(SKILL_FILE, "utf8"));
    return v ? v.join(".") : null;
  } catch (_) {
    return null;
  }
}

function versaoMaisNova(a, b) {
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  }
  return false;
}

function httpsGetTexto(url, redirecoes, ifNoneMatch) {
  // ifNoneMatch (v1.9.1): ETag da resposta anterior → servidor responde 304
  // sem corpo quando o conteúdo não mudou (economia de banda e de disco)
  redirecoes = redirecoes || 0;
  return new Promise((resolve, reject) => {
    let u;
    try {
      u = new URL(url);
    } catch (e) {
      return reject(new Error("URL inválida"));
    }
    const headers = { "user-agent": "ponte-agent/" + VERSION };
    if (ifNoneMatch) headers["if-none-match"] = ifNoneMatch;
    const lib = u.protocol === "https:" ? https : http;
    const req = lib.request(
      {
        hostname: u.hostname,
        port: u.port || (u.protocol === "https:" ? 443 : 80),
        path: u.pathname + u.search,
        method: "GET",
        timeout: 15000,
        headers,
      },
      (res) => {
        if (
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.statusCode !== 304 &&
          res.headers.location &&
          redirecoes < 3
        )
          return resolve(
            httpsGetTexto(new URL(res.headers.location, url).toString(), redirecoes + 1, ifNoneMatch)
          );
        const chunks = [];
        let size = 0;
        res.on("data", (c) => {
          size += c.length;
          if (size > 2 * 1024 * 1024) {
            req.destroy();
            reject(new Error("Resposta grande demais"));
          } else chunks.push(c);
        });
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            texto: Buffer.concat(chunks).toString("utf8"),
            etag: res.headers.etag || null,
          })
        );
      }
    );
    req.on("timeout", () => req.destroy(new Error("Tempo esgotado")));
    req.on("error", reject);
    req.end();
  });
}

// ---- estado do auto-update (v1.9.1): ETag da última resposta, intervalo
// ---- atual (com backoff) e flag de aviso único de falha
let skillEtag = null;
let skillIntervalo = SKILL_CHECK_MS;
let skillFalhasSeguidas = 0;
let skillFalhaAvisada = false;

function escreveArquivoAtomico(arquivo, conteudo) {
  // grava em .tmp-<pid> e renomeia: uma queda no meio da escrita nunca deixa
  // um arquivo truncado (o rename substitui o destino no Linux e no Windows;
  // se o rename for barrado — antivírus/backup segurando o arquivo — cai para
  // a escrita direta, que sempre funcionou)
  const tmp = arquivo + ".tmp-" + process.pid;
  fs.writeFileSync(tmp, conteudo);
  try {
    fs.renameSync(tmp, arquivo);
  } catch (_) {
    fs.writeFileSync(arquivo, conteudo);
    try {
      fs.unlinkSync(tmp);
    } catch (_) {
      /* tmp sobrando não derruba o agente */
    }
  }
}

// ------------------------------------------------- pacote da skill (v1.17.0)
// A skill nao e mais UM arquivo: e um PACOTE (spec principal, variante
// "dentro da maquina", manual do usuario e recursos novos). O manifesto no
// repo (skill-manifest.json) e a fonte da verdade do que deve estar na
// maquina.
//
// Fluxo da atualizacao:
//   1. GET do manifesto (com ETag: 304 = nada mudou, zero bytes)
//   2. se a versao do manifesto > versao local: baixa TODOS os arquivos
//      listados para uma pasta temporaria
//   3. so substitui o que foi baixado com sucesso (tudo ou nada)
//   4. remove os arquivos que o manifesto novo nao lista mais (descontinuados)
//   5. grava o manifesto local (diz o que esta instalado)
function manifestoLocal() {
  try {
    const m = JSON.parse(fs.readFileSync(SKILL_MANIFEST_LOCAL, "utf8"));
    if (m && Array.isArray(m.arquivos)) return m;
  } catch (_) {}
  return null;
}

// v1.20.2: verifica integridade do manifesto (hashes + assinatura opcional)
function verificarManifesto(manifesto) {
  // hashes
  for (const item of manifesto.arquivos || []) {
    if (item.sha256) {
      const hash = crypto.createHash("sha256").update(item.conteudo || "").digest("hex");
      if (hash !== item.sha256) {
        return { erro: "hash invalido para " + item.origem + " (esperado " + item.sha256 + ", calculado " + hash + ")" };
      }
    }
  }
  // assinatura (opcional)
  if (manifesto.assinatura && CHAVE_PUBLICA_MANIFESTO) {
    const { algoritmo, chave_publica, assinatura_base64 } = manifesto.assinatura;
    if (algoritmo !== "Ed25519") return { erro: "algoritmo de assinatura nao suportado: " + algoritmo };
    if (chave_publica !== CHAVE_PUBLICA_MANIFESTO) return { erro: "chave publica do manifesto nao confere" };
    const copia = Object.assign({}, manifesto);
    delete copia.assinatura;
    const dados = JSON.stringify(copia, null, 2);
    const verificador = crypto.createVerify("sha256");
    verificador.update(dados);
    verificador.end();
    const pub = crypto.createPublicKey({ key: Buffer.from(chave_publica, "base64"), format: "der", type: "spki" });
    if (!verificador.verify(pub, Buffer.from(assinatura_base64, "base64"))) {
      return { erro: "assinatura do manifesto invalida" };
    }
  }
  return { erro: null };
}

// chave publica do manifesto (Ed25519, base64). Vem do scripts/gerar-manifesto.js
// quando roda com --sign. Se null, o agente valida so os hashes.
// (a constante ja foi declarada acima, linha 173)

// versao do pacote da skill (vem do manifesto; fallback: marcador do SKILL.md)
function versaoPacoteSkill() {
  const m = manifestoLocal();
  if (m && m.versao) return String(m.versao);
  return versaoSkillLocal();
}

async function atualizarSkill(origem) {
  const r = {
    atualizou: false,
    notModified: false,
    de: versaoPacoteSkill(),
    para: null,
    origem: origem || "auto",
    erro: null,
    arquivos: [],
    removidos: [],
  };
  try {
    // ---- 1) manifesto ----
    // ETag: só faz sentido mandar If-None-Match se já baixamos uma resposta
    // com ETag E o manifesto local existe — um 304 contra arquivo apagado
    // mentiria sobre o estado real
    const pode304 = !!(skillEtag && fs.existsSync(SKILL_MANIFEST_LOCAL));
    const { status, texto, etag } = await httpsGetTexto(
      SKILL_MANIFEST_URL,
      0,
      pode304 ? skillEtag : null
    );
    if (status === 304 && pode304) {
      // nada mudou no repo: sem corpo, sem escrita, sem log
      r.notModified = true;
      r.para = r.de;
      return r;
    }
    if (status !== 200) {
      r.erro = "HTTP " + status;
      return r;
    }
    if (etag) skillEtag = etag;

    let manifesto;
    try {
      manifesto = JSON.parse(texto);
    } catch (_) {
      r.erro = "manifesto da skill invalido (JSON)";
      return r;
    }
    if (!manifesto || !Array.isArray(manifesto.arquivos) || !manifesto.versao) {
      r.erro = "manifesto da skill sem versao ou sem lista de arquivos";
      return r;
    }
    // v1.20.2: verifica integridade (hashes SHA-256) E assinatura Ed25519 opcional
    const { erro: errIntegridade } = verificarManifesto(manifesto);
    if (errIntegridade) {
      r.erro = "manifesto da skill falhou na validacao: " + errIntegridade;
      return r;
    }
    const remota = String(manifesto.versao).split(".").map(Number);
    const local = String(r.de || "").split(".").map(Number);
    r.para = String(manifesto.versao);

    const precisa = !local.length || isNaN(local[0]) || versaoMaisNova(remota, local);
    if (!precisa) {
      // ja esta na versao nova: nada a fazer (arquivos novos so entram com
      // uma versao nova — o manifesto E a fonte da verdade)
      return r;
    }

    // ---- 2) baixa tudo para uma pasta temporaria (tudo ou nada) ----
    const stage = path.join(DATA_DIR, ".skill-stage-" + process.pid);
    const baixados = [];
    try {
      fs.mkdirSync(stage, { recursive: true });
      for (const item of manifesto.arquivos) {
        const origem = String(item && item.origem ? item.origem : "");
        const destino = String(item && item.destino ? item.destino : "");
        const hashEsperado = String(item && item.sha256 ? item.sha256 : "");
        if (!origem || !destino) continue;
        // seguranca: o destino nao pode escapar da pasta de dados
        const destinoAbs = path.resolve(DATA_DIR, destino);
        if (!destinoAbs.startsWith(path.resolve(DATA_DIR) + path.sep)) {
          throw new Error("destino invalido no manifesto: " + destino);
        }
        const url = SKILL_REPO_BASE + origem;
        const resp = await httpsGetTexto(url, 0, null);
        if (resp.status !== 200) {
          throw new Error("HTTP " + resp.status + " ao baixar " + origem);
        }
        // valida o hash do arquivo baixado ANTES de gravar
        if (hashEsperado) {
          const hashBaixado = crypto.createHash("sha256").update(resp.texto).digest("hex");
          if (hashBaixado !== hashEsperado) {
            throw new Error("hash invalido para " + origem + " (esperado " + hashEsperado + ", baixado " + hashBaixado + ")");
          }
        }
        const tmp = path.join(stage, destino);
        fs.mkdirSync(path.dirname(tmp), { recursive: true });
        fs.writeFileSync(tmp, resp.texto, "utf8");
        baixados.push({ origem: origem, destino: destino, conteudo: resp.texto });
      }
    } catch (e) {
      try {
        fs.rmSync(stage, { recursive: true, force: true });
      } catch (_) {}
      r.erro = e.message;
      return r;
    }

    // ---- 3) aplica (tudo ou nada) ----
    const antes = r.de;
    for (const b of baixados) {
      const destinoAbs = path.resolve(DATA_DIR, b.destino);
      fs.mkdirSync(path.dirname(destinoAbs), { recursive: true });
      escreveArquivoAtomico(destinoAbs, b.conteudo);
      r.arquivos.push(b.destino);
    }

    // ---- 4) remove o que o manifesto novo nao lista mais ----
    const antigo = manifestoLocal();
    if (antigo && Array.isArray(antigo.arquivos)) {
      const novos = new Set(manifesto.arquivos.map((i) => String(i.destino)));
      for (const item of antigo.arquivos) {
        const d = String(item && item.destino ? item.destino : "");
        if (!d || novos.has(d)) continue;
        try {
          const abs = path.resolve(DATA_DIR, d);
          if (abs.startsWith(path.resolve(DATA_DIR) + path.sep) && fs.existsSync(abs)) {
            fs.unlinkSync(abs);
            r.removidos.push(d);
          }
        } catch (_) {}
      }
    }

    // ---- 5) grava o manifesto local ----
    try {
      fs.rmSync(stage, { recursive: true, force: true });
    } catch (_) {}
    escreveArquivoAtomico(
      SKILL_MANIFEST_LOCAL,
      JSON.stringify(
        {
          versao: String(manifesto.versao),
          atualizadoEm: stamp(),
          arquivos: manifesto.arquivos,
        },
        null,
        2
      )
    );

    r.de = antes || "nenhuma";
    r.atualizou = true;
    audit({
      action: "skill_update",
      resumo:
        (antes ? "skill atualizada v" + antes + " → v" + r.para : "skill baixada v" + r.para) +
        " (" +
        r.arquivos.length +
        " arquivo(s)" +
        (r.removidos.length ? ", " + r.removidos.length + " removido(s)" : "") +
        ")",
    });
    // ---- AVISO SIMPLES PARA O USUÁRIO (no terminal dele) ----
    // A skill mudou: o usuário precisa saber, sem entender de manifesto.
    const novos = r.arquivos.filter((a) => a !== "SKILL.md");
    console.log("");
    console.log("  ┌──────────────────────────────────────────────┐");
    console.log("  │  Skill atualizada: v" + String(antes || "nova") + " -> v" + r.para + "        │");
    console.log("  └──────────────────────────────────────────────┘");
    console.log(
      "    " +
        r.arquivos.length +
        " arquivo(s) atualizado(s)" +
        (novos.length ? " (incluindo " + novos.length + " novo(s))" : "") +
        (r.removidos.length ? ", " + r.removidos.length + " removido(s)" : "")
    );
    console.log("    A IA ja usa a versao nova. Nada a fazer.");
    console.log("");
  } catch (e) {
    r.erro = e.message;
  }
  return r;
}

function skillAgendaProxima() {
  const t = setTimeout(async () => {
    const r = await atualizarSkill("periodico").catch(() => null);
    if (!r || r.erro) {
      // falha: dobra o intervalo (60 s → 120 s → … teto 15 min) para não
      // martelar o GitHub com a rede fora — e avisa UMA vez só
      skillFalhasSeguidas++;
      skillIntervalo = Math.min(
        SKILL_BACKOFF_MAX_MS,
        SKILL_CHECK_MS * Math.pow(2, skillFalhasSeguidas)
      );
      if (!skillFalhaAvisada) {
        skillFalhaAvisada = true;
        const motivo = r ? r.erro : "erro inesperado";
        log(
          "Aviso: checagem da skill falhou (" +
            motivo +
            ") — tentando de novo em " +
            Math.round(skillIntervalo / 1000) +
            " s"
        );
      }
    } else {
      // voltou (ou nunca falhou): intervalo base e aviso de recuperação único
      if (skillFalhaAvisada) {
        skillFalhaAvisada = false;
        log("Checagem da skill voltou a funcionar.");
      }
      skillFalhasSeguidas = 0;
      skillIntervalo = SKILL_CHECK_MS;
    }
    skillAgendaProxima();
  }, skillIntervalo);
  if (t.unref) t.unref();
}

function skillAutoUpdateLoop() {
  atualizarSkill("boot")
    .catch(() => {})
    .then(() => skillAgendaProxima());
}

// ------------------------------------------------------- auto-update do agente
// extrai a versao de um agent.js (a linha "const VERSION = ...")
function versaoDoAgentJs(texto) {
  const m = String(texto || "").match(/const VERSION = "([\d.]+)"/);
  return m ? m[1] : null;
}

// valida com o PROPRIO node do processo (process.execPath) — nao depende
// de "node" no PATH e funciona em qualquer sistema operacional
function validarAgentJs(caminho) {
  return new Promise((resolve) => {
    // valida com o PROPRIO node do processo (process.execPath) — nao depende
    // de "node" no PATH e funciona em qualquer sistema operacional
    // v1.20.2: em alguns ambientes (Android/Termux-like) o process.execPath
    // aponta para o LINKER e nao para o node — ai o "node" do PATH e o
    // caminho alternativo (sem ele, a validacao falharia e a atualizacao
    // seria descartada).
    const candidatos = [];
    if (/node/i.test(path.basename(process.execPath || ""))) candidatos.push(process.execPath);
    candidatos.push("node");
    const tentar = (i) => {
      if (i >= candidatos.length) return resolve(false);
      try {
        execFile(candidatos[i], ["--check", caminho], { timeout: 20000, windowsHide: true }, (err) =>
          resolve(!err)
        );
      } catch (_) {
        tentar(i + 1);
      }
    };
    tentar(0);
  });
}

// checa se ha versao nova e PREPARA (agent.js.novo). nao troca nada agora.
async function prepararAgenteNovo() {
  const r = { atualizou: false, erro: null, versao: null };
  try {
    const resp = await httpsGetTexto(AGENT_URL, 0, null);
    if (resp.status !== 200) {
      r.erro = "HTTP " + resp.status;
      return r;
    }
    const nova = versaoDoAgentJs(resp.texto);
    if (!nova) {
      r.erro = "agent.js remoto sem marcador de versao";
      return r;
    }
    r.versao = nova;
  const atual = VERSION.split(".").map(Number);
  if (!versaoMaisNova(nova.split(".").map(Number), atual)) return r; // ja na ultima
  // v1.20.2: o manifesto do agente (skill-manifest.json) tem o hash SHA-256
  // do agent.js. Baixa o manifesto, valida hashes/assinatura, e confere se o
  // agent.js baixado bate com o hash do manifesto.
  let hashAgent = null;
  try {
    const respManifesto = await httpsGetTexto(SKILL_MANIFEST_URL, 0, null);
    if (respManifesto.status === 200) {
      const manifesto = JSON.parse(respManifesto.texto);
      if (manifesto.arquivos) {
        const itemAgent = manifesto.arquivos.find((i) => i.destino === "agent.js" || i.origem === "agente/agent.js");
        if (itemAgent && itemAgent.sha256) hashAgent = itemAgent.sha256;
      }
    }
  } catch (_) {}
  // grava num .tmp e valida ANTES de deixar pronto
  // o nome PRECISA terminar em .js: o node --check aborta com
  // ERR_UNKNOWN_FILE_EXTENSION em qualquer outra extensao (o mesmo bug que
  // quebrava o atualizar.sh)
  const tmp = path.join(DATA_DIR, "agent-download-" + process.pid + ".js");
  fs.writeFileSync(tmp, resp.texto, "utf8");
  const ok = await validarAgentJs(tmp);
  if (!ok) {
    try {
      fs.unlinkSync(tmp);
    } catch (_) {}
    r.erro = "agent.js remoto invalido (node --check falhou) — nada foi preparado";
    return r;
  }
  // hash do manifesto confere?
  if (hashAgent) {
    const hashBaixado = crypto.createHash("sha256").update(resp.texto).digest("hex");
    if (hashBaixado !== hashAgent) {
      try {
        fs.unlinkSync(tmp);
      } catch (_) {}
      r.erro = "hash do agent.js nao confere com o manifesto (esperado " + hashAgent + ", baixado " + hashBaixado + ")";
      return r;
    }
  }
    try {
      fs.renameSync(tmp, AGENT_NOVO);
    } catch (_) {
      fs.writeFileSync(AGENT_NOVO, resp.texto);
      try {
        fs.unlinkSync(tmp);
      } catch (_) {}
    }
    r.atualizou = true;
    audit({ action: "agent_update", resumo: "agente v" + VERSION + " → v" + nova + " preparado" });
  } catch (e) {
    r.erro = e.message;
  }
  return r;
}

// no boot: se ha agente novo preparado, entra em vigor (com backup)
async function aplicarAgentePreparado() {
  if (!fs.existsSync(AGENT_NOVO)) return null;
  try {
    const texto = fs.readFileSync(AGENT_NOVO, "utf8");
    const v = versaoDoAgentJs(texto);
    if (!v || !versaoMaisNova(v.split(".").map(Number), VERSION.split(".").map(Number))) {
      try {
        fs.unlinkSync(AGENT_NOVO);
      } catch (_) {}
      return null;
    }
    const ok = await validarAgentJs(AGENT_NOVO);
    if (!ok) {
      try {
        fs.unlinkSync(AGENT_NOVO);
      } catch (_) {}
      log("A versao nova do agente foi descartada (invalida). A atual segue.");
      return null;
    }
    if (EH_CACHE_NPX) {
      // rodando do cache do npx: o proprio npx ja resolve a versao nova
      // do npm na proxima execucao — trocar o cache seria inutil
      try {
        fs.unlinkSync(AGENT_NOVO);
      } catch (_) {}
      log("Ha agente novo (v" + v + "), mas voce esta rodando do cache do npx — a proxima execucao ja pega a versao nova do npm.");
      return null;
    }
    // backup do que esta rodando e troca
    const alvos = new Set([path.join(SCRIPT_DIR, "agent.js"), path.join(DATA_DIR, "agent.js")]);
    for (const alvo of alvos) {
      try {
        if (!fs.existsSync(alvo)) continue;
        fs.copyFileSync(alvo, alvo + ".bak");
        fs.copyFileSync(AGENT_NOVO, alvo);
      } catch (_) {
        /* sem permissao nesse caminho: o outro pode ter dado certo */
      }
    }
    try {
      fs.unlinkSync(AGENT_NOVO);
    } catch (_) {}
    log("Agente atualizado para v" + v + " — reinicie o agente para usar a versao nova.");
    audit({ action: "agent_update", resumo: "agente v" + VERSION + " → v" + v + " aplicado" });
    return v;
  } catch (_) {
    return null;
  }
}

// agenda: checa periodicamente (30 min) se ha versao nova
function agenteAgendaProxima() {
  const t = setTimeout(async () => {
    const r = await prepararAgenteNovo().catch(() => null);
    if (r && r.atualizou) {
      console.log("");
      console.log("  ┌──────────────────────────────────────────────┐");
      console.log("  │  Nova versao do agente: v" + r.versao + "                │");
      console.log("  └──────────────────────────────────────────────┘");
      console.log("    Baixada e validada. Reinicie o agente para usar.");
      console.log("");
    }
    agenteAgendaProxima();
  }, AGENT_CHECK_MS);
  if (t.unref) t.unref();
}

function salvarGodMode(on) {
  cfg.godMode = !!on;
  if (cfg.godMode) {
    cfg.run = true;
    cfg.godModeDeclined = false; // aceite novo limpa recusa antiga
  }
  saveConfig(cfg);
}

// ------------------------------------------------------- screenshot (v1.13.0)
// A IA pede um print da tela do usuário. O agente continua com ZERO
// dependências npm: o que faz o trabalho é o que a distro JÁ traz.
// Cada plataforma tem uma lista de candidatos, tentados em ordem até um
// produzir um PNG de verdade:
//
//  - Linux (X11):     import (ImageMagick) · scrot · maim · gnome-screenshot
//  - Linux (Wayland): grim · gnome-screenshot (portal) · spectacle · import
//  - Windows:         PowerShell + System.Drawing (nativo, sempre presente)
//  - macOS:           screencapture (nativo)
//  - Termux/Android:  termux-screenshot (pacote termux-api)
//
// O título da janela vem da IA e NUNCA entra num shell: tudo roda via
// execFile com array de argumentos (sem shell), então não existe injeção
// de comando possível pelo título.

function normalizarFormato(f) {
  const s = String(f == null ? "png" : f).toLowerCase();
  return s === "jpg" || s === "jpeg" ? "jpg" : "png";
}

// Teto do base64 no resultado: o relay recusa acima de ~10,5 MB e o
// histórico em disco corta payloads grandes. Pedir jpg resolve.
const SCREENSHOT_MAX_BASE64 = 9000000;

// roda um binário SEM shell (execFile + array de args)
function executarBin(bin, args, timeoutMs) {
  return new Promise((resolve) => {
    execFile(
      bin,
      args,
      { timeout: timeoutMs || 20000, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        resolve({
          code: err && typeof err.code === "number" ? err.code : err ? 1 : 0,
          // "ENOENT" = o binário não existe na máquina (ferramenta ausente)
          faltaBinario: !!err && err.code === "ENOENT",
          stdout: String(stdout || ""),
          stderr: String(stderr || ""),
        });
      }
    );
  });
}

// mesma coisa, mas devolvendo bytes crus (termux-screenshot solta PNG no stdout)
function executarBinBuf(bin, args, timeoutMs) {
  return new Promise((resolve) => {
    execFile(
      bin,
      args,
      { timeout: timeoutMs || 20000, maxBuffer: 32 * 1024 * 1024, encoding: "buffer", windowsHide: true },
      (err, stdout, stderr) => {
        resolve({
          code: err && typeof err.code === "number" ? err.code : err ? 1 : 0,
          stdout: Buffer.isBuffer(stdout) ? stdout : Buffer.alloc(0),
          stderr: Buffer.isBuffer(stderr) ? stderr.toString("utf8") : String(stderr || ""),
        });
      }
    );
  });
}

function ehPng(buf) {
  return !!buf && buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
}

function ehJpg(buf) {
  return !!buf && buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

// lê o arquivo, apaga e devolve só se for imagem de verdade
function arquivoImagem(caminho) {
  let buf = null;
  try {
    buf = fs.readFileSync(caminho);
  } catch (_) {
    buf = null;
  }
  try {
    fs.unlinkSync(caminho);
  } catch (_) {}
  if (ehPng(buf) || ehJpg(buf)) return buf;
  return null;
}

// caminho temporário fora da home (não é arquivo do usuário)
function caminhoTemp(sufixo) {
  const dir = os.tmpdir && os.tmpdir() ? os.tmpdir() : DATA_DIR;
  return path.join(dir, "ponte-shot-" + sufixo + "-" + process.pid + "-" + Date.now());
}

// ---------------------------------------------------------------- Linux
async function capturarLinuxTela(destino) {
  const tentativas = [
    ["import", ["-window", "root", destino]],
    ["scrot", ["-q", "100", destino]],
    ["maim", [destino]],
    ["gnome-screenshot", ["-f", destino]],
    ["spectacle", ["-b", "-n", "-o", destino]],
    ["grim", [destino]],
  ];
  const erros = [];
  for (const par of tentativas) {
    const bin = par[0];
    const args = par[1];
    const r = await executarBin(bin, args, 25000);
    if (r.code === 0) {
      const buf = arquivoImagem(destino);
      if (buf) return { ok: true, buf: buf, ferramenta: bin };
      erros.push(bin + ": saiu sem gerar imagem válida");
    } else {
      const msg = (r.stderr || r.stdout || "falhou").trim().split("\n")[0].slice(0, 100);
      erros.push(bin + ": " + msg);
    }
  }
  return { ok: false, erros: erros };
}

async function janelasLinux() {
  const r = await executarBin("wmctrl", ["-l"], 10000);
  if (r.code !== 0) return [];
  const out = [];
  for (const linha of r.stdout.split("\n")) {
    const m = linha.trim().match(/^(0x[0-9a-fA-F]+)\s+(-?\d+)\s+(\S+)\s+(.*)$/);
    if (m) out.push({ id: m[1], titulo: m[4] });
  }
  return out;
}

// xdotool devolve id DECIMAL; o ImageMagick espera o id X11 (que o wmctrl
// mostra em hex). Converte para hex — os dois são o mesmo número.
function idParaHex(id) {
  const s = String(id || "").trim();
  if (!s) return null;
  if (s.toLowerCase().startsWith("0x")) return s;
  const n = Number(s);
  if (!isFinite(n)) return null;
  return "0x" + n.toString(16);
}

// Procura a janela pedida. No X11 dá para achar pelo título/classe e
// capturar o ID exato. No Wayland o compositor não expõe isso de forma
// genérica — aí o melhor é a janela EM FOCO (spectacle -a / hyprshot).
async function acharJanelaLinux(opts) {
  if (opts.windowId) {
    const hex = idParaHex(opts.windowId);
    return hex ? { id: hex, titulo: null } : null;
  }
  if (opts.windowTitle) {
    // xdotool (X11) e kdotool (KDE/Wayland) fazem a mesma busca
    for (const busca of [
      ["xdotool", ["search", "--name", opts.windowTitle]],
      ["kdotool", ["search", "--name", opts.windowTitle]],
    ]) {
      const r = await executarBin(busca[0], busca[1], 10000);
      if (r.code === 0) {
        const primeiro = r.stdout.trim().split("\n")[0];
        const hex = idParaHex(primeiro);
        if (hex) return { id: hex, titulo: opts.windowTitle, via: busca[0] };
      }
    }
    // wmctrl (X11): id em hexadecimal, casa o título sem diferenciar caixa
    const janelas = await janelasLinux();
    const alvo = opts.windowTitle.toLowerCase();
    const achada = janelas.find((j) => j.titulo.toLowerCase().indexOf(alvo) >= 0);
    if (achada) return { id: achada.id, titulo: achada.titulo, via: "wmctrl" };
  }
  if (opts.windowClass) {
    for (const busca of [
      ["xdotool", ["search", "--class", opts.windowClass]],
      ["kdotool", ["search", "--class", opts.windowClass]],
    ]) {
      const r = await executarBin(busca[0], busca[1], 10000);
      if (r.code === 0) {
        const primeiro = r.stdout.trim().split("\n")[0];
        const hex = idParaHex(primeiro);
        if (hex) return { id: hex, titulo: null, via: busca[0] };
      }
    }
  }
  // sem filtro → a janela que está em foco
  for (const bin of ["xdotool", "kdotool"]) {
    const r = await executarBin(bin, ["getactivewindow"], 10000);
    if (r.code === 0) {
      const hex = idParaHex(r.stdout.trim());
      if (hex) return { id: hex, titulo: null, via: bin };
    }
  }
  return null;
}

// Captura a janela pedida. Duas rotas:
//  1) achou o ID (X11) → ImageMagick captura SÓ aquela janela
//  2) não achou (Wayland) → captura a janela EM FOCO e avisa na resposta
async function capturarLinuxJanela(destino, opts) {
  const erros = [];
  const janela = await acharJanelaLinux(opts);

  if (janela) {
    const r = await executarBin("import", ["-window", janela.id, destino], 25000);
    if (r.code === 0) {
      const buf = arquivoImagem(destino);
      if (buf) return { ok: true, buf: buf, ferramenta: "import", janela: janela };
      erros.push("import: saiu sem gerar imagem válida");
    } else {
      erros.push("import: " + (r.stderr || r.stdout || "falhou").trim().split("\n")[0].slice(0, 90));
    }
  } else {
    erros.push("nenhuma janela localizada por id/título/classe");
  }

  // Wayland (KDE/Hyprland): a janela em foco
  for (const par of [
    ["spectacle", ["-a", "-b", "-n", "-o", destino]],
    ["hyprshot", ["-m", "active", "-o", destino]],
  ]) {
    const r = await executarBin(par[0], par[1], 25000);
    if (r.code === 0) {
      const buf = arquivoImagem(destino);
      if (buf) {
        return {
          ok: true,
          buf: buf,
          ferramenta: par[0] + " (janela em foco)",
          janela: {
            titulo: null,
            modo: "janela-em-foco",
            aviso: opts.windowTitle
              ? "Wayland não permite capturar uma janela pelo título: foi capturada a janela EM FOCO"
              : "capturada a janela em foco",
          },
        };
      }
    }
  }

  return {
    ok: false,
    erros: erros.concat([
      "Wayland: spectre a janela em foco com spectacle/hyprshot (instale um deles)",
      "X11: instale xdotool + imagemagick para capturar por título",
    ]),
  };
}

// ---------------------------------------------------------------- Windows
// O script vai para um .ps1 em arquivo: sem escapamento de aspas no comando
// e sem risco de o título da janela virar código.
const PS_CAPTURA = [
  "param([string]$Out,[string]$Title,[string]$Hwnd,[string]$Format,[int]$Quality,[string]$Modo)",
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -AssemblyName System.Windows.Forms",
  "Add-Type -AssemblyName System.Drawing",
  "$src = @'",
  "using System;",
  "using System.Text;",
  "using System.Runtime.InteropServices;",
  "public class PonteWin {",
  "  public delegate bool EnumProc(IntPtr h, IntPtr l);",
  "  [DllImport(\"user32.dll\")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);",
  "  [DllImport(\"user32.dll\")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);",
  "  [DllImport(\"user32.dll\")] public static extern bool IsWindowVisible(IntPtr h);",
  "  [DllImport(\"user32.dll\")] public static extern bool GetWindowRect(IntPtr h, out RECT r);",
  "  [DllImport(\"user32.dll\")] public static extern IntPtr GetForegroundWindow();",
  "  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }",
  "}",
  "'@",
  "Add-Type -TypeDefinition $src",
  "function Salvar-Img($bmp, $path) {",
  "  if ($Format -eq 'jpg') {",
  "    $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }",
  "    $enc = New-Object System.Drawing.Imaging.EncoderParameters 1",
  "    $enc.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]$Quality)",
  "    $bmp.Save($path, $codec, $enc)",
  "  } else {",
  "    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)",
  "  }",
  "}",
  "if ($Modo -ne 'janela') {",
  "  $vs = [System.Windows.Forms.SystemInformation]::VirtualScreen",
  "  $bmp = New-Object System.Drawing.Bitmap $vs.Width, $vs.Height",
  "  $g = [System.Drawing.Graphics]::FromImage($bmp)",
  "  $g.CopyFromScreen($vs.Left, $vs.Top, 0, 0, $bmp.Size)",
  "  Salvar-Img $bmp $Out",
  "  $g.Dispose()",
  "  $bmp.Dispose()",
  "  Write-Output ('tela ' + $vs.Width + 'x' + $vs.Height)",
  "  exit 0",
  "}",
  "$script:target = [IntPtr]::Zero",
  "$script:found = ''",
  "if ($Hwnd -ne '') {",
  "  $script:target = [IntPtr]::new([int64]$Hwnd)",
  "} elseif ($Title -ne '') {",
  "  $cb = [PonteWin+EnumProc]{",
  "    param($h, $l)",
  "    if ([PonteWin]::IsWindowVisible($h)) {",
  "      $sb = New-Object System.Text.StringBuilder 512",
  "      [void][PonteWin]::GetWindowText($h, $sb, $sb.Capacity)",
  "      $t = $sb.ToString()",
  "      if ($t -ne '' -and $t.IndexOf($Title, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {",
  "        $script:target = $h",
  "        $script:found = $t",
  "        return $false",
  "      }",
  "    }",
  "    return $true",
  "  }",
  "  [void][PonteWin]::EnumWindows($cb, [IntPtr]::Zero)",
  "} else {",
  "  $script:target = [PonteWin]::GetForegroundWindow()",
  "}",
  "if ($script:target -eq [IntPtr]::Zero) { Write-Error 'janela nao encontrada'; exit 2 }",
  "$r = New-Object PonteWin+RECT",
  "[void][PonteWin]::GetWindowRect($script:target, [ref]$r)",
  "$w = $r.Right - $r.Left",
  "$h = $r.Bottom - $r.Top",
  "if ($w -le 0 -or $h -le 0) { Write-Error 'janela sem area visivel'; exit 3 }",
  "$bmp = New-Object System.Drawing.Bitmap $w, $h",
  "$g = [System.Drawing.Graphics]::FromImage($bmp)",
  "$g.CopyFromScreen($r.Left, $r.Top, 0, 0, $bmp.Size)",
  "Salvar-Img $bmp $Out",
  "$g.Dispose()",
  "$bmp.Dispose()",
  "if ($script:found -ne '') { Write-Output $script:found }",
  "",
].join("\n");

// Roda o .ps1 no shell do Windows que existir (powershell = PS 5.1, que
// SEMPRE tem System.Drawing; pwsh = PS 7). O script vai num arquivo, então
// não existe escapamento de aspas nem o título da janela virar código.
async function executarPowershell(ps1, params, timeoutMs) {
  const shells = ["powershell", "pwsh"];
  let ultimo = null;
  for (const shell of shells) {
    const r = await executarBin(
      shell,
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", ps1].concat(params),
      timeoutMs || 40000
    );
    if (r.code === 0) return { ok: true, stdout: r.stdout, stderr: r.stderr };
    ultimo = r;
    // o shell não existe nesta máquina → tenta o próximo
    if (r.faltaBinario) continue;
    return { ok: false, stdout: r.stdout, stderr: r.stderr };
  }
  return {
    ok: false,
    stdout: ultimo ? ultimo.stdout : "",
    stderr: ultimo ? ultimo.stderr : "nem powershell nem pwsh disponíveis",
  };
}

async function capturarWindows(destino, formato, qualidade, opts) {
  const ps1 = caminhoTemp("captura.ps1");
  try {
    fs.writeFileSync(ps1, PS_CAPTURA, "utf8");
    const titulo = opts.janela ? (opts.windowTitle || "") : "";
    const hwnd = opts.janela ? (opts.windowId || "") : "";
    const r = await executarPowershell(
      ps1,
      [
        "-Out", destino,
        "-Title", titulo,
        "-Hwnd", hwnd,
        "-Format", formato,
        "-Quality", String(qualidade),
        "-Modo", opts.janela ? "janela" : "tela",
      ],
      40000
    );
    if (!r.ok) {
      const msg = (r.stderr || r.stdout || "falhou").trim().split("\n")[0].slice(0, 140);
      return { ok: false, erros: ["PowerShell/System.Drawing: " + msg] };
    }
    const buf = arquivoImagem(destino);
    if (!buf) return { ok: false, erros: ["PowerShell não gerou imagem válida"] };
    return { ok: true, buf: buf, ferramenta: "powershell", janela: { titulo: (r.stdout || "").trim() || null } };
  } catch (e) {
    return { ok: false, erros: ["falha ao rodar PowerShell: " + (e && e.message ? e.message : String(e))] };
  } finally {
    try {
      fs.unlinkSync(ps1);
    } catch (_) {}
  }
}

// ---------------------------------------------------------------- macOS
async function capturarMacTela(destino) {
  const r = await executarBin("screencapture", ["-x", "-t", "png", destino], 25000);
  if (r.code !== 0) {
    const msg = (r.stderr || r.stdout || "falhou").trim().split("\n")[0].slice(0, 100);
    return { ok: false, erros: ["screencapture: " + msg] };
  }
  const buf = arquivoImagem(destino);
  if (!buf) return { ok: false, erros: ["screencapture não gerou imagem válida"] };
  return { ok: true, buf: buf, ferramenta: "screencapture" };
}

async function capturarMacJanela(destino, opts) {
  // AppleScript dá o retângulo da janela; o screencapture recorta a área
  const script = opts.windowTitle
    ? 'tell application "System Events" to tell (first process whose frontmost is true) to get {position, size} of window 1'
    : 'tell application "System Events" to tell (first process whose frontmost is true) to get {position, size} of window 1';
  const r = await executarBin("osascript", ["-e", script], 15000);
  if (r.code !== 0) {
    return {
      ok: false,
      erros: ["osascript falhou — o macOS pede permissão de Acessibilidade para ler a janela: " + (r.stderr || "").trim().split("\n")[0].slice(0, 100)],
    };
  }
  const nums = (r.stdout.match(/-?\d+/g) || []).map(Number);
  if (nums.length < 4) return { ok: false, erros: ["não consegui ler o retângulo da janela"] };
  const x = nums[0];
  const y = nums[1];
  const w = nums[2];
  const h = nums[3];
  const rr = await executarBin("screencapture", ["-x", "-R" + x + "," + y + "," + w + "," + h, destino], 25000);
  if (rr.code !== 0) return { ok: false, erros: ["screencapture: " + (rr.stderr || "").trim().split("\n")[0].slice(0, 100)] };
  const buf = arquivoImagem(destino);
  if (!buf) return { ok: false, erros: ["screencapture não gerou imagem válida"] };
  return { ok: true, buf: buf, ferramenta: "screencapture", janela: { retangulo: [x, y, w, h] } };
}

// ---------------------------------------------------------------- Termux
async function capturarTermux(destino) {
  // termux-screenshot solta o PNG no stdout (ou escreve com -o)
  const r = await executarBinBuf("termux-screenshot", [], 30000);
  if (r.code === 0 && r.stdout && r.stdout.length > 100 && ehPng(r.stdout)) {
    return { ok: true, buf: r.stdout, ferramenta: "termux-screenshot" };
  }
  const r2 = await executarBin("termux-screenshot", ["-o", destino], 30000);
  if (r2.code === 0) {
    const buf = arquivoImagem(destino);
    if (buf) return { ok: true, buf: buf, ferramenta: "termux-screenshot" };
  }
  return {
    ok: false,
    erros: ["termux-screenshot falhou — instale o pacote: pkg install termux-api e o app Termux:API da F-Droid"],
  };
}

// ---------------------------------------------------------------- JPG
async function converterParaJpg(pngBuf, destino, qualidade) {
  // tenta ImageMagick e depois o sips do macOS
  const orig = destino + ".png";
  try {
    fs.writeFileSync(orig, pngBuf);
  } catch (_) {
    return null;
  }
  const tentativas = [
    ["convert", [orig, "-quality", String(qualidade), destino]],
    ["magick", [orig, "-quality", String(qualidade), destino]],
    ["sips", ["-s", "format", "jpeg", orig, "--out", destino]],
  ];
  for (const par of tentativas) {
    const r = await executarBin(par[0], par[1], 30000);
    if (r.code === 0) {
      const buf = arquivoImagem(destino);
      try {
        fs.unlinkSync(orig);
      } catch (_) {}
      if (buf) return buf;
    }
  }
  try {
    fs.unlinkSync(orig);
  } catch (_) {}
  return null;
}

// ---------------------------------------------------------------- ação
async function capturarScreenshot(opts) {
  const plataforma = process.platform;
  auditarTelaMouse(
    opts.janela ? "screenshot_window" : "screenshot",
    opts.janela ? "captura de janela" : "captura de tela inteira"
  );
  const formato = normalizarFormato(opts.format);
  const qualidade = Math.min(100, Math.max(1, Number(opts.quality) || 85));
  const destino = caminhoTemp(formato === "jpg" ? "shot.jpg" : "shot.png");
  let r = { ok: false, erros: [] };

  if (plataforma === "linux") {
    r = opts.janela ? await capturarLinuxJanela(destino, opts) : await capturarLinuxTela(destino);
  } else if (plataforma === "win32") {
    r = await capturarWindows(destino, formato, qualidade, opts);
  } else if (plataforma === "darwin") {
    r = opts.janela ? await capturarMacJanela(destino, opts) : await capturarMacTela(destino);
  } else if (plataforma === "android" || process.env.TERMUX_VERSION) {
    r = await capturarTermux(destino);
  } else {
    throw new Error("Screenshot não suportado nesta plataforma: " + plataforma);
  }

  if (!r.ok) {
    const dica = opts.janela
      ? "no Linux instale: xdotool + imagemagick (X11, captura por título) ou spectacle (KDE/Wayland, janela em foco)"
      : "no Linux instale: scrot · imagemagick · maim · gnome-screenshot · spectacle";
    throw new Error(
      "Não consegui capturar a tela. Tentativas: " + (r.erros || []).join(" | ") + " — " + dica
    );
  }

  let buf = r.buf;
  let formatoFinal = ehJpg(buf) ? "jpg" : "png";
  if (formato === "jpg" && formatoFinal !== "jpg") {
    const jpg = await converterParaJpg(buf, caminhoTemp("shot.jpg"), qualidade);
    if (jpg) {
      buf = jpg;
      formatoFinal = "jpg";
    }
  }

  const base64 = buf.toString("base64");
  if (base64.length > SCREENSHOT_MAX_BASE64) {
    throw new Error(
      "Imagem grande demais para a ponte (" + fmtMB(base64.length) + " em base64) — refaça com format:\"jpg\" e quality menor (ex.: 60)"
    );
  }

  const resp = {
    plataforma: plataforma,
    formato: formatoFinal,
    bytes: buf.length,
    tamanhoBase64: base64.length,
    dados: base64,
    ferramenta: r.ferramenta || null,
  };
  if (r.janela) resp.janela = r.janela;
  if (opts.janela && !resp.janela) {
    // devolve as janelas disponíveis para a IA tentar de novo com o título exato
    const janelas = await janelasLinux();
    if (janelas.length) resp.janelasDisponiveis = janelas.slice(0, 40);
  }
  return resp;
}

// ------------------------------------------------------- mouse (v1.14.0)
// Mexer no mouse do usuário: mover, clicar, rolar, arrastar e ler a
// posição. Como as ações de screenshot, ZERO dependência npm: o agente
// usa o que o sistema já tem.
//
//  - Windows:      PowerShell + user32.dll (SetCursorPos/mouse_event) —
//                  nativo, sempre presente
//  - Linux/X11:    xdotool (mousemove/click/scroll/getmouselocation)
//  - Linux/Wayland: ydotool ou dotool (falam com o compositor via uinput)
//  - Termux:       `input` do Android (tap/swipe/roll)
//  - macOS:        AppleScript (click at) — mover exige `cliclick`
//
// Coordenadas são inteiros validados e NUNCA entram num shell: tudo via
// execFile com array de argumentos (sem shell), sem injeção possível.

const BOTOES_MOUSE = { left: 1, middle: 2, right: 3, meio: 2, dir: 3, esq: 1 };

function normalizarBotao(b) {
  const s = String(b == null ? "left" : b).toLowerCase().trim();
  if (BOTOES_MOUSE[s]) return BOTOES_MOUSE[s];
  if (s === "1" || s === "2" || s === "3") return Number(s);
  throw new Error('Botão inválido: "' + s + '" — use left (1), middle (2) ou right (3)');
}

// coordenada: inteiro, dentro de um teto sanatório (o SO recusa fora da tela)
function coord(nome, v) {
  const n = Math.round(Number(v));
  if (!isFinite(n)) throw new Error("Coordenada inválida em " + nome + ": " + v);
  if (n < -100000 || n > 100000)
    throw new Error("Coordenada fora do intervalo em " + nome + ": " + n);
  return n;
}

function amountScroll(v, padrao) {
  const n = Math.round(Number(v == null ? padrao : v));
  if (!isFinite(n)) throw new Error("amount inválido: " + v);
  if (n < -1000 || n > 1000) throw new Error("amount fora do intervalo (-1000..1000): " + n);
  return n;
}

// ---------------------------------------------------------------- Windows
const PS_MOUSE = [
  "param([string]$Op,[int]$X,[int]$Y,[int]$X2,[int]$Y2,[int]$Botao,[int]$Amount,[int]$Count,[int]$Delta)",
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -AssemblyName System.Windows.Forms",
  "$src = @'",
  "using System;",
  "using System.Runtime.InteropServices;",
  "public class PonteMouse {",
  "  [DllImport(\"user32.dll\")] public static extern bool SetCursorPos(int x, int y);",
  "  [DllImport(\"user32.dll\")] public static extern bool GetCursorPos(out POINT p);",
  "  [DllImport(\"user32.dll\")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr extra);",
  "  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }",
  "}",
  "'@",
  "Add-Type -TypeDefinition $src",
  "$DOWN = @{ 1 = 0x02; 2 = 0x20; 3 = 0x08 }",
  "$UP = @{ 1 = 0x04; 2 = 0x40; 3 = 0x10 }",
  "if ($Op -eq 'position') {",
  "  $p = New-Object PonteMouse+POINT",
  "  [void][PonteMouse]::GetCursorPos([ref]$p)",
  "  $vs = [System.Windows.Forms.SystemInformation]::VirtualScreen",
  "  Write-Output ('POS ' + $p.X + ' ' + $p.Y + ' ' + $vs.Width + ' ' + $vs.Height)",
  "  exit 0",
  "}",
  "if ($Op -eq 'scroll') {",
  "  $f = 0x0800",
  "  $passo = 1",
  "  if ($Delta -lt 0) { $passo = -1 }",
  "  $n = [Math]::Abs($Delta)",
  "  if ($n -eq 0) { $n = 1 }",
  "  for ($i = 0; $i -lt $n; $i++) {",
  "    [PonteMouse]::mouse_event($f, 0, 0, $passo, [IntPtr]::Zero)",
  "    Start-Sleep -Milliseconds 30",
  "  }",
  "  exit 0",
  "}",
  "if ($Op -eq 'drag') {",
  "  [void][PonteMouse]::SetCursorPos($X, $Y)",
  "  Start-Sleep -Milliseconds 60",
  "  [PonteMouse]::mouse_event($DOWN[$Botao], 0, 0, 0, [IntPtr]::Zero)",
  "  Start-Sleep -Milliseconds 60",
  "  [void][PonteMouse]::SetCursorPos($X2, $Y2)",
  "  Start-Sleep -Milliseconds 60",
  "  [PonteMouse]::mouse_event($UP[$Botao], 0, 0, 0, [IntPtr]::Zero)",
  "  exit 0",
  "}",
  "[void][PonteMouse]::SetCursorPos($X, $Y)",
  "Start-Sleep -Milliseconds 40",
  "for ($i = 0; $i -lt $Count; $i++) {",
  "  [PonteMouse]::mouse_event($DOWN[$Botao], 0, 0, 0, [IntPtr]::Zero)",
  "  [PonteMouse]::mouse_event($UP[$Botao], 0, 0, 0, [IntPtr]::Zero)",
  "  if ($Count -gt 1) { Start-Sleep -Milliseconds 80 }",
  "}",
  "",
].join("\n");

async function mouseWindows(op, o) {
  const ps1 = caminhoTemp("mouse.ps1");
  try {
    fs.writeFileSync(ps1, PS_MOUSE, "utf8");
    const args = [
      "-Op", op,
      "-X", String(o.x || 0),
      "-Y", String(o.y || 0),
      "-X2", String(o.x2 || 0),
      "-Y2", String(o.y2 || 0),
      "-Botao", String(o.botao || 1),
      "-Amount", String(o.amount || 0),
      "-Count", String(o.count || 1),
      "-Delta", String(o.delta || 0),
    ];
    const r = await executarPowershell(ps1, args, 30000);
    if (!r.ok) {
      const msg = (r.stderr || r.stdout || "falhou").trim().split("\n")[0].slice(0, 140);
      return { ok: false, erros: ["PowerShell/user32: " + msg] };
    }
    const m = (r.stdout || "").match(/POS\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)/);
    const saida = { ok: true, ferramenta: "powershell/user32" };
    if (m) {
      saida.x = Number(m[1]);
      saida.y = Number(m[2]);
      saida.larguraTela = Number(m[3]);
      saida.alturaTela = Number(m[4]);
    }
    return saida;
  } catch (e) {
    return { ok: false, erros: ["falha ao rodar PowerShell: " + (e && e.message ? e.message : String(e))] };
  } finally {
    try {
      fs.unlinkSync(ps1);
    } catch (_) {}
  }
}

// ---------------------------------------------------------------- Linux
// X11: xdotool. Wayland: ydotool (uinput) ou dotool (Rust).
// O ydotool fala com um daemon (ydotoold) via socket. Se o daemon não
// estiver de pé, o comando falha com "failed to connect socket" — aqui a
// gente sobe o daemon e tenta de novo.
function subirYdotoald() {
  try {
    const p = spawn("ydotoald", [], { detached: true, stdio: "ignore" });
    // o erro do spawn chega ASSÍNCRONO: sem este handler, um "ENOENT"
    // (binário ausente) vira uncaughtException e polui o log do agente
    p.on("error", () => {});
    p.unref();
    return true;
  } catch (_) {
    return false;
  }
}

async function garantirYdotoald() {
  const teste = await executarBin("ydotool", ["mousemove", "--", "0", "0"], 5000);
  if (teste.code === 0) return true; // já está de pé
  if (!subirYdotoald()) return false;
  await sleep(700); // o daemon precisa subir
  const outro = await executarBin("ydotool", ["mousemove", "--", "0", "0"], 5000);
  return outro.code === 0;
}

async function mouseLinux(op, o) {
  const erros = [];
  const wayland = ehSessaoWayland();
  if (wayland) {
    const ok = await garantirYdotoald();
    if (!ok) erros.push("ydotoald: não subiu (o usuário precisa estar no grupo 'input' e ter /dev/uinput)");
  }
  // NO WAYLAND o xdotool "funciona" mas mexe só no cursor do XWayland — o
  // cursor real do compositor não se move. Por isso a ordem muda: ydotool /
  // dotool (uinput) primeiro, xdotool só como último recurso (e a resposta
  // avisa).
  const ordem = wayland ? ["ydotool", "dotool", "xdotool"] : ["xdotool", "ydotool", "dotool"];

  const tentativas = {
    position: {
      xdotool: async () => {
        const r = await executarBin("xdotool", ["getmouselocation", "--shell"], 10000);
        if (r.code !== 0) return null;
        const x = (r.stdout.match(/^X=(\d+)/m) || [])[1];
        const y = (r.stdout.match(/^Y=(\d+)/m) || [])[1];
        if (x === undefined || y === undefined) return null;
        return { x: Number(x), y: Number(y), ...(await tamanhoTelaLinux()) };
      },
      ydotool: async () => null, // ydotool não lê a posição
      dotool: async () => null,
    },
    move: {
      xdotool: async () => {
        const r = await executarBin("xdotool", ["mousemove", String(o.x), String(o.y)], 10000);
        return r.code === 0 ? { x: o.x, y: o.y } : null;
      },
      ydotool: async () => {
        const r = await executarBin("ydotool", ["mousemove", "--", String(o.x), String(o.y)], 10000);
        return r.code === 0 ? { x: o.x, y: o.y } : null;
      },
      dotool: async () => {
        const r = await executarBin("dotool", ["mousemove", "--absolute", String(o.x), String(o.y)], 10000);
        return r.code === 0 ? { x: o.x, y: o.y } : null;
      },
    },
    click: {
      xdotool: async () => {
        const args = [];
        if (o.count > 1) args.push("--repeat", String(o.count), "--delay", "90");
        args.push(String(o.botao));
        const r = await executarBin("xdotool", ["click"].concat(args), 15000);
        return r.code === 0 ? { botao: o.botao, cliques: o.count } : null;
      },
      ydotool: async () => {
        // ydotool usa bitmask: esq=0x01, dir=0x02, meio=0x04
        const mask = { 1: "0x01", 2: "0x04", 3: "0x02" }[o.botao];
        let ok = false;
        for (let i = 0; i < o.count; i++) {
          const r = await executarBin("ydotool", ["click", mask], 10000);
          if (r.code !== 0) return ok ? { botao: o.botao, cliques: i } : null;
          ok = true;
          if (o.count > 1) await sleep(90);
        }
        return ok ? { botao: o.botao, cliques: o.count } : null;
      },
      dotool: async () => null,
    },
    scroll: {
      xdotool: async () => {
        // botões 4 (cima), 5 (baixo), 6 (esquerda), 7 (direita)
        const botao = o.direcao === "up" ? 4 : o.direcao === "down" ? 5 : o.direcao === "left" ? 6 : 7;
        const n = Math.abs(o.amount) || 1;
        const args = [];
        if (n > 1) args.push("--repeat", String(n), "--delay", "40");
        args.push(String(botao));
        const r = await executarBin("xdotool", ["click"].concat(args), 20000);
        return r.code === 0 ? { direcao: o.direcao, amount: o.amount } : null;
      },
      ydotool: async () => {
        const r = await executarBin("ydotool", ["wheel", String(o.amount)], 10000);
        return r.code === 0 ? { direcao: o.direcao, amount: o.amount } : null;
      },
      dotool: async () => null,
    },
    drag: {
      xdotool: async () => {
        const r = await executarBin(
          "xdotool",
          [
            "mousemove", String(o.x), String(o.y),
            "mousedown", String(o.botao),
            "mousemove", String(o.x2), String(o.y2),
            "mouseup", String(o.botao),
          ],
          20000
        );
        return r.code === 0 ? { de: [o.x, o.y], para: [o.x2, o.y2] } : null;
      },
      ydotool: async () => {
        const mask = { 1: "0x01", 2: "0x04", 3: "0x02" }[o.botao];
        const m1 = await executarBin("ydotool", ["mousemove", "--", String(o.x), String(o.y)], 10000);
        if (m1.code !== 0) return null;
        const d1 = await executarBin("ydotool", ["mousedown", mask], 10000);
        if (d1.code !== 0) return null;
        await executarBin("ydotool", ["mousemove", "--", String(o.x2), String(o.y2)], 10000);
        await executarBin("ydotool", ["mouseup", mask], 10000);
        return { de: [o.x, o.y], para: [o.x2, o.y2] };
      },
      dotool: async () => null,
    },
  };

  const plano = tentativas[op];
  if (!plano) return { ok: false, erros: ["operação de mouse desconhecida: " + op] };

  for (const bin of ordem) {
    const f = plano[bin];
    if (!f) continue;
    const r = await f();
    if (r) {
      const aviso = avisoSessao(bin);
      return Object.assign({ ok: true, ferramenta: bin }, r, aviso ? { aviso: aviso } : {});
    }
    const p = await executarBin(bin, ["--version"], 5000);
    erros.push(p.faltaBinario ? bin + ": não instalado" : bin + ": falhou");
  }

  return {
    ok: false,
    erros: erros.concat([
      wayland
        ? "no Wayland instale: ydotool (sudo pacman -S --needed ydotool) ou dotool — o usuário precisa estar no grupo 'input' e o daemon ydotoald de pé (systemctl --user enable --now ydotool)"
        : "no X11 instale: xdotool (sudo pacman -S --needed xdotool)",
    ]),
  };
}

function ehSessaoWayland() {
  return (
    !!process.env.WAYLAND_DISPLAY ||
    String(process.env.XDG_SESSION_TYPE || "").toLowerCase() === "wayland"
  );
}

// No Wayland, o xdotool só mexe no cursor do XWayland (aplicativos X11),
// NÃO no cursor real do compositor. Sem avisar, a IA acha que moveu o mouse
// e age sobre a tela errada.
function avisoSessao(ferramenta) {
  if (ehSessaoWayland() && ferramenta === "xdotool") {
    return "ATENÇÃO: sessão Wayland — o xdotool move só o cursor do XWayland, não o cursor real do compositor. Use ydotool ou dotool para controlar o mouse de verdade.";
  }
  return null;
}

async function tamanhoTelaLinux() {
  const r = await executarBin("xrandr", ["--current"], 10000);
  if (r.code !== 0) return {};
  const m = r.stdout.match(/(\d+)x(\d+)\+/);
  if (!m) return {};
  return { larguraTela: Number(m[1]), alturaTela: Number(m[2]) };
}

// ---------------------------------------------------------------- Termux
async function mouseTermux(op, o) {
  // `input` do Android: tap / swipe / roll
  if (op === "position") {
    const r = await executarBin("dumpsys", ["input"], 20000);
    const m = r.stdout && r.stdout.match(/Pointer\s*\(.*?\)\s*:\s*(-?\d+),\s*(-?\d+)/);
    if (m) return { ok: true, ferramenta: "dumpsys input", x: Number(m[1]), y: Number(m[2]) };
    return { ok: false, erros: ["não consegui ler a posição do ponteiro (dumpsys input)"] };
  }
  if (op === "move") {
    // Android não tem "mover sem clicar": o mais perto é um swipe de 1px
    const r = await executarBin("input", ["swipe", String(o.x), String(o.y), String(o.x), String(o.y), "60"], 15000);
    if (r.code === 0) return { ok: true, ferramenta: "input swipe", x: o.x, y: o.y, nota: "no Android o 'mover' é um toque sem deslocamento" };
    return { ok: false, erros: ["input swipe falhou: " + (r.stderr || "").trim().slice(0, 80)] };
  }
  if (op === "click") {
    const r = await executarBin("input", ["tap", String(o.x), String(o.y)], 15000);
    if (r.code === 0) return { ok: true, ferramenta: "input tap", botao: 1, cliques: 1 };
    return { ok: false, erros: ["input tap falhou: " + (r.stderr || "").trim().slice(0, 80)] };
  }
  if (op === "scroll") {
    const r = await executarBin("input", ["roll", String(o.amount)], 15000);
    if (r.code === 0) return { ok: true, ferramenta: "input roll", direcao: o.direcao, amount: o.amount };
    return { ok: false, erros: ["input roll falhou: " + (r.stderr || "").trim().slice(0, 80)] };
  }
  if (op === "drag") {
    const r = await executarBin("input", ["swipe", String(o.x), String(o.y), String(o.x2), String(o.y2), "600"], 20000);
    if (r.code === 0) return { ok: true, ferramenta: "input swipe", de: [o.x, o.y], para: [o.x2, o.y2] };
    return { ok: false, erros: ["input swipe falhou: " + (r.stderr || "").trim().slice(0, 80)] };
  }
  return { ok: false, erros: ["operação de mouse não suportada no Termux: " + op] };
}

// ---------------------------------------------------------------- macOS
async function mouseMac(op, o) {
  // AppleScript (System Events) faz clique por coordenada; mover o cursor
  // sem clicar exige o cliclick (brew install cliclick).
  if (op === "position") {
    const r = await executarBin("cliclick", ["p"], 10000);
    if (r.code === 0) {
      const nums = (r.stdout.match(/-?\d+/g) || []).map(Number);
      if (nums.length >= 2) return { ok: true, ferramenta: "cliclick", x: nums[0], y: nums[1] };
    }
    return { ok: false, erros: ["no macOS a posição do mouse exige o cliclick (brew install cliclick)"] };
  }
  if (op === "move") {
    const r = await executarBin("cliclick", ["m:" + o.x + "," + o.y], 10000);
    if (r.code === 0) return { ok: true, ferramenta: "cliclick", x: o.x, y: o.y };
    return { ok: false, erros: ["no macOS mover o mouse exige o cliclick (brew install cliclick)"] };
  }
  if (op === "click") {
    const r = await executarBin("cliclick", ["c:" + o.x + "," + o.y], 10000);
    if (r.code === 0) return { ok: true, ferramenta: "cliclick", botao: o.botao, cliques: o.count };
    // fallback: AppleScript click at
    const as = await executarBin(
      "osascript",
      ["-e", 'tell application "System Events" to click at {' + o.x + ", " + o.y + "}"],
      10000
    );
    if (as.code === 0) return { ok: true, ferramenta: "osascript", botao: o.botao, cliques: o.count };
    return { ok: false, erros: ["cliclick e AppleScript falharam: " + (as.stderr || "").trim().split("\n")[0].slice(0, 90)] };
  }
  return { ok: false, erros: ["operação de mouse não suportada no macOS: " + op + " (use o cliclick)"] };
}

// ---------------------------------------------------------------- ação
async function executarMouse(op, opts) {
  const plataforma = process.platform;
  auditarTelaMouse("mouse_" + op, op === "click" ? "clique em (" + opts.x + "," + opts.y + ")" : op);
  const o = {
    x: coord("x", opts.x || 0),
    y: coord("y", opts.y || 0),
    x2: coord("x2", opts.x2 || 0),
    y2: coord("y2", opts.y2 || 0),
    botao: normalizarBotao(opts.button),
    amount: amountScroll(opts.amount, 3),
    count: Math.min(10, Math.max(1, Math.round(Number(opts.count) || 1))),
    direcao: ["up", "down", "left", "right"].includes(String(opts.direction || "").toLowerCase())
      ? String(opts.direction).toLowerCase()
      : "down",
  };
  // delta com sinal: positivo = scroll para cima, negativo = para baixo
  o.delta = (o.direcao === "up" ? 1 : o.direcao === "down" ? -1 : 0) * Math.abs(o.amount);

  let r;
  if (plataforma === "linux") r = await mouseLinux(op, o);
  else if (plataforma === "win32") r = await mouseWindows(op, o);
  else if (plataforma === "darwin") r = await mouseMac(op, o);
  else if (plataforma === "android" || process.env.TERMUX_VERSION) r = await mouseTermux(op, o);
  else throw new Error("Mouse não suportado nesta plataforma: " + plataforma);

  if (!r.ok) {
    throw new Error(
      "Não consegui " + op + " no mouse. Tentativas: " + (r.erros || []).join(" | ") +
        " — no Linux instale: xdotool (X11) ou ydotool/dotool (Wayland); no Windows não é preciso nada; no Termux use o pacote termux-api"
    );
  }
  const resp = Object.assign({ acao: op, plataforma: plataforma }, r);
  if (!resp.aviso) {
    const aviso = avisoSessao(r.ferramenta);
    if (aviso) resp.aviso = aviso;
  }
  return resp;
}

// ------------------------------------------------------- teclado (v1.16.0)
// A IA digita no teclado do usuário e dispara atalhos. Como as ações de
// mouse e de screenshot, ZERO dependência npm: usa o que o sistema tem.
//
//  - Linux/Wayland: ydotool (uinput) → wtype → xdotool (X11)
//  - Linux/X11:     xdotool
//  - Windows:       PowerShell + user32 (SendInput) — nativo, sem dependência
//  - Termux:        `input` do Android (keyevent/text)
//
// SEGURANÇA — o texto digitado passa pelo MESMO dangerCheck do run_command:
// digitar "rm -rf /" num terminal é tão destrutivo quanto executar isso. E a
// ação exige o modo habilitado (cfg.run), igual ao run_command: subir a
// escalada é FÍSICO, digitado pelo usuário no terminal dele.
//
// Coordenadas/texto NUNCA entram num shell: tudo via execFile com array de
// argumentos, sem shell.

const TECLAS_ESPECIAIS = {
  enter: "enter", retorno: "enter", return: "enter", cr: "enter",
  tab: "tab", tabulacao: "tab",
  backspace: "backspace", bs: "backspace",
  delete: "delete", del: "delete",
  escape: "escape", esc: "escape",
  space: "space", espaco: "space",
  shift: "shift", ctrl: "ctrl", control: "ctrl", alt: "alt",
  altgr: "altgr", super: "super", meta: "super", win: "super", cmd: "super",
  up: "up", seta_cima: "up", down: "down", seta_baixo: "down",
  left: "left", seta_esq: "left", right: "right", seta_dir: "right",
  home: "home", end: "end", pageup: "pageup", pagedown: "pagedown",
  insert: "insert", capslock: "capslock", menu: "menu", pause: "pause",
  printscreen: "printscreen", scrolllock: "scrolllock", numlock: "numlock",
};

// keycodes do kernel (linux/input-event-codes.h) — o ydotool usa esses
const KEYCODES_LINUX = {
  escape: 1, esc: 1,
  backspace: 14, tab: 15, enter: 28, cr: 28,
  leftctrl: 29, ctrl: 29, control: 29,
  leftshift: 42, shift: 42,
  leftalt: 56, alt: 56,
  space: 57,
  f1: 59, f2: 60, f3: 61, f4: 62, f5: 63, f6: 64,
  f7: 65, f8: 66, f9: 67, f10: 68,
  f11: 87, f12: 88,
  rightctrl: 97,
  home: 102, up: 103, pageup: 104, left: 105, right: 106,
  end: 107, down: 108, pagedown: 109, insert: 110, delete: 111,
  numlock: 69, scrolllock: 70, sysrq: 99, pause: 119,
  leftmeta: 125, super: 125, meta: 125, win: 125, cmd: 125,
  rightmeta: 126, menu: 139,
};

// teclas de função: F1..F12 (o ydotool e o xdotool usam nomes proprios)
const TECLAS_F = /^f([1-9]|1[0-2])$/i;

// letras e digitos: keycode do kernel (linux/input-event-codes.h).
// A letra MINUSCULA usa o mesmo keycode da maiuscula — quem faz a diferenca
// e o Shift. Sem este mapa, "ctrl+c" nao tinha keycode e o atalho falhava.
const KEYCODES_LETRAS = {
  a: 30, b: 48, c: 46, d: 32, e: 18, f: 33, g: 34, h: 35, i: 23, j: 36,
  k: 37, l: 38, m: 50, n: 49, o: 24, p: 25, q: 16, r: 19, s: 31, t: 20,
  u: 22, v: 47, w: 17, x: 45, y: 21, z: 44,
  "0": 11, "1": 2, "2": 3, "3": 4, "4": 5, "5": 6, "6": 7, "7": 8, "8": 9, "9": 10,
};

// nome canonico de uma tecla
function normalizarTecla(t) {
  const s = String(t == null ? "" : t).toLowerCase().trim().replace(/[\s-]+/g, "_");
  if (!s) throw new Error("Tecla vazia");
  if (TECLAS_ESPECIAIS[s]) return TECLAS_ESPECIAIS[s];
  if (TECLAS_F.test(s)) return s.toLowerCase();
  if (/^f\d{1,2}$/.test(s)) {
    const n = Number(s.slice(1));
    if (n >= 1 && n <= 12) return "f" + n;
  }
  // caractere único = a própria tecla
  if ([...s].length === 1) return s;
  throw new Error(
    'Tecla desconhecida: "' + t + '" — use enter, tab, backspace, delete, escape, ' +
      "space, shift, ctrl, alt, super, up, down, left, right, home, end, " +
      "pageup, pagedown, insert, f1..f12 ou um caractere único"
  );
}

// nome de tecla -> keycode do kernel (ydotool)
function keycodeLinux(nome) {
  // o mapa vem PRIMEIRO: F11=87 e F12=88 nao seguem a formula 58+N
  // (que so vale ate F10 — F11 daria 69 = KEY_NUMLOCK)
  const c = KEYCODES_LINUX[nome];
  if (c) return c;
  if (TECLAS_F.test(nome)) return 58 + Number(nome.slice(1));
  const letra = KEYCODES_LETRAS[nome];
  if (letra !== undefined) return letra;
  throw new Error('Tecla sem keycode no Linux: "' + nome + '"');
}

// nome de tecla -> nome de tecla do xdotool (type/key)
function nomeXdotool(nome) {
  const mapa = {
    enter: "Return", return: "Return", cr: "Return",
    tab: "Tab", backspace: "BackSpace", delete: "Delete", del: "Delete",
    escape: "Escape", esc: "Escape", space: "space",
    shift: "shift", ctrl: "ctrl", control: "ctrl", alt: "alt",
    altgr: "ISO_Level3_Shift", super: "super", meta: "super",
    win: "super", cmd: "super",
    up: "Up", down: "Down", left: "Left", right: "Right",
    home: "Home", end: "End", pageup: "Prior", pagedown: "Next",
    insert: "Insert", capslock: "Caps_Lock", menu: "Menu", pause: "Pause",
    printscreen: "Print", scrolllock: "Scroll_Lock", numlock: "Num_Lock",
  };
  if (mapa[nome]) return mapa[nome];
  if (TECLAS_F.test(nome)) return nome.toUpperCase();
  return nome;
}

// nome de tecla -> Virtual Key do Windows (user32)
const VK_WINDOWS = {
  enter: 0x0D, return: 0x0D, cr: 0x0D,
  tab: 0x09, backspace: 0x08, delete: 0x2E, del: 0x2E,
  escape: 0x1B, esc: 0x1B, space: 0x20,
  shift: 0x10, ctrl: 0x11, control: 0x11, alt: 0x12,
  altgr: 0x12, super: 0x5B, meta: 0x5B, win: 0x5B, cmd: 0x5B,
  up: 0x26, down: 0x28, left: 0x25, right: 0x27,
  home: 0x24, end: 0x23, pageup: 0x21, pagedown: 0x22, insert: 0x2D,
  printscreen: 0x2C, scrolllock: 0x91, numlock: 0x90, pause: 0x13,
  capslock: 0x14, menu: 0x5D,
};
const VK_F = { f1: 0x70, f2: 0x71, f3: 0x72, f4: 0x73, f5: 0x74, f6: 0x75, f7: 0x76, f8: 0x77, f9: 0x78, f10: 0x79, f11: 0x7A, f12: 0x7B };

// VK de letras (A-Z = 0x41..0x5A) e digitos (0-9 = 0x30..0x39).
// Sem este mapa, "ctrl+c" no Windows era impossivel: vkWindows("c") lancava.
const VK_LETRAS = {
  a: 0x41, b: 0x42, c: 0x43, d: 0x44, e: 0x45, f: 0x46, g: 0x47, h: 0x48,
  i: 0x49, j: 0x4A, k: 0x4B, l: 0x4C, m: 0x4D, n: 0x4E, o: 0x4F, p: 0x50,
  q: 0x51, r: 0x52, s: 0x53, t: 0x54, u: 0x55, v: 0x56, w: 0x57, x: 0x58,
  y: 0x59, z: 0x5A,
  "0": 0x30, "1": 0x31, "2": 0x32, "3": 0x33, "4": 0x34,
  "5": 0x35, "6": 0x36, "7": 0x37, "8": 0x38, "9": 0x39,
};

function vkWindows(nome) {
  if (VK_F[nome]) return VK_F[nome];
  const v = VK_WINDOWS[nome];
  if (v) return v;
  const letra = VK_LETRAS[nome];
  if (letra !== undefined) return letra;
  throw new Error('Tecla sem VK no Windows: "' + nome + '"');
}

// separa "ctrl+c" em ["ctrl","c"], "Ctrl+Shift+T" em ["ctrl","shift","t"]
function parseAtalho(spec) {
  const partes = String(spec == null ? "" : spec)
    .split("+")
    .map((p) => p.trim())
    .filter(Boolean);
  if (!partes.length) throw new Error("Atalho vazio");
  const teclas = partes.map(normalizarTecla);
  // a última é a tecla principal; as demais são modificadores
  const modificadores = teclas.slice(0, -1);
  const principal = teclas[teclas.length - 1];
  const modsValidos = ["ctrl", "shift", "alt", "altgr", "super"];
  for (const m of modificadores) {
    if (!modsValidos.includes(m))
      throw new Error('Modificador inválido: "' + m + '" — use ctrl, shift, alt, altgr ou super');
  }
  return { modificadores: modificadores, principal: principal };
}

// ---------------------------------------------------------------- Linux
async function tecladoLinuxType(texto) {
  const erros = [];
  const wayland = ehSessaoWayland();

  // 1) ydotool: funciona em Wayland (uinput) e em X11
  const y = await executarBin("ydotool", ["type", "--", texto], 20000);
  if (y.code === 0) return { ok: true, ferramenta: "ydotool", caracteres: texto.length };
  erros.push(y.faltaBinario ? "ydotool não instalado" : "ydotool: " + (y.stderr || "").trim().split("\n")[0].slice(0, 80));

  // 2) wtype: wlroots, digita texto direto (Wayland)
  const w = await executarBin("wtype", ["--", texto], 15000);
  if (w.code === 0) return { ok: true, ferramenta: "wtype", caracteres: texto.length };
  erros.push(w.faltaBinario ? "wtype não instalado" : "wtype: " + (w.stderr || "").trim().split("\n")[0].slice(0, 80));

  // 3) xdotool: X11
  const x = await executarBin("xdotool", ["type", "--clearmodifiers", "--", texto], 20000);
  if (x.code === 0) return { ok: true, ferramenta: "xdotool", caracteres: texto.length };
  erros.push(x.faltaBinario ? "xdotool não instalado" : "xdotool: " + (x.stderr || "").trim().split("\n")[0].slice(0, 80));

  return { ok: false, erros: erros };
}

async function tecladoLinuxKey(atalho) {
  const erros = [];
  const { modificadores, principal } = parseAtalho(atalho);
  const wayland = ehSessaoWayland();

  // ydotool: keycodes, com :1 = pressionado e :0 = solto
  const seq = [];
  for (const m of modificadores) seq.push(keycodeLinux(m) + ":1");
  seq.push(keycodeLinux(principal) + ":1");
  seq.push(keycodeLinux(principal) + ":0");
  for (const m of modificadores.slice().reverse()) seq.push(keycodeLinux(m) + ":0");
  const y = await executarBin("ydotool", ["key"].concat(seq), 15000);
  if (y.code === 0)
    return { ok: true, ferramenta: "ydotool", atalho: modificadores.concat([principal]).join("+") };
  erros.push(y.faltaBinario ? "ydotool não instalado" : "ydotool: " + (y.stderr || "").trim().split("\n")[0].slice(0, 80));

  // xdotool: key --clearmodifiers ctrl+c
  const xargs = ["key", "--clearmodifiers"];
  for (const m of modificadores) xargs.push(nomeXdotool(m));
  xargs.push(nomeXdotool(principal));
  const x = await executarBin("xdotool", xargs, 15000);
  if (x.code === 0)
    return { ok: true, ferramenta: "xdotool", atalho: modificadores.concat([principal]).join("+") };
  erros.push(x.faltaBinario ? "xdotool não instalado" : "xdotool: " + (x.stderr || "").trim().split("\n")[0].slice(0, 80));

  return { ok: false, erros: erros };
}

// ---------------------------------------------------------------- Windows
// SendInput:unicode digita qualquer caractere (inclusive acento e emoji);
// SendInput:vk dispara teclas de verdade (Ctrl+C, Enter, F5...).
const PS_TECLADO = [
  "param([string]$Modo,[string]$Texto,[string]$Atalho,[string]$VK,[string]$Mods)",
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -AssemblyName System.Windows.Forms",
  "$src = @'",
  "using System;",
  "using System.Text;",
  "using System.Runtime.InteropServices;",
  "public class PonteTeclado {",
  "  [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public InputUnion U; }",
  "  [StructLayout(LayoutKind.Explicit)] public struct InputUnion {",
  "    [FieldOffset(0)] public KEYBDINPUT ki;",
  "    [FieldOffset(0)] public MOUSEINPUT mi;",
  "    [FieldOffset(0)] public HARDWAREINPUT hi;",
  "  }",
  "  [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }",
  "  [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }",
  "  [StructLayout(LayoutKind.Sequential)] public struct HARDWAREINPUT { public uint uMsg; public ushort wParamL; public ushort wParamH; }",
  "  [DllImport(\"user32.dll\", SetLastError = true)] public static extern uint SendInput(uint n, INPUT[] p, int cb);",
  "  public const uint KEYEVENTF_KEYUP = 0x0002;",
  "  public const uint KEYEVENTF_UNICODE = 0x0004;",
  "}",
  "'@",
  "Add-Type -TypeDefinition $src",
  "function Tecla-Down($vk) {",
  "  $i = New-Object PonteTeclado+INPUT",
  "  $i.type = 1",
  "  $i.U.ki.wVk = [uint16]$vk",
  "  $i.U.ki.wScan = 0",
  "  $i.U.ki.dwFlags = 0",
  "  $i.U.ki.time = 0",
  "  $i.U.ki.dwExtraInfo = [IntPtr]::Zero",
  "  [void][PonteTeclado]::SendInput(1, @($i), [System.Runtime.InteropServices.Marshal]::SizeOf([type]([PonteTeclado+INPUT])))",
  "}",
  "function Tecla-Up($vk) {",
  "  $i = New-Object PonteTeclado+INPUT",
  "  $i.type = 1",
  "  $i.U.ki.wVk = [uint16]$vk",
  "  $i.U.ki.wScan = 0",
  "  $i.U.ki.dwFlags = [PonteTeclado]::KEYEVENTF_KEYUP",
  "  $i.U.ki.time = 0",
  "  $i.U.ki.dwExtraInfo = [IntPtr]::Zero",
  "  [void][PonteTeclado]::SendInput(1, @($i), [System.Runtime.InteropServices.Marshal]::SizeOf([type]([PonteTeclado+INPUT])))",
  "}",
  "function Char-Unicode($ch) {",
  "  $i = New-Object PonteTeclado+INPUT",
  "  $i.type = 1",
  "  $i.U.ki.wVk = 0",
  "  $i.U.ki.wScan = [uint16][char]$ch",
  "  $i.U.ki.dwFlags = [PonteTeclado]::KEYEVENTF_UNICODE",
  "  $i.U.ki.time = 0",
  "  $i.U.ki.dwExtraInfo = [IntPtr]::Zero",
  "  [void][PonteTeclado]::SendInput(1, @($i), [System.Runtime.InteropServices.Marshal]::SizeOf([type]([PonteTeclado+INPUT])))",
  "  $j = New-Object PonteTeclado+INPUT",
  "  $j.type = 1",
  "  $j.U.ki.wVk = 0",
  "  $j.U.ki.wScan = [uint16][char]$ch",
  "  $j.U.ki.dwFlags = ([PonteTeclado]::KEYEVENTF_UNICODE -bor [PonteTeclado]::KEYEVENTF_KEYUP)",
  "  $j.U.ki.time = 0",
  "  $j.U.ki.dwExtraInfo = [IntPtr]::Zero",
  "  [void][PonteTeclado]::SendInput(1, @($j), [System.Runtime.InteropServices.Marshal]::SizeOf([type]([PonteTeclado+INPUT])))",
  "}",
  "if ($Modo -eq 'type') {",
  "  foreach ($ch in $Texto.ToCharArray()) {",
  "    Char-Unicode $ch",
  "    Start-Sleep -Milliseconds 8",
  "  }",
  "  exit 0",
  "}",
  "$mods = @()",
  "if ($Mods -ne '') { $mods = $Mods -split ',' }",
  "$vk = [int]$VK",
  "foreach ($m in $mods) {",
  "  if ($m -eq 'ctrl') { Tecla-Down 0x11 }",
  "  elseif ($m -eq 'shift') { Tecla-Down 0x10 }",
  "  elseif ($m -eq 'alt') { Tecla-Down 0x12 }",
  "  elseif ($m -eq 'super') { Tecla-Down 0x5B }",
  "}",
  "Tecla-Down $vk",
  "Start-Sleep -Milliseconds 20",
  "Tecla-Up $vk",
  "if ($mods -contains 'super') { Tecla-Up 0x5B }",
  "if ($mods -contains 'alt') { Tecla-Up 0x12 }",
  "if ($mods -contains 'shift') { Tecla-Up 0x10 }",
  "if ($mods -contains 'ctrl') { Tecla-Up 0x11 }",
  "",
].join("\n");

async function tecladoWindowsType(texto) {
  const ps1 = caminhoTemp("teclado.ps1");
  try {
    fs.writeFileSync(ps1, PS_TECLADO, "utf8");
    const r = await executarPowershell(ps1, ["-Modo", "type", "-Texto", texto], 60000);
    if (!r.ok) {
      const msg = (r.stderr || r.stdout || "falhou").trim().split("\n")[0].slice(0, 140);
      return { ok: false, erros: ["PowerShell/SendInput: " + msg] };
    }
    return { ok: true, ferramenta: "powershell/SendInput", caracteres: texto.length };
  } catch (e) {
    return { ok: false, erros: ["falha ao rodar PowerShell: " + (e && e.message ? e.message : String(e))] };
  } finally {
    try {
      fs.unlinkSync(ps1);
    } catch (_) {}
  }
}

async function tecladoWindowsKey(atalho) {
  const { modificadores, principal } = parseAtalho(atalho);
  const ps1 = caminhoTemp("teclado.ps1");
  try {
    fs.writeFileSync(ps1, PS_TECLADO, "utf8");
    const modsWin = { ctrl: "ctrl", shift: "shift", alt: "alt", altgr: "alt", super: "super" };
    const mods = modificadores.map((m) => modsWin[m]).join(",");
    const r = await executarPowershell(
      ps1,
      ["-Modo", "key", "-VK", String(vkWindows(principal)), "-Mods", mods],
      40000
    );
    if (!r.ok) {
      const msg = (r.stderr || r.stdout || "falhou").trim().split("\n")[0].slice(0, 140);
      return { ok: false, erros: ["PowerShell/SendInput: " + msg] };
    }
    return { ok: true, ferramenta: "powershell/SendInput", atalho: modificadores.concat([principal]).join("+") };
  } catch (e) {
    return { ok: false, erros: ["falha ao rodar PowerShell: " + (e && e.message ? e.message : String(e))] };
  } finally {
    try {
      fs.unlinkSync(ps1);
    } catch (_) {}
  }
}

// ---------------------------------------------------------------- Termux
async function tecladoTermuxType(texto) {
  // `input text` nao aceita espacos como argumento separado: usa %s
  const escapado = texto.replace(/ /g, "%s");
  const r = await executarBin("input", ["text", escapado], 30000);
  if (r.code === 0) return { ok: true, ferramenta: "input text", caracteres: texto.length };
  return { ok: false, erros: ["input text falhou: " + (r.stderr || "").trim().split("\n")[0].slice(0, 80)] };
}

async function tecladoTermuxKey(atalho) {
  const { modificadores, principal } = parseAtalho(atalho);
  // keyevent do Android: KEYCODE_ENTER=66, TAB=61, DEL=67, ESCAPE=111,
  // DPAD_UP=19, DOWN=20, LEFT=21, RIGHT=22
  const codigos = {
    enter: 66, return: 66, tab: 61, backspace: 67, delete: 67,
    escape: 111, esc: 111, space: 62,
    up: 19, down: 20, left: 21, right: 22,
    home: 122, end: 123, pageup: 92, pagedown: 93,
  };
  const meta = {
    ctrl: 113, // KEYCODE_CTRL_LEFT
    shift: 59, // KEYCODE_SHIFT_LEFT
    alt: 57, // KEYCODE_ALT_LEFT
    altgr: 113, // KEYCODE_CTRL_LEFT (AltGr = Ctrl+Alt no Android)
    super: 117, // KEYCODE_META_LEFT
  };
  let principalCodigo = codigos[principal];
  if (principalCodigo === undefined) {
    // caractere: no Android, digita via `input text`
    const r = await executarBin("input", ["text", principal.replace(/ /g, "%s")], 15000);
    return r.code === 0
      ? { ok: true, ferramenta: "input text", atalho: principal }
      : { ok: false, erros: ["input text falhou"] };
  }
  // "input keyevent" faz press+release de CADA tecla: o modificador ja foi
  // solto quando a tecla principal entra, entao ctrl+c nao virava ctrl+c.
  // "input keycombination" pressiona todas juntas — e o jeito certo.
  const combo = modificadores.map((m) => meta[m]).concat([principalCodigo]);
  const r = await executarBin("input", ["keycombination"].concat(combo.map(String)), 15000);
  if (r.code === 0)
    return { ok: true, ferramenta: "input keycombination", atalho: modificadores.concat([principal]).join("+") };
  return {
    ok: false,
    erros: ["input keycombination falhou: " + (r.stderr || "").trim().split("\n")[0].slice(0, 80)],
  };
}

// ---------------------------------------------------------------- buffer de linha
// A trava anticatástrofe olha o TEXTO. Sem buffer, a IA burlaria digitando
// "rm -rf" (inofensivo sozinho), depois "/", depois Enter — cada parte
// passaria, mas a LINHA COMPLETA e destrutiva. O buffer modela a linha do
// prompt e o Enter valida a linha inteira, como um terminal de verdade.
//
// O buffer e um MODELO do prompt, nao a verdade: o shell expande (~, $VAR,
// globs, TAB). Por isso o que a IA digita passa pela trava SEMPRE, e o que
// ela cola (ctrl+v) e bloqueado — colar e o bypass classico.

// teto: o buffer nao cresce sem limite (DoS de memoria/payload)
const TECLADO_MAX_BUFFER = 4000;

// atalhos que fecham janela / reiniciam / apagam — nao sao "digitar", sao
// "destruir o estado do usuario". Bloqueados mesmo com o modo ligado.
const ATALHOS_BLOQUEADOS = {
  "alt+f4": "fecha a janela (perde trabalho nao salvo)",
  "ctrl+alt+delete": "reinicia a maquina / abre o gerenciador de tarefa",
  "ctrl+shift+delete": "apaga dados do sistema",
  "super+r": "reinicia o desktop",
  "super+q": "encerra a sessao",
  "super+l": "trava a tela",
  "ctrl+w": "fecha a aba",
};

// ---- v1.18.0: o buffer virou um MODELO do prompt ----------------------
// Antes era uma string só: a posicao do cursor nao existia, entao
// "home"/"end"/"left"/"right" dessincronizavam o modelo (a IA inseria
// texto no inicio da linha e a trava validava a string errada).
// Agora sao dois ponteiros: texto e cursor.
let bufferLinha = "";
let bufferCursor = 0; // posicao do cursor dentro do buffer

// devolve o texto da linha atual (o que o Enter vai executar)
function linhaAtual() {
  return bufferLinha.replace(/\s+$/, "");
}

// o texto ATE o cursor (o que o shell vai ler se o Enter for apertado
// agora com o cursor no meio da linha)
function textoAteOCursor() {
  return bufferLinha.slice(0, bufferCursor);
}

// um Enter limpa a linha (o comando foi executado)
function bufferAcumula(texto) {
  const partes = String(texto == null ? "" : texto).split("\n");
  // a ultima parte e a linha VIVA (a anterior foi executada pelo \n)
  const ultima = partes[partes.length - 1];
  if (partes.length > 1) {
    // houve \n: a linha anterior foi executada — o buffer vira so a ultima
    bufferLinha = ultima;
    bufferCursor = bufferLinha.length;
  } else {
    bufferLinha = bufferLinha.slice(0, bufferCursor) + ultima + bufferLinha.slice(bufferCursor);
    bufferCursor += ultima.length;
  }
  if (bufferLinha.length > TECLADO_MAX_BUFFER) {
    bufferLinha = bufferLinha.slice(-TECLADO_MAX_BUFFER);
    bufferCursor = bufferLinha.length;
  }
}

// move o cursor (home/end/left/right) mantendo o modelo fiel
function bufferMoveCursor(tecla) {
  if (tecla === "home") bufferCursor = 0;
  else if (tecla === "end") bufferCursor = bufferLinha.length;
  else if (tecla === "left") bufferCursor = Math.max(0, bufferCursor - 1);
  else if (tecla === "right") bufferCursor = Math.min(bufferLinha.length, bufferCursor + 1);
}

// o TAB completa o comando: o texto real NAO e conhecido (o shell
// expande). Por isso o TAB nao pode ser usado para completar uma linha
// perigosa — o agente valida a linha ANTES de completar, e a linha
// completa nunca e reavaliada. Bloqueado por seguranca.
function bufferLimpa() {
  bufferLinha = "";
  bufferCursor = 0;
}

// valida uma linha do prompt contra a trava. devolve o motivo do bloqueio
// ou null se a linha pode ser executada.
function validarLinhaDigitada(linha) {
  if (!linha || !linha.trim()) return null;
  return dangerCheck(linha, { home: cfg.home, cwd: cfg.home });
}

// ---------------------------------------------------------------- ação
async function executarTeclado(op, opts) {
  const plataforma = process.platform;

  // ---- TRAVA DE SEGURANÇA ----
  // Digitar "rm -rf /" num terminal é tão destrutivo quanto executar. O
  // texto passa pelo MESMO dangerCheck do run_command, e a ação exige o
  // modo habilitado (cfg.run) — a escalada é física, digitada pelo
  // usuário no terminal dele.
  if (!cfg.run)
    throw new Error(
      "Teclado DESLIGADO. No terminal do agente: Ctrl+C e religue com " +
        "npx ponte-local start --allow-run --save (supervisionado, pede s/N a cada tecla) " +
        "ou --auto --save (autônomo, com a trava anticatástrofe ativa)"
    );

  if (op === "type") {
    const texto = String(opts.text == null ? "" : opts.text);
    if (!texto) throw new Error("Texto vazio — use {\"text\":\"o que digitar\"}");
    if (texto.length > 4000) throw new Error("Texto longo demais (" + texto.length + " caracteres, máximo 4000)");
    // TAB completa o comando no shell: o buffer nao reflete a expansao,
    // entao a trava nao conseguiria ver o comando real. Digite o texto sem
    // TAB e use keyboard_key {"key":"tab"} (que valida a linha antes).
    if (texto.includes("\t"))
      throw new Error(
        "TAB dentro do texto e recusado: no shell ele COMPLETA o comando e a " +
          "trava nao veria o resultado. Digite sem TAB e use " +
          "keyboard_key {\"key\":\"tab\"}."
      );
    // TRAVA: valida CADA LINHA do texto, considerando o que ja estava no
    // buffer. Um "\n" no meio do texto e um Enter no terminal — entao a
    // linha seguinte e validada como linha nova (o "\n" fecha a anterior).
    const partes = texto.split("\n");
    let acumulado = bufferLinha;
    for (const parte of partes) {
      const perigo = validarLinhaDigitada(acumulado + parte);
      if (perigo)
        throw new Error(
          "Digitação BLOQUEADA pela trava anticatástrofe (" + perigo + "). " +
            "O mesmo texto que o run_command recusaria é recusado aqui: digitar " +
            "'rm -rf /' num terminal é tão destrutivo quanto executar. " +
            "Linha: \"" + (acumulado + parte).slice(0, 120) + "\""
        );
      acumulado = "";
    }
  } else {
    // atalho: valida o formato (e a tecla)
    const { modificadores, principal } = parseAtalho(opts.key);
    const atalho = modificadores.concat([principal]).join("+");

    // ---- ATALHOS DESTRUTIVOS ----
    if (ATALHOS_BLOQUEADOS[atalho])
      throw new Error(
        "Atalho BLOQUEADO (" + atalho + "): " + ATALHOS_BLOQUEADOS[atalho] +
          ". Use uma ação menos destrutiva."
      );

    // ---- COLAR (ctrl+v) ----
    // O conteudo colado nao passa pelo buffer nem pela trava: e o bypass
    // classico (a IA monta "rm -rf /" num arquivo, copia e cola). A IA tem
    // que DIGITAR o texto — e o texto digitado passa pela trava.
    if (principal === "v" && modificadores.includes("ctrl"))
      throw new Error(
        "Colar (ctrl+v) é BLOQUEADO: o conteúdo colado não passa pela trava " +
          "anticatástrofe. Use keyboard_type para digitar o texto."
      );

    // ---- COLAR (shift+insert e o atalho padrao do Windows e do X11) ----
    // v1.18.0: o bloqueio era so por "ctrl+v" — shift+insert colava igual
    if (principal === "insert" || (principal === "v" && modificadores.includes("shift") && !modificadores.includes("ctrl")))
      throw new Error(
        "Colar (shift+insert) é BLOQUEADO: o conteúdo colado não passa pela " +
          "trava anticatástrofe. Use keyboard_type para digitar o texto."
      );
    // ---- ENTER (com ou sem modificador) ----
    // A linha acumulada e o que o Enter vai executar. Qualquer enter conta
    // (shift+enter tambem executa em varios terminais).
    // v1.18.0: o TAB nao e mais permitido — no shell ele COMPLETA o
    // comando e a trava nunca veria o resultado (o Enter validaria o
    // buffer antigo, nao a linha expandida).
    if (principal === "tab")
      throw new Error(
        "TAB é BLOQUEADO: no shell ele completa o comando e a trava não " +
          "veria o resultado da completion. Digite o caminho completo."
      );
    const completaPrompt = principal === "enter";
    if (completaPrompt) {
      // o Enter executa a LINHA INTEIRA (com o cursor no meio, o shell
      // le a linha toda) — entao a trava valida a linha completa. O cursor
      // modelado serve para o buffer refletir onde o texto foi inserido.
      const linha = linhaAtual();
      const perigo = validarLinhaDigitada(linha);
      if (perigo)
        throw new Error(
          (principal === "enter" ? "Enter" : "TAB") +
            " BLOQUEADO pela trava anticatástrofe: a linha digitada é " +
            "catastrófica (" + perigo + "). Linha: \"" + linha.slice(0, 120) + "\". " +
            "A tecla que a executaria foi recusada."
        );
    }
  }

  // ---- MODO SUPERVISIONADO: o usuario aprova CADA digitacao ----
  // A mensagem de "teclado desligado" promete s/N no supervisionado — aqui
  // a promessa e cumprida de verdade (o run_command tambem pede).
  if (cfg.run && !cfg.auto) {
    const descricao =
      op === "type"
        ? "digitar " + JSON.stringify(String(opts.text || "").slice(0, 120))
        : "pressionar " + String(opts.key || "");
    console.log("");
    console.log("╔═══════════════════════════════════════════════════════╗");
    console.log("║  PEDIDO DE TECLADO — MODO SUPERVISIONADO              ║");
    console.log("╚═══════════════════════════════════════════════════════╝");
    console.log("  Ação: " + descricao);
    const resposta = await askYesNo(60);
    if (!["s", "sim", "y", "yes"].includes(resposta)) {
      audit({ action: "keyboard_" + op, resumo: "REJEITADO: " + descricao });
      throw new Error(
        "Você rejeitou a digitação no terminal (resposta: " + (resposta || "vazia") + ")"
      );
    }
  }

  let r;
  if (op === "type") {
    const texto = String(opts.text == null ? "" : opts.text);
    if (plataforma === "linux") r = await tecladoLinuxType(texto);
    else if (plataforma === "win32") r = await tecladoWindowsType(texto);
    else if (plataforma === "android" || process.env.TERMUX_VERSION) r = await tecladoTermuxType(texto);
    else throw new Error("Teclado não suportado nesta plataforma: " + plataforma);
  } else {
    const atalho = String(opts.key == null ? "" : opts.key);
    if (plataforma === "linux") r = await tecladoLinuxKey(atalho);
    else if (plataforma === "win32") r = await tecladoWindowsKey(atalho);
    else if (plataforma === "android" || process.env.TERMUX_VERSION) r = await tecladoTermuxKey(atalho);
    else throw new Error("Teclado não suportado nesta plataforma: " + plataforma);
  }

  if (!r.ok) {
    throw new Error(
      "Não consegui " + (op === "type" ? "digitar" : "disparar o atalho") + ". Tentativas: " +
        (r.erros || []).join(" | ") +
        " — no Linux instale: ydotool (Wayland) ou xdotool (X11); no Windows não é preciso nada; no Termux use o pacote termux-api"
    );
  }
  // auditoria: o que foi digitado fica no log (como o run_command)
  audit({
    action: "keyboard_" + op,
    resumo: op === "type" ? String(opts.text || "").slice(0, 200) : String(opts.key || ""),
    ferramenta: r.ferramenta || null,
  });

  // buffer de linha: o que foi digitado alimenta a trava do próximo Enter
  if (op === "type") {
    bufferAcumula(String(opts.text == null ? "" : opts.text));
  } else {
    const { modificadores, principal } = parseAtalho(opts.key);
    // Enter (sem modificador) executa a linha: a trava já validou antes.
    // Enter COM modificador (shift+enter) tambem executa em varios terminais
    // — por isso ele tambem limpa a linha depois de validado.
    if (principal === "enter") bufferLimpa();
    // backspace remove o caractere ANTES do cursor; delete (avanco) remove
    // o DEPOIS — o modelo continua fiel ao prompt
    else if (principal === "backspace") {
      if (bufferCursor > 0) {
        bufferLinha = bufferLinha.slice(0, bufferCursor - 1) + bufferLinha.slice(bufferCursor);
        bufferCursor--;
      }
    } else if (principal === "delete") {
      if (bufferCursor < bufferLinha.length)
        bufferLinha = bufferLinha.slice(0, bufferCursor) + bufferLinha.slice(bufferCursor + 1);
    } else if (["home", "end", "left", "right"].includes(principal)) {
      // v1.18.0: sem isso o cursor real e o modelo divergiam (a IA
      // inseria texto no inicio da linha e a trava validava a string errada)
      bufferMoveCursor(principal);
    }
  }

  const resp = Object.assign({ acao: op, plataforma: plataforma }, r);
  if (!resp.aviso) {
    const aviso = avisoSessao(r.ferramenta);
    if (aviso) resp.aviso = aviso;
  }
  resp.linhaAtual = linhaAtual().slice(0, 200);
  return resp;
}

// v1.18.0: screenshot e mouse tambem entram no log de auditoria. Antes a
// IA podia capturar a tela do usuario (senha do banco, email aberto) e
// clicar em qualquer coisa sem NENHUM rastro em ponte-log.jsonl.
function auditarTelaMouse(acao, detalhe) {
  try {
    audit({ action: acao, resumo: detalhe });
  } catch (_) {
    /* a auditoria nunca derruba a acao */
  }
}

// v1.20.3: erro legível quando o caminho não existe (o Node devolvia
// "ENOENT: no such file or directory, stat '...'" cru, confuso para a IA)
function statSeguro(rp, rotulo) {
  try {
    return fs.statSync(rp);
  } catch (e) {
    if (e && e.code === "ENOENT") throw new Error((rotulo || "O caminho") + " não existe: " + rp);
    if (e && e.code === "EACCES") throw new Error("Sem permissão para acessar: " + rp);
    if (e && e.code === "ENOTDIR") throw new Error("Um dos componentes do caminho não é uma pasta: " + rp);
    throw new Error("Falha ao acessar " + (rotulo || "o caminho") + " (" + rp + "): " + (e && e.message ? e.message : e));
  }
}

// ---------------------------------------------------------------- ações (whitelist fixa)
const ACTIONS = {
  ping: async () => {
    const cpus = os.cpus();
    return {
      agente: "ponte-agent/" + VERSION,
      modo: !cfg.run
        ? "arquivos apenas (run_command desligado)"
        : cfg.auto
          ? "autônomo (run_command SEM confirmação · trava anticatástrofe ativa)"
          : cfg.godMode
            ? "modo deus (run_command SEM confirmação · trava anticatástrofe ativa)"
            : "supervisionado (run_command ATIVO)",
      usuario: os.userInfo().username,
      maquina: os.hostname(),
      plataforma: os.platform() + " " + os.arch() + " · " + os.release(),
      home: cfg.home,
      node: process.version,
      cpus: cpus.length + "x " + (cpus[0] ? cpus[0].model.trim().split("@")[0].trim().slice(0, 40) : "?"),
      ramTotalGB: +(os.totalmem() / 2 ** 30).toFixed(2),
      ramLivreGB: +(os.freemem() / 2 ** 30).toFixed(1),
      escopo: "somente " + cfg.home + " (pastas sensíveis bloqueadas)",
      modoDeus: !!cfg.godMode,
      godModeDeclined: !!cfg.godModeDeclined,
      skill: versaoPacoteSkill() || "ainda não baixada",
    };
  },

  list: async (args) => {
    const rp = assertAllowed(args.path || cfg.home);
    if (!statSeguro(rp, "A pasta").isDirectory()) throw new Error("Não é uma pasta: " + rp);
    const total = fs.readdirSync(rp).length;
    const names = fs.readdirSync(rp).filter((n) => !BLOCKED_DIRS.has(n)).slice(0, 4000);
    const all = [];
    for (const name of names) {
      let s;
      try {
        s = fs.statSync(path.join(rp, name));
      } catch (_) {
        continue;
      }
      all.push({ nome: name, pasta: s.isDirectory(), bytes: s.size, mtime: s.mtime.toISOString() });
    }
    all.sort((a, b) => (a.pasta !== b.pasta ? (a.pasta ? -1 : 1) : a.nome.localeCompare(b.nome, "pt-BR")));
    const offset = Math.max(0, args.offset | 0);
    const limit = Math.min(2000, Math.max(1, args.limit || 400));
    const entries = all.slice(offset, offset + limit);
    return { path: rp, total, visiveis: entries.length, entradas: entries };
  },

  read_text: async (args) => {
    if (!args.path) throw new Error("Falta o caminho");
    const rp = assertAllowed(args.path);
    const s = statSeguro(rp, "O arquivo");
    if (!s.isFile()) throw new Error("Não é um arquivo");
    const MAX_PEDACO = 2 * 1024 * 1024; // 2 MB por chamada — arquivo pode ter QUALQUER tamanho
    const maxBytes = Math.min(MAX_PEDACO, Math.max(1, Number(args.maxBytes) || 200000));
    const offset = Math.max(0, Math.floor(Number(args.offset) || 0));
    const enc = args.encoding ? String(args.encoding) : "auto";
    if (!["auto", "utf-8", "utf-16le", "utf-16be", "windows-1252", "latin1"].includes(enc))
      throw new Error('encoding inválido: "' + enc + '" — use auto, utf-8, utf-16le, utf-16be, windows-1252 ou latin1');
    if (offset >= s.size)
      return { path: rp, bytes: s.size, encoding: enc === "auto" ? null : enc, offset, lidos: 0, caracteres: 0, truncado: false, proximoOffset: null, conteudo: "" };
    if ((enc === "utf-16le" || enc === "utf-16be") && offset % 2 !== 0)
      throw new Error("offset ímpar desalinha utf-16 — siga o proximoOffset devolvido nos pedaços anteriores");
    // binário de verdade? avise com o tipo em vez de cuspir lixo
    if (enc === "auto") {
      const sn = sniffTipo(rp, s.size);
      if (!sn.provavelTexto)
        return {
          path: rp,
          bytes: s.size,
          provavelBinario: true,
          tipo: sn.tipo,
          dica:
            "Não é texto (tipo: " + sn.tipo + "). Use file_info para detalhes, " +
            'read_binary {"path", "offset", "maxBytes"} para ler em base64 por pedaços, ' +
            'ou read_text com encoding forçado se souber que é texto não-utf-8.',
        };
    }
    const fd = fs.openSync(rp, "r");
    try {
      const buf = Buffer.alloc(Math.min(maxBytes, s.size - offset));
      const n = fs.readSync(fd, buf, 0, buf.length, offset);
      const r = decodificarPedaco(buf.subarray(0, n), offset, offset + n < s.size, enc);
      const temMais = offset + r.consumidos < s.size;
      const resp = {
        path: rp,
        bytes: s.size,
        encoding: r.encoding,
        offset,
        lidos: r.consumidos,
        caracteres: r.conteudo.length,
        truncado: temMais,
        proximoOffset: temMais ? offset + r.consumidos : null,
        conteudo: r.conteudo,
      };
      if (temMais)
        resp.dica =
          'Ainda há ' + fmtMB(s.size - offset - r.consumidos) + ' — continue com read_text {"path":"' + rp + '","offset":' + (offset + r.consumidos) + '}';
      if (r.encoding !== "utf-8")
        resp.dica = (resp.dica ? resp.dica + ' · ' : "") + 'arquivo não é utf-8 (' + r.encoding + ') — nos próximos pedaços passe encoding:"' + r.encoding + '" para leitura byte-exata';
      return resp;
    } finally {
      fs.closeSync(fd);
    }
  },

  write_text: async (args) => {
    if (!args.path) throw new Error("Falta o caminho");
    const rp = assertAllowed(args.path);
    const content = String(args.content == null ? "" : args.content);
    if (content.length > 1024 * 1024) throw new Error("Conteúdo maior que 1 MB");
    const existed = fs.existsSync(rp);
    if (existed) {
      // overwrite:true numa PASTA mandaria a subárvore inteira pra lixeira
      // e criaria um arquivo no lugar — recusar sempre (v1.11.0)
      let st = null;
      try { st = fs.statSync(rp); } catch (_) {}
      if (st && st.isDirectory())
        throw new Error("O caminho é uma PASTA — write_text cria arquivo. Escolha outro nome ou remova a pasta manualmente.");
      if (!args.overwrite)
        throw new Error("Já existe. Se quiser substituir, mande overwrite:true (o antigo vai pra lixeira)");
    }
    fs.mkdirSync(path.dirname(rp), { recursive: true });
    if (existed) {
      const { trashName } = trashMove(rp);
      audit({ action: "write_text", resumo: "substituiu " + rp, undo: { kind: "trash", trashName } });
    } else {
      audit({ action: "write_text", resumo: "criou " + rp, undo: { kind: "create", path: rp } });
    }
    fs.writeFileSync(rp, content, "utf8");
    return { path: rp, bytes: Buffer.byteLength(content), substituiu: existed };
  },

  search: async (args) => {
    const rp = assertAllowed(args.path || cfg.home);
    const query = String(args.query == null ? "" : args.query).toLowerCase();
    if (!query) throw new Error("Busca vazia");
    const mode = args.mode === "content" ? "content" : "name";
    const max = Math.min(500, args.max || (mode === "name" ? 300 : 200));
    const hits = [];
    let scanned = 0;
    walk(rp, { timeCapMs: 20000, maxDepth: 12 }, (full) => {
      scanned++;
      if (hits.length >= max) return;
      let s;
      try {
        s = fs.statSync(full);
      } catch (_) {
        return;
      }
      if (mode === "name") {
        if (full.toLowerCase().includes(query)) hits.push({ path: full, bytes: s.size });
      } else {
        if (s.size > 2 * 1024 * 1024 || s.size === 0) return;
        if (looksBinary(full)) return;
        let text;
        try {
          text = fs.readFileSync(full, "utf8");
        } catch (_) {
          return;
        }
        const lines = text.split("\n");
        for (let i = 0; i < lines.length && hits.length < max; i++) {
          if (lines[i].toLowerCase().includes(query))
            hits.push({ path: full, linha: i + 1, trecho: lines[i].trim().slice(0, 200) });
        }
      }
    });
    return { modo: mode, busca: args.query, escaneados: scanned, encontrados: hits.length, resultados: hits };
  },

  mkdir: async (args) => {
    if (!args.path) throw new Error("Falta o caminho");
    const rp = assertAllowed(args.path);
    // v1.20.3: erro legível em vez de ENOTDIR cru do Node
    try {
      fs.mkdirSync(rp, { recursive: true });
    } catch (e) {
      if (e && (e.code === "ENOTDIR" || e.code === "EEXIST"))
        throw new Error("Não dá para criar a pasta — já existe um arquivo com esse nome: " + rp);
      if (e && e.code === "EACCES")
        throw new Error("Sem permissão para criar a pasta: " + rp);
      throw new Error("Falha ao criar a pasta (" + rp + "): " + (e && e.message ? e.message : e));
    }
    audit({ action: "mkdir", resumo: rp });
    return { path: rp };
  },

  move: async (args) => {
    if (!args.from || !args.to) throw new Error("Falta origem/destino");
    const from = assertAllowed(args.from);
    const to = assertAllowed(args.to);
    if (!fs.existsSync(from)) throw new Error("Origem não existe: " + from);
    const dest = moveItem(from, to);
    audit({ action: "move", resumo: from + " → " + dest, undo: { kind: "move", from, to: dest } });
    return { de: from, para: dest };
  },

  rename: async (args) => {
    if (!args.path || !args.newName) throw new Error("Falta caminho/nome");
    const rp = assertAllowed(args.path);
    const newName = String(args.newName);
    if (newName.includes("/") || newName.includes("\\") || newName === "." || newName === "..")
      throw new Error("Nome inválido");
    const to = path.join(path.dirname(rp), newName);
    const dest = moveItem(rp, to);
    audit({ action: "rename", resumo: rp + " → " + dest, undo: { kind: "move", from: rp, to: dest } });
    return { de: rp, para: dest };
  },

  "delete": async (args) => {
    const paths = Array.isArray(args.paths) ? args.paths : args.path ? [args.path] : [];
    if (!paths.length) throw new Error("Nada para apagar");
    const home = path.resolve(cfg.home);
    const feitos = [];
    for (const p of paths) {
      const rp = assertAllowed(p);
      if (rp === home) throw new Error("Não apago a home inteira");
      if (!fs.existsSync(rp)) {
        feitos.push({ path: rp, erro: "não existe" });
        continue;
      }
      const { trashName } = trashMove(rp);
      audit({ action: "delete", resumo: rp + " → lixeira", undo: { kind: "trash", trashName } });
      feitos.push({ path: rp, lixeira: trashName });
    }
    return { itens: feitos, nota: "tudo foi para a lixeira do agente — recuperável (restore/undo_last)" };
  },

  restore: async (args) => {
    if (!args.trashName) throw new Error("Falta o trashName");
    const dest = restoreFromTrash(String(args.trashName));
    audit({ action: "restore", resumo: "restaurou " + dest });
    return { restaurado: dest };
  },

  organize_plan: async (args) => {
    if (!args.path) throw new Error("Falta o caminho");
    const rp = assertAllowed(args.path);
    if (!statSeguro(rp, "A pasta").isDirectory()) throw new Error("Não é uma pasta: " + rp);
    const labels = new Set(GROUPS.map((g) => g[0]));
    const plan = [];
    for (const ent of fs.readdirSync(rp, { withFileTypes: true })) {
      if (!ent.isFile() || ent.name.startsWith(".") || labels.has(ent.name)) continue;
      const parts = ent.name.toLowerCase().split(".");
      const group = EXT_TO_GROUP[parts[parts.length - 1]] || "Outros";
      plan.push({ de: path.join(rp, ent.name), para: path.join(rp, group, ent.name), grupo: group });
      if (plan.length >= 3000) break;
    }
    const porGrupo = {};
    for (const item of plan) porGrupo[item.grupo] = (porGrupo[item.grupo] || 0) + 1;
    return { pasta: rp, total: plan.length, porGrupo, plano: plan };
  },

  apply_plan: async (args) => {
    const plan = Array.isArray(args.plan) ? args.plan : [];
    if (!plan.length) throw new Error("Plano vazio");
    const movidos = [];
    const erros = [];
    const moves = [];
    for (const item of plan) {
      try {
        const from = assertAllowed(item.de);
        const to = assertAllowed(item.para);
        if (from === to || !fs.existsSync(from)) continue;
        const dest = moveItem(from, to);
        moves.push({ from, to: dest });
        movidos.push(dest);
      } catch (e) {
        erros.push({ de: item.de, erro: e.message });
      }
    }
    audit({
      action: "apply_plan",
      resumo: movidos.length + " arquivo(s) movido(s)",
      undo: moves.length ? { kind: "batch", moves } : null,
    });
    return {
      movidos: movidos.length,
      erros: erros.length,
      detalhes: movidos.slice(0, 200),
      listaErros: erros.slice(0, 50),
    };
  },

  undo_last: async () => {
    const lines = caudaLog().reverse(); // só a cauda do log (v1.11.0)
    if (!lines.length) throw new Error("Log vazio — nada para desfazer");
    for (const line of lines) {
      let entry;
      try {
        entry = JSON.parse(line);
      } catch (_) {
        continue;
      }
      const u = entry.undo;
      if (!u) continue;
      if (u.kind === "move") {
        // entrada quebrada não trava o undo pra sempre: pula e tenta a
        // anterior (v1.11.0 — antes lançava erro e TODA chamada futura
        // falhava no mesmo lugar)
        if (!fs.existsSync(u.to)) {
          audit({ action: "undo", erro: "entrada pulada (alvo sumiu): " + entry.resumo });
          continue;
        }
        // v1.18.0: valida o ESCOPO dos dois lados. O log e protegido para
        // as acoes de arquivo, mas o run_command escreve nele — sem isso,
        // a IA forjava uma entrada no log e trazia um arquivo de FORA do
        // escopo para dentro (e lia o conteudo).
        try {
          assertAllowed(u.to);
          assertAllowed(u.from);
        } catch (e) {
          audit({ action: "undo", erro: "entrada fora do escopo ignorada: " + entry.resumo });
          continue;
        }
        const dest = moveItem(u.to, u.from);
        audit({ action: "undo", resumo: "reverteu: " + entry.resumo });
        return { revertido: entry.action, para: dest };
      }
      if (u.kind === "batch") {
        let n = 0;
        const detalhes = [];
        for (const m of u.moves.slice().reverse()) {
          if (fs.existsSync(m.to)) {
            // v1.18.0: valida o escopo (o log pode ser envenenado pelo
            // run_command) — fora do escopo, a entrada e ignorada
            try {
              assertAllowed(m.to);
              assertAllowed(m.from);
            } catch (_) {
              continue;
            }
            detalhes.push(moveItem(m.to, m.from));
            n++;
          }
        }
        audit({ action: "undo", resumo: "reverteu lote (" + n + " itens)" });
        return { revertido: entry.action, itens: n, detalhes: detalhes.slice(0, 50) };
      }
      if (u.kind === "trash") {
        const dest = restoreFromTrash(u.trashName);
        audit({ action: "undo", resumo: "restaurou da lixeira: " + dest });
        return { revertido: entry.action, restaurado: dest };
      }
      if (u.kind === "create" && fs.existsSync(u.path)) {
        // v1.18.0: valida o escopo (log envenenado pelo run_command)
        try {
          assertAllowed(u.path);
        } catch (_) {
          audit({ action: "undo", erro: "entrada fora do escopo ignorada: " + entry.resumo });
          continue;
        }
        const { trashName } = trashMove(u.path);
        audit({ action: "undo", resumo: "removeu arquivo criado: " + u.path });
        return { revertido: entry.action, lixeira: trashName };
      }
    }
    throw new Error("Nenhuma ação reversível encontrada no log");
  },

  free_space: async () => {
    if (typeof fs.statfs !== "function")
      throw new Error("Esta versão do Node não tem fs.statfs — rode 'df -h' no terminal");
    return new Promise((resolve, reject) => {
      fs.statfs(path.resolve(cfg.home), (err, st) => {
        if (err) return reject(err);
        const total = st.blocks * st.bsize;
        const livre = st.bavail * st.bsize;
        resolve({
          totalGB: +(total / 2 ** 30).toFixed(1),
          livreGB: +(livre / 2 ** 30).toFixed(1),
          usoPercentual: Math.round((100 * (total - livre)) / total),
        });
      });
    });
  },

  task_done: async (args) => {
    const resumo =
      args && args.resumo != null ? String(args.resumo).slice(0, 4000) : "";
    const r = fecharTarefa(resumo);
    audit({
      action: "task_done",
      resumo: r.abriuRelatorio
        ? "tarefa fechada pela IA; relatório aberto no PC (" + r.comandos + " comandos)"
        : "task_done sem comandos de trabalho",
    });
    return r;
  },
  god_mode: async (args) => {
    // Ativação CONVERSACIONAL: a IA pergunta ao usuário NO CHAT; com o
    // aceite dele, envia {"enabled":true} e o agente aplica direto — sem
    // caixa s/N no terminal. Recusa também é conversacional: a IA registra
    // {"declined":true} para não insistir em sessões futuras.
    if (args.declined === true || args.declined === "true") {
      // v1.20.3: recusar o modo deus DESLIGA ele de verdade. Antes o agente
      // marcava a recusa e devolvia "godMode:false" — mas o modo deus podia
      // CONTINUAR LIGADO na config (o estado real e o que a IA lia divergiam).
      cfg.godModeDeclined = true;
      cfg.godMode = false;
      saveConfig(cfg);
      audit({ action: "god_mode", resumo: "usuário recusou no chat (modo deus desligado e recusa registrada)" });
      log("modo deus DESATIVADO — o usuário recusou no chat.");
      return {
        godMode: false,
        godModeDeclined: true,
        mensagem:
          "Registrado: usuário recusou o modo deus. Ele foi desligado e a recusa ficou anotada — a IA não pergunta de novo; basta ele pedir quando quiser.",
      };
    }
    const querLigar = args.enabled === true || args.enabled === "true";
    const querDesligar = args.enabled === false || args.enabled === "false";
    if (!querLigar && !querDesligar)
      return {
        godMode: !!cfg.godMode,
        godModeDeclined: !!cfg.godModeDeclined,
        dica: 'use {"enabled": true} para ativar, {"enabled": false} para desligar, {"declined": true} para registrar recusa',
      };
    if (querDesligar) {
      salvarGodMode(false);
      audit({ action: "god_mode", resumo: "desativado pela IA" });
      log("modo deus DESATIVADO — run_command volta ao modo anterior.");
      return {
        godMode: false,
        mensagem: "modo deus desativado (tornar mais seguro nunca pede confirmação).",
      };
    }
    // Ativação: a IA JÁ perguntou ao usuário no chat e ele aceitou — o
    // agente aplica direto, sem prompt no terminal.
    salvarGodMode(true);
    audit({ action: "god_mode", resumo: "ATIVADO pela IA após aceite do usuário no chat" });
    log("modo deus ATIVO — a IA perguntou no chat, o usuário aceitou; run_command sem confirmação.");
    console.log("  [deus] ativado pela IA após aceite do usuário no chat.");
    return { godMode: true, mensagem: "modo deus ativado — aceite do usuário confirmado pela IA no chat." };
  },

  skill_update: async () => {
    const r = await atualizarSkill("comando");
    r.versaoLocal = versaoPacoteSkill();
    r.pacote = path.join(DATA_DIR, "skill");
    r.rotina =
      "boot + a cada 60 s (manifesto com ETag/304; baixa o pacote INTEIRO da " +
      "skill, incluindo arquivos novos; backoff ate 15 min se a rede falhar)";
    return r;
  },

  tree: async (args) => {
    const rp = assertAllowed(args.path || cfg.home);
    const maxDepth = Math.min(4, Number(args.depth) || 2);
    const maxEntries = Math.min(3000, Number(args.maxEntries) || 800);
    let count = 0;
    function build(dir, d) {
      if (d > maxDepth || count >= maxEntries) return null;
      let entries;
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch (_) {
        return null;
      }
      entries.sort((a, b) =>
        a.isDirectory() !== b.isDirectory()
          ? a.isDirectory() ? -1 : 1
          : a.name.localeCompare(b.name, "pt-BR")
      );
      const nodes = [];
      for (const ent of entries) {
        if (count >= maxEntries) break;
        if (BLOCKED_DIRS.has(ent.name) || SKIP_WALK.has(ent.name)) continue;
        count++;
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          nodes.push({ nome: ent.name, pasta: true, filhos: build(full, d + 1) });
        } else {
          let s = null;
          try { s = fs.statSync(full); } catch (_) {}
          nodes.push({ nome: ent.name, bytes: s ? s.size : null });
        }
      }
      return nodes;
    }
    return { path: rp, arvore: build(rp, 1), limite: count >= maxEntries ? "cortado no maxEntries" : null };
  },

  disk_usage: async (args) => {
    const rp = assertAllowed(args.path || cfg.home);
    const maxDepth = Math.min(4, Number(args.depth) || 2);
    const t0 = Date.now();
    const sizes = new Map();
    walk(rp, { timeCapMs: 120000, maxDepth: 12 }, (full) => {
      let s;
      try { s = fs.statSync(full); } catch (_) { return; }
      if (!s.isFile()) return;
      let d = path.dirname(full);
      while (true) {
        const rel = path.relative(rp, d);
        const depthNow = rel === "" ? 0 : rel.split(path.sep).length;
        if (depthNow <= maxDepth) sizes.set(d, (sizes.get(d) || 0) + s.size);
        if (d === rp) break;
        d = path.dirname(d);
      }
    });
    const top = [...sizes.entries()]
      .map(([p, bytes]) => ({ pasta: p, mb: +(bytes / 1048576).toFixed(1) }))
      .sort((a, b) => b.mb - a.mb)
      .slice(0, 30);
    return {
      path: rp,
      totalMB: +((sizes.get(rp) || 0) / 1048576).toFixed(1),
      topPastas: top,
      ms: Date.now() - t0,
      nota: "aproximado — ignora links simbólicos",
    };
  },

  duplicates: async (args) => {
    const rp = assertAllowed(args.path || cfg.home);
    const minSize = Math.max(1, Number(args.minSizeBytes) || 1024);
    const bySize = new Map();
    let escaneados = 0;
    walk(rp, { timeCapMs: 60000, maxDepth: 14 }, (full) => {
      escaneados++;
      let s;
      try { s = fs.statSync(full); } catch (_) { return; }
      if (!s.isFile() || s.size < minSize) return;
      if (!bySize.has(s.size)) bySize.set(s.size, []);
      bySize.get(s.size).push(full);
    });
    let hasheados = 0;
    const grupos = [];
    for (const [size, files] of bySize) {
      if (files.length < 2) continue;
      if (grupos.length >= 200 || hasheados > 20000) break;
      const byHash = new Map();
      for (const f of files) {
        try {
          hasheados++;
          const h = hashFile(f, size);
          if (!byHash.has(h)) byHash.set(h, []);
          byHash.get(h).push(f);
        } catch (_) {}
      }
      for (const fs2 of byHash.values()) {
        if (fs2.length >= 2) grupos.push({ bytes: size, arquivos: fs2 });
      }
    }
    grupos.sort((a, b) => b.bytes * b.arquivos.length - a.bytes * a.arquivos.length);
    const gasto = grupos.reduce((acc, g) => acc + g.bytes * (g.arquivos.length - 1), 0);
    return {
      pasta: rp,
      escaneados,
      hasheados,
      grupos: grupos.length,
      espacoRecuperavelMB: +(gasto / 1048576).toFixed(1),
      duplicados: grupos.slice(0, 100),
      nota: "eu não apago nada por conta própria — você escolhe o que fazer com cada grupo",
    };
  },

  read_binary: async (args) => {
    if (!args.path) throw new Error("Falta o caminho");
    const rp = assertAllowed(args.path);
    const s = statSeguro(rp, "O arquivo");
    if (!s.isFile()) throw new Error("Não é um arquivo");
    const MAX_PEDACO = 6 * 1024 * 1024; // base64 ~8 MB — cabe na ponte (corpo 12 MB)
    const offset = Math.max(0, Math.floor(Number(args.offset) || 0));
    const maxBytes = Math.min(
      MAX_PEDACO,
      Math.max(1, Number(args.maxBytes) || (s.size <= MAX_PEDACO ? MAX_PEDACO : 4 * 1024 * 1024))
    );
    const tipo = sniffTipo(rp, s.size).tipo;
    if (offset >= s.size)
      return { path: rp, bytes: s.size, tipo, offset, lidos: 0, temMais: false, proximoOffset: null, base64: "" };
    const fd = fs.openSync(rp, "r");
    try {
      const buf = Buffer.alloc(Math.min(maxBytes, s.size - offset));
      fs.readSync(fd, buf, 0, buf.length, offset);
      const temMais = offset + buf.length < s.size;
      const resp = {
        path: rp,
        bytes: s.size,
        tipo,
        offset,
        lidos: buf.length,
        temMais,
        proximoOffset: temMais ? offset + buf.length : null,
        base64: buf.toString("base64"),
      };
      if (temMais)
        resp.dica = 'Continue com read_binary {"path":"' + rp + '","offset":' + (offset + buf.length) + '} e junte os base64 na ordem';
      return resp;
    } finally {
      fs.closeSync(fd);
    }
  },

  file_info: async (args) => {
    if (!args.path) throw new Error("Falta o caminho");
    const rp = assertAllowed(args.path);
    const s = statSeguro(rp, "O arquivo");
    const info = { path: rp, pasta: s.isDirectory(), bytes: s.size, mtime: s.mtime.toISOString() };
    if (!s.isFile()) {
      info.tipo = "pasta";
      info.dica = "Use list/tree para explorar pastas";
      return info;
    }
    const sn = sniffTipo(rp, s.size);
    info.tipo = sn.tipo;
    info.provavelTexto = sn.provavelTexto;
    if (sn.encoding) info.encoding = sn.encoding;
    if (sn.tipo === "vazio") info.dica = "Arquivo com 0 bytes";
    else if (sn.provavelTexto)
      info.dica =
        "Texto" + (sn.encoding && sn.encoding !== "utf-8" ? " (" + sn.encoding + ")" : "") +
        " — use read_text; se for grande, siga o proximoOffset em pedaços" +
        (sn.encoding && sn.encoding !== "utf-8" ? ' passando encoding:"' + sn.encoding + '"' : "");
    else
      info.dica = "Binário (" + sn.tipo + ") — read_binary {offset, maxBytes} lê em pedaços base64; junte na ordem para reconstruir";
    return info;
  },

  write_binary: async (args) => {
    if (!args.path) throw new Error("Falta o caminho");
    const rp = assertAllowed(args.path);
    const b64 = String(args.base64 == null ? "" : args.base64).replace(/\s+/g, "");
    const buf = Buffer.from(b64, "base64");
    if (!buf.length) throw new Error("Conteúdo vazio ou base64 inválido");
    if (buf.length > 8 * 1024 * 1024)
      throw new Error("Maior que 8 MB — a ponte não é pra transferência pesada");
    const existed = fs.existsSync(rp);
    if (existed) {
      // overwrite:true numa PASTA mandaria a subárvore inteira pra lixeira
      // e criaria um binário no lugar — recusar sempre (v1.11.0)
      let st = null;
      try { st = fs.statSync(rp); } catch (_) {}
      if (st && st.isDirectory())
        throw new Error("O caminho é uma PASTA — write_binary cria arquivo. Escolha outro nome ou remova a pasta manualmente.");
      if (!args.overwrite)
        throw new Error("Já existe. Sobrescrever exige overwrite:true (o antigo vai pra lixeira)");
    }
    fs.mkdirSync(path.dirname(rp), { recursive: true });
    if (existed) {
      const { trashName } = trashMove(rp);
      audit({ action: "write_binary", resumo: "substituiu " + rp, undo: { kind: "trash", trashName } });
    } else {
      audit({
        action: "write_binary",
        resumo: "criou " + rp + " (" + fmtMB(buf.length) + ")",
        undo: { kind: "create", path: rp },
      });
    }
    fs.writeFileSync(rp, buf);
    return { path: rp, bytes: buf.length, substituiu: existed };
  },

  run_command: async (args) => {
    if (!cfg.run)
      throw new Error(
        "run_command DESLIGADO. No terminal do agente: Ctrl+C e religue com npx ponte-local --auto --save (autônomo) ou npx ponte-local --allow-run --save (supervisionado)"
      );
    const cmdline = String(args.command == null ? "" : args.command).trim();
    if (!cmdline) throw new Error("Comando vazio");
    if (cmdline.length > 4000) throw new Error("Comando grande demais (limite 4000 caracteres)");
    // v1.18.0: o cwd tem que estar dentro do escopo. Antes, "cwd":"../../.."
    // resolvia para "/" e o comando rodava fora da sua home.
    // v1.20.3: caminhos ABSOLUTOS são rejeitados — path.resolve(home, "/etc")
    // retorna "/etc", ignorando a home. Só aceitamos caminhos relativos
    // resolvidos dentro da home (ou sem cwd, que cai direto na home).
    const homeRes = path.resolve(cfg.home);
    let cwd;
    if (!args.cwd) {
      cwd = homeRes;
    } else if (path.isAbsolute(String(args.cwd))) {
      throw new Error(
        "cwd absoluto não permitido — use um caminho relativo à sua home (ex.: \"Downloads\")"
      );
    } else {
      cwd = path.resolve(cfg.home, String(args.cwd));
      if (cwd !== homeRes && !cwd.startsWith(homeRes + path.sep))
        throw new Error("cwd fora do escopo: só posso rodar dentro de " + homeRes);
    }
    const timeoutMin = Math.min(30, Number(args.timeoutMin) || 3);

    // ---- v1.18.0: o run_command nao pode LER os segredos do agente ----
    // A config (com o token da ponte) e o log (com o historico) sao
    // protegidos para as acoes de arquivo, mas o run_command roda no shell
    // e burlava essa protecao: "cat ~/ponte-agent/ponte.config.json"
    // devolvia o token.
    // v1.20.1: o bloqueio deixou de casar so com o nome literal — glob
    // ("cat ~/ponte-agent/*"), pasta ("grep -r token ~/ponte-agent") e
    // "find ~/ponte-agent -exec cat {} ;" tambem sao recusados agora.
    if (comandoTocaDadosDoAgente(cmdline))
      throw new Error(
        "BLOQUEADO: o run_command nao pode ler os arquivos internos do agente " +
          "(config com o token, log de auditoria, manifesto da skill). " +
          "Use as acoes de arquivo em vez disso."
      );

    // ---- modo autônomo/modo deus: executa direto, exceto padrões catastróficos
    if (cfg.auto || cfg.godMode) {
      const perigo = dangerCheck(cmdline, { home: cfg.home, cwd });
      if (perigo) {
        audit({ action: "run_command", resumo: "AUTO-BLOQUEADO (" + perigo + "): " + cmdline.slice(0, 200) });
        throw new Error(
          "AUTO-BLOQUEADO pela trava anticatástrofe (" +
            perigo +
            "). Se for isso mesmo que você quer, religue em modo supervisionado e aprove com s/N."
        );
      }
      console.log("");
      console.log(
        "  [" + (cfg.auto ? "AUTO" : "deus") + "] $ " + cmdline.replace(/\s*\n\s*/g, " && ")
      );
      spinnerInicio(cmdline);
      const out = await executarComando(cmdline, cwd, timeoutMin);
      await spinnerGaranteMinimo();
      spinnerFim();
      mostraOutput(out);
      // v1.20.0: se o comando morreu no muro da ExecutionPolicy do PowerShell,
      // a IA recebe a explicacao pronta (senao ela acha que falta instalar
      // o Node e manda o usuario instalar de novo)
      const dicaExec =
        out.code !== 0 && ehErroExecutionPolicy(out.stderr + " " + out.stdout)
          ? dicaExecutionPolicy()
          : null;
      if (dicaExec) log("DICA: " + dicaExec);
      audit({
        action: "run_command",
        modo: cfg.auto ? "auto" : "deus",
        resumo: cmdline.slice(0, 200),
        exitCode: out.code,
        ms: out.ms,
      });
      return {
        comando: cmdline,
        cwd,
        exitCode: out.code,
        mortoPorTimeout: out.mortoPorTimeout,
        paradoPorStop: !!out.paradoPorStop,
        ms: out.ms,
        stdout: corta150k(out.stdout),
        stderr: corta150k(out.stderr),
      };
    }

    // ---- modo supervisionado: caixa + confirmação física s/N
    console.log("");
    console.log("╔═══════════════════════════════════════════════════════╗");
    console.log("║  PEDIDO DE COMANDO — MODO SUPERVISIONADO              ║");
    console.log("╚═══════════════════════════════════════════════════════╝");
    console.log("  Diretório: " + cwd);
    console.log("  Timeout  : " + timeoutMin + " min");
    console.log("  ┌── comando proposto pela IA ──────────────");
    for (const linha of cmdline.split("\n")) console.log("  │ " + linha);
    console.log("  └───────────────────────────────────────");
    const resposta = await askYesNo(60);
    if (!["s", "sim", "y", "yes"].includes(resposta)) {
      audit({ action: "run_command", resumo: "REJEITADO: " + cmdline.slice(0, 200) });
      throw new Error("Você rejeitou o comando no terminal (resposta: " + (resposta || "vazia") + ")");
    }
    spinnerInicio(cmdline);
    const out = await executarComando(cmdline, cwd, timeoutMin);
    await spinnerGaranteMinimo();
    spinnerFim();
    mostraOutput(out);
    // v1.20.0: mesma dica da ExecutionPolicy no ramo supervisionado
    const dicaExecSup =
      out.code !== 0 && ehErroExecutionPolicy(out.stderr + " " + out.stdout)
        ? dicaExecutionPolicy()
        : null;
    if (dicaExecSup) log("DICA: " + dicaExecSup);
    audit({ action: "run_command", resumo: cmdline.slice(0, 200), exitCode: out.code, ms: out.ms });
    return {
      comando: cmdline,
      cwd,
      exitCode: out.code,
      mortoPorTimeout: out.mortoPorTimeout,
      paradoPorStop: !!out.paradoPorStop,
      ms: out.ms,
      stdout: corta150k(out.stdout),
      stderr: corta150k(out.stderr),
    };
  },
  command_stop: async () => {
    // v1.20.0: para o comando que esta rodando (build infinito, servidor
    // que nao volta, script esperando input). Mata o PROCESSO INTEIRO:
    // no POSIX, o grupo (filhos e netos); no Windows, a arvore (taskkill /T).
    //
    // v1.20.0: tambem cancela a confirmacao s/N que estiver na tela — o
    // comando travou NA HORA de pedir a permissao, entao nao ha processo
    // para matar: ha uma espera para cancelar.
    if (cancelarConfirmacao) {
      cancelarConfirmacao();
      audit({ action: "command_stop", resumo: "cancelou a confirmacao s/N" });
      log("Confirmação cancelada — o comando não vai rodar.");
      return {
        parou: true,
        sinal: "confirmação s/N cancelada",
        motivo: "o comando ainda não tinha começado (aguardava sua confirmação)",
      };
    }
    if (!comandoEmExecucao || !comandoEmExecucao.child) {
      audit({ action: "command_stop", resumo: "nenhum comando em execucao" });
      return {
        parou: false,
        motivo: "nenhum comando em execucao",
        dica: "o comando ja terminou (ou nunca houve um)",
      };
    }
    const info = {
      cmdline: comandoEmExecucao.cmdline,
      cwd: comandoEmExecucao.cwd,
      pid: comandoEmExecucao.pid,
      ms: Date.now() - comandoEmExecucao.inicio,
    };
    const child = comandoEmExecucao.child;
    const win = process.platform === "win32";
    let matou = false;
    let motivo = "";
    try {
      if (win) {
        // Windows: mata a arvore de processos (filhos inclusos). O taskkill
        // sai com codigo != 0 quando o processo ja morreu — nesse caso NAO
        // inventamos um "parou: true".
        const codigo = await new Promise((resolve) => {
          execFile(
            "taskkill",
            ["/T", "/F", "/PID", String(child.pid)],
            { timeout: 15000 },
            (err) => resolve(err ? -1 : 0)
          );
        });
        matou = codigo === 0;
        if (!matou) motivo = "o taskkill falhou — o processo já tinha terminado?";
      } else {
        // POSIX: mata o grupo (o bash e tudo que ele gerou). O grupo NEM
        // SEMPRE tem o PID do filho (comandos que chamam setsid, sandboxes,
        // wrappers): se o kill do grupo falhar, o processo principal pode
        // estar VIVO — entao tenta o PID direto antes de dizer que acabou.
        const tentarMatar = (alvo) => {
          try {
            process.kill(alvo, "SIGKILL");
            return true;
          } catch (_) {
            return false;
          }
        };
        if (tentarMatar(-child.pid)) {
          matou = true;
        } else if (tentarMatar(child.pid)) {
          // saiu do grupo do proprio pid (setsid/sandbox): matou o principal
          matou = true;
        } else {
          matou = false;
          motivo = "o comando já tinha terminado (processo não existe mais)";
        }
      }
    } catch (e) {
      audit({ action: "command_stop", erro: "falha ao matar: " + e.message });
      return { parou: false, motivo: "nao consegui matar o processo: " + e.message, ...info };
    }
    if (!matou) {
      // nada foi morto: o registro so vale se o processo ainda existir
      comandoEmExecucao = null;
      audit({ action: "command_stop", resumo: "nada para parar: " + motivo });
      return { parou: false, motivo: motivo || "não consegui parar o comando", ...info };
    }
    // marca o registro: o 'fim' de executarComando limpa e leva o sinal
    // para o resultado do run_command (a IA precisa saber que PAROU)
    comandoEmExecucao.paradoPorStop = true;
    audit({ action: "command_stop", resumo: "parou: " + String(info.cmdline).slice(0, 160) });
    log("Comando parado: " + String(info.cmdline).slice(0, 100));
    return {
      parou: true,
      sinal: win ? "taskkill /T /F" : "SIGKILL no grupo de processos",
      ...info,
    };
  },
  screenshot: async (args) => {
    return capturarScreenshot({
      janela: false,
      format: args.format,
      quality: args.quality,
      windowTitle: null,
      windowClass: null,
      windowId: null,
    });
  },
  screenshot_window: async (args) => {
    return capturarScreenshot({
      janela: true,
      format: args.format,
      quality: args.quality,
      windowTitle: args.window_title ? String(args.window_title) : null,
      windowClass: args.window_class ? String(args.window_class) : null,
      windowId: args.window_id ? String(args.window_id) : null,
    });
  },
  mouse_position: async () => {
    return executarMouse("position", {});
  },
  mouse_move: async (args) => {
    if (args.x === undefined || args.y === undefined)
      throw new Error('Falta a posição: use {"x":1200,"y":800}');
    return executarMouse("move", args);
  },
  mouse_click: async (args) => {
    if (args.x === undefined || args.y === undefined)
      throw new Error('Falta a posição: use {"x":1200,"y":800,"button":"left"}');
    return executarMouse("click", args);
  },
  mouse_scroll: async (args) => {
    return executarMouse("scroll", args);
  },
  mouse_drag: async (args) => {
    if (args.x === undefined || args.y === undefined || args.x2 === undefined || args.y2 === undefined)
      throw new Error('Falta o caminho: use {"x":100,"y":100,"x2":800,"y2":600}');
    return executarMouse("drag", args);
  },
  keyboard_type: async (args) => {
    return executarTeclado("type", args);
  },
  keyboard_key: async (args) => {
    if (!args.key) throw new Error('Falta a tecla: use {"key":"enter"} ou {"key":"ctrl+c"}');
    return executarTeclado("key", args);
  },
};

// ---------------------------------------------------------------- relatório da tarefa (v1.8.0)
// A IA fecha a tarefa com a ação task_done e o agente abre o relatório na
// tela do usuário na hora; sem task_done, quem fecha é o agente (v1.10.0+).
let lote = null; // comandos da tarefa em andamento (ping e task_done não entram)
// RELATÓRIO OBRIGATÓRIO (v1.10.0): o agente não depende mais da IA mandar
// task_done — pausa longa entre comandos ou o encerramento do agente fecham
// a tarefa sozinhos, sempre gerando e abrindo o relatório na tela.
// (v1.10.5) a pausa é vigiada PELO LOOP de poll (fechaRelatorioVencido()):
// não precisa mais de comando novo chegando para disparar o fechamento.
const TAREFA_GAP_MS = (() => {
  const n = Number(process.env.PONTE_TAREFA_GAP_MS);
  return n >= 1000 ? n : 3 * 60 * 1000; // pausa que fecha a tarefa anterior
})();
let relatorioEmTela = false; // há um relatório aberto na tela agora

let matancaEditor = 0; // kills de editor em andamento (fecharJanelaRelatorio)

function fecharJanelaRelatorio() {
  // fecha o editor que estiver com o relatório aberto na tela (melhor esforço);
  // a contagem de kills em curso serve para o open do relatório NOVO esperar
  // o fim do pkill — senão o kill mata o open recém-nascido (o padrão é o
  // mesmo caminho "relatorio-ponte")
  const terminou = () => {
    if (matancaEditor > 0) matancaEditor--;
  };
  try {
    matancaEditor++;
    if (process.platform === "win32") {
      exec(
        'powershell -NoProfile -Command "Get-Process | Where-Object { $_.MainWindowTitle -like \'*relatorio-ponte*\' } | Stop-Process -Force"',
        { timeout: 8000 },
        terminou
      );
    } else {
      // [e] no padrão evita o pkill matar o próprio shell que executa o comando
      exec('pkill -f "relatorio-pont[e]" 2>/dev/null', { timeout: 8000 }, terminou);
    }
  } catch (_) {
    terminou();
    /* sem pkill/sem GUI — segue */
  }
}

function fecharRelatorioAnterior() {
  fecharJanelaRelatorio(); // tarefa nova: relatório anterior sai da frente
  let apagados = 0;
  try {
    for (const f of fs.readdirSync(DATA_DIR)) {
      if (!/^relatorio-ponte.*\.txt$/.test(f)) continue;
      try {
        fs.unlinkSync(path.join(DATA_DIR, f));
        apagados++;
      } catch (_) {
        /* pode estar aberto no editor — a gravação nova contorna */
      }
    }
  } catch (_) {}
  if (apagados) log("Relatório anterior: janela fechada na tela e arquivo apagado.");
}

function dois(n) {
  return String(n).padStart(2, "0");
}

function dataBr(d) {
  return (
    dois(d.getDate()) + "/" + dois(d.getMonth() + 1) + "/" + d.getFullYear() +
    " " + dois(d.getHours()) + ":" + dois(d.getMinutes()) + ":" + dois(d.getSeconds())
  );
}

function quebraTexto(s, larg) {
  const saida = [];
  for (const bruta of String(s).split("\n")) {
    const linha = bruta.trim();
    if (!linha) {
      saida.push("");
      continue;
    }
    let atual = "";
    for (const p of linha.split(/\s+/)) {
      if (!atual) atual = p;
      else if ((atual + " " + p).length <= larg) atual += " " + p;
      else {
        saida.push(atual);
        atual = p;
      }
    }
    if (atual) saida.push(atual);
  }
  return saida;
}

function rotuloAcao(a) {
  // rótulos em linguagem de gente para o resumo automático do relatório
  const rotulos = {
    run_command: "comandos no terminal",
    command_stop: "paradas de comandos em execução",
    read_text: "leituras de arquivo (texto)",
    read_binary: "leituras de arquivo (binário)",
    file_info: "consultas de metadados de arquivo",
    list: "listagens de pasta",
    tree: "árvores de pastas",
    search: "buscas de arquivos",
    write_text: "gravações de texto",
    write_binary: "gravações de binário",
    mkdir: "criações de pasta",
    move: "movimentações de arquivo",
    rename: "renomeações",
    restore: "restaurações da lixeira",
    organize_plan: "planos de organização",
    apply_plan: "planos aplicados",
    undo_last: "operações de desfazer",
    duplicates: "buscas de duplicados",
    disk_usage: "análises de uso de disco",
    free_space: "consultas de espaço livre",
    skill_update: "atualizações da skill",
    god_mode: "mudanças de modo",
    screenshot: "capturas de tela",
    // v1.20.0: a chave real da ação é screenshot_window (não window_screenshot).
    // A chave errada estava DUPLICADA no objeto — em JS a segunda vence e a
    // ação real ficava sem rótulo: o relatório automático contava "ações
    // \"screenshot_window\"" em vez de "capturas de janela".
    screenshot_window: "capturas de janela",
    mouse_position: "leituras da posição do mouse",
    mouse_move: "movimentações do mouse",
    mouse_click: "cliques do mouse",
    mouse_scroll: "rolagens do mouse",
    mouse_drag: "arrastos do mouse",
    keyboard_type: "digitação de texto",
    keyboard_key: "atalhos de teclado",
    delete: "exclusões (vão para a lixeira)",
  };
  return rotulos[a] || 'ações "' + a + '"';
}

function resumoAutomatico(l) {
  // sem task_done, o relatório mostra um resumo FACTUAL por tipo de operação
  const cont = {};
  for (const c of l.comandos) cont[c.action] = (cont[c.action] || 0) + 1;
  const itens = Object.keys(cont)
    .sort((x, y) => cont[y] - cont[x])
    .map((a) => "- " + cont[a] + "x " + rotuloAcao(a));
  return [
    "(A IA não fechou esta tarefa — o agente fechou sozinho. As operações",
    "desta tarefa fizeram:)",
    ...itens,
  ].join("\n");
}

function montarRelatorioTexto(l, fim, resumo, automatico) {
  const total = l.comandos.length;
  const erros = l.comandos.filter((c) => !c.ok).length;
  const msTotal = fim - l.inicio;
  const durMin = Math.floor(msTotal / 60000);
  const durSeg = Math.round((msTotal % 60000) / 1000);
  const modo = !cfg.run
    ? "arquivos apenas"
    : cfg.auto
      ? "autônomo"
      : cfg.godMode
        ? "modo deus"
        : "supervisionado";
  const barra = "=".repeat(60);

  // ---- O QUE FOI FEITO: descrição da IA em linguagem de gente (sem comandos);
  // ---- sem task_done, o agente gera um resumo factual por tipo de operação
  const feitas = [];
  if (resumo && resumo.trim()) {
    const itens = resumo
      .split("\n")
      .map((t) => t.trim())
      .filter(Boolean);
    itens.forEach((item, i) => {
      quebraTexto(item, 68).forEach((ln, j) => {
        feitas.push((j === 0 ? "  " + (i + 1) + ". " : "     ") + ln);
      });
    });
  } else {
    resumoAutomatico(l)
      .split("\n")
      .forEach((t) => feitas.push("  " + t));
  }

  // ---- FALHAS: só aparece se algo deu errado na tarefa ----
  const falhas = l.comandos.filter((c) => !c.ok);
  const blocoFalhas = falhas.length
    ? [
        "",
        "FALHAS (para a IA corrigir)",
        "",
        ...falhas.map(
          (c) =>
            "  #" + c.id + " " + c.action + ": " + (c.erro || "erro desconhecido")
        ),
      ]
    : [];

  return [
    barra,
    "PONTE LOCAL — RELATÓRIO DA TAREFA",
    barra,
    "Máquina : " + os.userInfo().username + "@" + os.hostname() + " (" + process.platform + ")",
    "Início  : " + dataBr(l.inicio),
    "Fim     : " + dataBr(fim),
    "Duração : " + durMin + " min " + durSeg + " s",
    "Modo    : " + modo,
    "Fechamento: " + (automatico ? "automático pelo agente (a IA não enviou task_done)" : "pela IA (task_done)"),
    "Comandos: " + total + " (" + (total - erros) + " ok, " + erros + " com erro)",
    "",
    "O QUE FOI FEITO",
    "",
    ...feitas,
    ...blocoFalhas,
    "",
    barra,
    // v1.18.0: o relatorio afirmava protecoes que so valem para as ACES
    // DE ARQUIVO (escopo, pastas sensiveis, lixeira). Com o run_command
    // ligado, o shell roda fora do escopo e a lixeira nao se aplica — o
    // texto mentia para o usuario. Agora o relatorio diz o que vale.
    ...(cfg.run
      ? [
          "Comando de shell HABILITADO nesta tarefa: o shell roda no sistema,",
          "fora do escopo de arquivos e fora da lixeira. A trava anticatastrofe",
          "ainda barra os comandos catastróficos, mas o resto passa.",
        ]
      : [
          "Proteções ativas a tarefa inteira: escopo na home, pastas sensíveis",
          "bloqueadas, exclusão só via lixeira (com desfazer) e trava",
          "anticatástrofe.",
        ]),
    "Registro técnico completo: ponte-log.jsonl.",
    "Gerado pelo agente v" + VERSION + ". Quando a próxima tarefa começa,",
    "este relatório é fechado da tela e apagado.",
  ].join("\n");
}

function fecharTarefa(resumo, automatico) {
  // v1.16.0: o buffer de linha do teclado NAO pode vazar de uma tarefa para
  // a outra — o texto digitado antes pertence ao prompt antigo.
  bufferLimpa();
  if (!lote || lote.comandos.length === 0) {
    lote = null;
    return { abriuRelatorio: false, comandos: 0, motivo: "sem comandos de trabalho nesta tarefa" };
  }
  // relatório anterior na tela? mata o editor e apaga os txts — um relatório
  // por vez; o open do relatório NOVO só nasce quando o kill terminar
  const tinhaNaTela = relatorioEmTela;
  if (tinhaNaTela) {
    fecharRelatorioAnterior();
    relatorioEmTela = false;
  }
  const fim = new Date();
  const texto = montarRelatorioTexto(lote, fim, resumo, automatico);
  let destino = RELATORIO_FILE;
  try {
    escreveArquivoAtomico(destino, texto);
  } catch (_) {
    destino = path.join(DATA_DIR, "relatorio-ponte-" + Date.now() + ".txt");
    try {
      escreveArquivoAtomico(destino, texto);
    } catch (_2) {
      lote = null;
      return { abriuRelatorio: false, comandos: 0, motivo: "não consegui gravar o relatório" };
    }
  }
  const total = lote.comandos.length;
  lote = null;
  log(
    (automatico
      ? "Tarefa fechada pelo agente (a IA não enviou task_done) — relatório aberto: "
      : "Tarefa concluída pela IA — relatório aberto: ") +
      path.basename(destino) +
      " (" + total + " comando(s))"
  );
  const abrirNovo = () => {
    relatorioEmTela = true; // otimista; se o open falhar, volta para false
    abrirNoNavegador(destino, (abriu) => {
      if (!abriu) {
        relatorioEmTela = false; // nada foi aberto: o txt é a única cópia — não deixar apagar
        log("Sem app de texto disponível — o relatório está em " + destino);
      }
    });
  };
  if (tinhaNaTela) {
    // o kill emitido lá em cima está correndo: abrir antes dele terminar
    // faria o pkill/Stop-Process matar o open recém-nascido
    const quandoPuderAbrir = (t) => {
      if (t > 600) return abrirNovo(); // teto ~30 s: o pkill preso não segura o relatório
      if (matancaEditor > 0) return setTimeout(quandoPuderAbrir, 50, t + 1);
      abrirNovo();
    };
    quandoPuderAbrir(0);
  } else {
    abrirNovo();
  }
  return {
    abriuRelatorio: true,
    automatico: !!automatico,
    comandos: total,
    arquivo: path.basename(destino),
    caminho: destino,
  };
}

function garantirTarefaPara() {
  // ciclo OBRIGATÓRIO da tarefa: cria, renova (pausa longa = tarefa anterior
  // fechada com relatório) ou apenas atualiza a atividade
  const agora = Date.now();
  if (!lote) {
    // tarefa nova de verdade: o relatório anterior sai da TELA e o txt sai do
    // DISCO (o usuário pediu: agente vai fazer algo novo = relatório anterior
    // vai embora)
    if (relatorioEmTela) {
      fecharRelatorioAnterior();
      relatorioEmTela = false;
    }
    lote = { inicio: new Date(), comandos: [], ultimaAtividade: agora };
  } else if (agora - lote.ultimaAtividade >= TAREFA_GAP_MS && acoesEmVoo === 0) {
    // pausa longa = a tarefa anterior acabou SEM task_done: o agente fecha
    // sozinho (relatório é obrigatório) e a tarefa nova começa na sequência.
    // O relatório que acabou de abrir fica na tela: fecharRelatorioAnterior
    // só roda no fechamento da PRÓXIMA tarefa.
    //
    // v1.20.0: com o poll paralelo, um comando_stop que chega no meio de
    // um run_command longo não pode fechar a tarefa por baixo — só fecha
    // quando NENHUMA ação está rodando.
    fecharTarefa(null, true);
    lote = { inicio: new Date(), comandos: [], ultimaAtividade: agora };
  } else {
    lote.ultimaAtividade = agora;
  }
}

function fechaRelatorioVencido() {
  // (v1.10.5) vigia a pausa SEM depender de comando novo: chamado a cada
  // iteração do loop de poll (a cada ~1,5 s). Tarefa com trabalho feito e
  // parada há mais de TAREFA_GAP_MS fecha com relatório automático — era
  // exatamente o buraco que fazia o usuário ficar sem relatório: a v1.10.0
  // só fechava quando o PRÓXIMO comando chegava, e com o agente como serviço
  // (systemd, nunca encerra) uma tarefa esquecida podia não gerar relatório
  // NUNCA.
  //
  // v1.20.0: o poll não é mais bloqueado pelo comando em execução, então
  // esta vigia passa a rodAR no MEIO de um run_command de 30 min. Sem a
  // trava abaixo, a tarefa era fechada (com relatório) enquanto o comando
  // ainda rodava — e o comando depois entrava na tarefa nova.
  if (comandosEmVoo > 0) return;
  if (!lote || !lote.comandos.length) return;
  const silencioMs = Date.now() - lote.ultimaAtividade;
  if (silencioMs < TAREFA_GAP_MS) return;
  log(
    "Tarefa parada há " + Math.round(silencioMs / 1000) + " s sem task_done da IA — fechando com relatório automático."
  );
  fecharTarefa(null, true);
}

let desligando = false;
function desligarComRelatorio(sinal) {
  // encerramento (Ctrl+C / SIGTERM): tarefa pendente gera relatório ANTES de
  // sair — o relatório é obrigatório até no último instante
  if (desligando) return;
  desligando = true;
  try {
    if (lote && lote.comandos.length) {
      fecharTarefa(null, true);
      log("Agente encerrado (" + sinal + ") com tarefa em andamento — relatório gerado antes de sair.");
    }
  } catch (_) {
    /* encerrar é o compromisso; relatório aqui é melhor esforço */
  }
  console.log("\nPonte encerrada. Até já!");
  // espera o abrir (start/xdg-open) disparar antes de sair
  setTimeout(() => process.exit(0), process.platform === "win32" ? 2500 : 1500);
}

function abrirNoNavegador(arquivo, cb) {
  const alvo = '"' + arquivo + '"';
  const lista =
    process.platform === "win32"
      ? ['start "" ' + alvo, "explorer.exe " + alvo, "notepad.exe " + alvo]
      : process.platform === "darwin"
        ? ["open " + alvo]
        : ["xdg-open " + alvo, "gio open " + alvo, "kde-open5 " + alvo, "kde-open " + alvo];
  let i = 0;
  const tentar = () => {
    if (i >= lista.length) return cb && cb(false);
    const cmd = lista[i++];
    exec(cmd, { timeout: 10000 }, (err) => (err ? tentar() : cb && cb(true)));
  };
  tentar();
}

// ---------------------------------------------------------------- loop principal
let cursor = null; // null = primeiro poll (pula histórico antigo)
let connectedOnce = false;

async function processCommand(c) {
  const t0 = Date.now();
  // v1.20.0: a whitelist é uma whitelist de verdade. Antes, ACTIONS["constructor"]
  // (herdado do Object.prototype) era uma função truthy: a ação "constructor"
  // passava pelo relay (/cmd aceita /^[a-z_]{1,32}$/) e voltava com ok:true
  // sem executar NADA — a IA acreditava que o efeito aconteceu.
  const fn = Object.prototype.hasOwnProperty.call(ACTIONS, c.action)
    ? ACTIONS[c.action]
    : null;
  let payload;
  if (!fn) {
    payload = {
      id: c.id,
      ok: false,
      error: "Ação desconhecida: " + c.action + " (fora da lista fixa permitida)",
    };
  } else {
    // spinner para ações de arquivo etc.; run_command cuida do próprio
    // (começa só depois do s/N, na hora de executar); ping/task_done mudos
    const gira =
      c.action !== "ping" && c.action !== "task_done" && c.action !== "run_command";
    if (gira) spinnerInicio(c.action);
    acoesEmVoo++;
    try {
      const data = await fn(c.args || {});
      payload = { id: c.id, ok: true, data, durationMs: Date.now() - t0 };
      if (c.action === "ping") payload.announce = data;
    } catch (e) {
      const msg = e && e.message ? e.message : String(e);
      audit({ action: c.action, ok: false, erro: msg });
      payload = { id: c.id, ok: false, error: msg, durationMs: Date.now() - t0 };
    } finally {
      acoesEmVoo--;
      if (gira) {
        await spinnerGaranteMinimo();
        spinnerFim();
      }
    }
  }
  if (c.action !== "ping" && c.action !== "task_done") {
    // controle de tarefa nunca pode derrubar o comando nem o POST do
    // resultado (v1.11.0 — exceção aqui apagava o resultado do comando)
    try {
      garantirTarefaPara(); // cria a tarefa ou fecha a anterior (relatório obrigatório)
      lote.comandos.push({
        id: c.id,
        action: c.action,
        ok: !!payload.ok,
        erro: payload.ok ? null : String(payload.error || "").slice(0, 160),
        ms: Date.now() - t0,
        ts: Date.now(),
      });
      lote.ultimaAtividade = Date.now();
    } catch (e) {
      audit({ action: c.action, erro: "controle de tarefa falhou (não afeta o resultado): " + e.message });
    }
  }
  let json = JSON.stringify(payload);
  if (json.length > 10500000) {
    payload = {
      id: c.id,
      ok: payload.ok,
      error: "Resultado grande demais (" + Math.round(json.length / 1000) + " KB) — refine o comando",
    };
  }
  // o resultado TEM que chegar: 3 tentativas com backoff (v1.11.0 — rede
  // caiu não apaga o resultado nem descarta o resto do lote)
  let entregue = false;
  let ultimoErro = null;
  let recusaDefinitiva = null;
  for (let tent = 0; tent < 3 && !entregue; tent++) {
    try {
      const resPost = await apiCall("POST", "/api/ponte/result", payload);
      entregue = true;
      // recusa DEFINITIVA do relay (403/404 = comando de outra lane ou
      // desconhecido): re-entrega nunca vai resolver — segue o lote (v1.11.0)
      if (resPost && resPost.ok === false) {
        recusaDefinitiva = resPost.error || "recusado";
        log("Relay recusou o resultado do #" + c.id + " (" + recusaDefinitiva + ") — seguindo.");
      }
    } catch (e) {
      ultimoErro = e;
      // v1.20.3: 4xx = recusa DEFINITIVA (token errado, comando de outra
      // lane, id desconhecido). Repetir 3 vezes só gastaria tempo — o erro
      // vira registro e o lote continua. 5xx/timeout = problema de rede,
      // aí sim vale tentar de novo.
      if (e && e.status >= 400 && e.status < 500) {
        recusaDefinitiva = e.message;
        log("Relay recusou o resultado do #" + c.id + " (" + e.message + ") — seguindo.");
        break;
      }
      if (tent < 2) await sleep(2000 * (tent + 1));
    }
  }
  if (!entregue && recusaDefinitiva) {
    // recusa definitiva: o comando foi RECUSADO (nao entregue) — o relay
    // nao vai reentregar este id
    audit({ action: c.action, ok: false, erro: "resultado recusado pelo relay: " + recusaDefinitiva });
    return { entregue: false, id: c.id, recusaDefinitiva: true };
  }
  if (!entregue) {
    log("Resultado do comando #" + c.id + " NÃO chegou ao relay (3 tentativas: " + ultimoErro.message + ") — o comando voltará pela fila.");
    audit({ action: c.action, ok: false, erro: "resultado não entregue: " + ultimoErro.message });
    return { entregue: false, id: c.id };
  }
  const estado = payload.ok ? "ok" : "ERRO: " + payload.error;
  log("Comando #" + c.id + " (" + c.action + ") → " + estado);
  return { entregue: true, id: c.id };
}

// v1.20.0: worker da fila. Executa UM comando por vez, em ordem, sem
// travar o poll — é ele que substitui o "for + await" do loop antigo.
// Tudo que entra aqui sai com o id solto (o agente volta a poder receber
// a reentrega do relay se o resultado não chegou).
async function executaRecebido(c) {
  comandosEmVoo++;
  try {
    const r = await processCommand(c);
    // v1.20.3 + fila: se o resultado NAO chegou ao relay e a recusa NAO foi
    // definitiva (4xx), segura o cursor ate este id. Senao o comando sumiria
    // (o relay so reentrega o que ainda nao tem resultado). Recusa
    // definitiva nao segura: o relay ja marcou o id como respondido.
    if (r && r.entregue === false && !r.recusaDefinitiva) idsSemEntrega.add(c.id);
    else idsSemEntrega.delete(c.id);
  } catch (_) {
    /* processCommand já trata os erros internamente */
  } finally {
    comandosEmVoo--;
    idsRecebidos.delete(c.id);
  }
}

// v1.20.0: consome a fila sequencialmente. Só um worker por vez: a ordem
// que a IA mandou é respeitada (um run_command não começa antes do
// arquivo que veio antes dele na fila).
async function drenaFila() {
  if (filaRodando) return;
  filaRodando = true;
  try {
    while (filaComandos.length) {
      const c = filaComandos.shift();
      if (!c) continue;
      await executaRecebido(c);
    }
  } finally {
    filaRodando = false;
    // alguém empilhou enquanto o worker saía? pega agora (não deixa
    // comando preso na fila para sempre)
    if (filaComandos.length) drenaFila();
  }
}

// o agente é um serviço: exceção imprevista registra e CONTINUA (v1.11.0)
process.on("uncaughtException", (e) => {
  try { audit({ action: "uncaughtException", erro: e && e.message }); } catch (_) {}
  log("Erro não capturado (o agente continua): " + (e && e.message));
});
process.on("unhandledRejection", (e) => {
  try { audit({ action: "unhandledRejection", erro: e && (e.message || String(e)) }); } catch (_) {}
  log("Promise rejeitada sem tratamento (o agente continua): " + ((e && e.message) || e));
});

async function main() {
  cfg = loadConfig(parseArgs(process.argv.slice(2)));
  const cli = parseArgs(process.argv.slice(2));
  if (cli.save) saveConfig(cfg);

  console.log("──────────────────────────────────────────────");
  for (const linha of montarBanner({ unicode: terminalSuportaLogo(), largura: larguraTerminal() })) {
    console.log(linha);
  }
  console.log("──────────────────────────────────────────────");
  console.log("  Ponte Local — agente v" + VERSION);
  console.log("  Servidor : " + cfg.server);
  // v1.20.1: relay sem TLS — o token da ponte trafega em claro no header.
  // Em localhost (relay de teste) tudo bem; na internet, nao.
  if (/^http:\/\//i.test(cfg.server) && !/^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::|\/|$)/i.test(cfg.server)) {
    console.log("");
    console.log("  ⚠ AVISO: o relay está em http:// (sem TLS).");
    console.log("    O token da ponte trafega em claro pela rede. Use https://");
    console.log("    (ou aponte para um relay local em http://127.0.0.1).");
  }
  console.log(
    "  Modo     : " +
      (!cfg.run
        ? "arquivos apenas"
        : cfg.auto
          ? "autônomo (run_command sem confirmação)"
          : cfg.godMode
            ? "modo deus (run_command sem confirmação)"
            : "supervisionado (s/N)")
  );
  console.log("  Escopo   : somente " + cfg.home);
  console.log("  Proteções: pastas sensíveis bloqueadas · exclusões vão para");
  console.log(
    "             a lixeira · " +
      (cfg.run
        ? cfg.auto || cfg.godMode
          ? "trava anticatástrofe"
          : "run_command com s/N"
        : "sem shell/execução")
  );
  console.log("──────────────────────────────────────────────");

  ativaVTWindows(); // Windows: liga o ANSI do console (no-op no Linux)

  process.on("SIGINT", () => desligarComRelatorio("Ctrl+C"));
  process.on("SIGTERM", () => desligarComRelatorio("SIGTERM"));

  fecharRelatorioAnterior();
  skillAutoUpdateLoop();          // baixa a SKILL.md agora e a cada 60 s

  // auto-update do agente: se ja havia um agent.js novo preparado (de uma
  // checagem anterior), ele entra em vigor agora — com backup do anterior.
  await aplicarAgentePreparado().catch(() => null);
  // e a checagem periodica (a cada 30 min) deixa a proxima versao pronta
  prepararAgenteNovo()
    .then((r) => {
      if (r && r.atualizou) {
        const linha = "Nova versao do agente: v" + r.versao;
        const spaces = Math.max(1, 46 - linha.length);
        console.log("");
        console.log("  ┌──────────────────────────────────────────────┐");
        console.log("  │  " + linha + " ".repeat(spaces) + "│");
        console.log("  └──────────────────────────────────────────────┘");
        console.log("    Baixada e validada. Reinicie o agente para usar.");
        console.log("");
      }
      agenteAgendaProxima();
    })
    .catch(() => agenteAgendaProxima());

  let errosSeguidos = 0;
  let avisosToken = 0;
  while (true) {
    try {
      const q = cursor === null ? "/api/ponte/poll" : "/api/ponte/poll?cursor=" + cursor;
      const res = await apiCall("GET", q, null);
      if (!res.ok) throw new Error(res.error || "relay recusou o poll");
      errosSeguidos = 0;
      // v1.20.0: o poll NAO espera o comando terminar.
      //   - acoes normais vao para a FILA (execucao sequencial, ordem da IA
      //     preservada — uma de cada vez, como sempre foi);
      //   - o command_stop e DESPACHADO NA HORA, fora da fila: era
      //     exatamente ele que nunca chegava a tempo. Antes o poll ficava
      //     preso no `await` do run_command e o stop so era entregue
      //     DEPOIS que o comando ja tinha acabado — por isso a acao
      //     respondia sempre "nenhum comando em execucao".
      for (const c of res.commands || []) {
        if (!c || typeof c.id !== "number") continue;
        if (idsRecebidos.has(c.id)) continue; // ja esta na fila ou rodando
        idsRecebidos.add(c.id);
        if (c.action === "command_stop") executaRecebido(c); // fora da fila
        else filaComandos.push(c);
      }
      drenaFila();
      // o cursor NUNCA passa de um comando que o agente ainda nao confirmou.
      // O relay novo ja faz isso (nextCursor para no menor id sem
      // resultado), mas a trava local protege de um relay ANTIGO que
      // devolvesse um nextCursor adiantado — assim o comando nao se perde
      // e a reentrega continua funcionando (v1.11.0).
      let limite = res.nextCursor != null ? res.nextCursor : cursor || 0;
      let menorDono = null;
      for (const id of idsRecebidos) if (menorDono === null || id < menorDono) menorDono = id;
      for (const id of idsSemEntrega) if (menorDono === null || id < menorDono) menorDono = id;
      if (menorDono !== null && menorDono <= limite) limite = menorDono - 1;
      cursor = Math.max(0, limite);
      fechaRelatorioVencido(); // relatório obrigatório: não depende de comando novo (v1.10.5)
      if (!connectedOnce) {
        log("Conectado à ponte. Deixe esta janela aberta — é por aqui que eu trabalho.");
        connectedOnce = true;
      }
      // v1.20.3: teto no pollMs — um relay mal configurado não pode deixar
      // o agente dormindo horas sem checar a fila
      await sleep(Math.min(30000, Math.max(500, Number(res.pollMs) || 1500)));
    } catch (e) {
      try { fechaRelatorioVencido(); } catch (_) {} // relay fora do ar também não adia o relatório
      errosSeguidos++;
      // v1.20.3: zera o cursor na queda de conexão. Se o relay foi reiniciado
      // com o estado PERDIDO (deploy novo, disco limpo), os ids recomeçam em 1
      // — e o agente, com o cursor velho (ex.: 50), receberia "nada" para
      // sempre: a ponte pareceria viva, mas nenhum comando chegaria. O poll
      // sem cursor (fresh) re-sincroniza com o estado real do relay.
      cursor = null;
      const recusa = /token/i.test(e.message || "");
      if (recusa) {
        // 401 não é rede: é config errada — aviso forte, sem martelar mudo
        if (avisosToken === 0)
          log("[x] RELAY RECUSOU O TOKEN (" + e.message + "). Corrija a config:\n    npx ponte-local --server URL_DO_RELAY --token SEU_TOKEN --save");
        else if (avisosToken % 12 === 0)
          log("Ainda recusando o token (" + avisosToken + " tentativas) — a config continua errada.");
        avisosToken++;
      } else if (connectedOnce) {
        const espera = Math.min(60, 5 * errosSeguidos);
        log("Conexão caiu (" + e.message + "). Tentando de novo em " + espera + "s...");
        connectedOnce = false;
      }
      await sleep(Math.min(60000, 5000 * errosSeguidos));
    }
  }
}

if (require.main === module) main().catch((e) => fail(e.message));
// Exporta apenas para testes automatizados (nada roda quando requerido).
module.exports = {
  main,
  loadConfig,
  saveConfig,
  parseArgs,
  DATA_DIR,
  CONFIG_FILE,
  dangerCheck,
  caminhoProtegido,
  comandoTocaDadosDoAgente,
  comandoComLixeira,
  TRASH_RM_SCRIPT,
  ALVO_SISTEMA,
  ALVO_SISTEMA_WIN,
  VERSION,
  tipoPorAssinatura,
  detectarEncoding,
  decodificarPedaco,
  tela,
  log,
  spinnerInicio,
  spinnerFim,
  spinnerDesenha,
  spinnerLimpaLinha,
  spinnerGaranteMinimo,
  SPIN_MINIMO_MS,
  caixaOutput,
  quebraLargura,
  larguraTerminal,
  limpaAnsi,
  ativaVTWindows,
  fonteVTWindows,
  versaoDe,
  versaoSkillLocal,
  versaoMaisNova,
  escreveArquivoAtomico,
  atualizarSkill,
  LOGO,
  LOGO_LARGURA,
  montarBanner,
  terminalSuportaLogo,
  montarRelatorioTexto,
  rotuloAcao,
  resumoAutomatico,
  fecharTarefa,
  garantirTarefaPara,
  fechaRelatorioVencido,
  desligarComRelatorio,
  estadoTarefa: () => ({
    loteAberto: !!lote,
    comandos: lote ? lote.comandos.length : 0,
    relatorioEmTela,
    gapMs: TAREFA_GAP_MS,
    desligando,
  }),
};
