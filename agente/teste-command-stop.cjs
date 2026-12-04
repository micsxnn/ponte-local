#!/usr/bin/env node
// Teste de regressão do command_stop (v1.20.0).
//
// O bug que este teste existe para impedir:
//   o agente processava o lote do poll SEQUENCIALMENTE, com `await`.
//   Um run_command de 30 min travava o poll INTEIRO, e o command_stop que
//   a IA mandava depois só era entregue DEPOIS que o comando já tinha
//   terminado — a ação respondia sempre "nenhum comando em execucao" e
//   nunca parava nada.
//
// O teste sobe um relay FALSO que reproduz o relay de verdade (lease por
// comando, nextCursor que não passa de um comando sem resultado) e
// entrega:
//   poll 1 → run_command  (sleep 60)
//   poll 2 → command_stop
//
// Exige que o comando seja MORTO em poucos segundos (e não 60) e que o
// resultado do run_command chegue dizendo que foi parado pela IA.

const http = require("http");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawn } = require("child_process");

const AGENT = path.join(__dirname, "agent.js");
const DURACAO_SLEEP = 60; // segundos que o comando "travado" levaria
const LIMITE_MS = 40000; // o comando tem que ser morto antes disto

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function falha(msg) {
  console.log("FALHOU: " + msg);
  process.exitCode = 1;
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ponte-stop-"));
  const home = path.join(tmp, "home");
  const dados = path.join(tmp, "dados");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(dados, { recursive: true });

  // a fila do relay de mentira
  const comandos = [
    { id: 1, action: "run_command", args: { command: "sleep " + DURACAO_SLEEP, timeoutMin: 5 } },
    { id: 2, action: "command_stop", args: {} },
  ];
  const resultados = new Map(); // id → { payload, em }
  const claimed = new Map(); // id → lease até (ms)
  const LEASE = 6 * 60 * 1000; // lease do run_command: timeoutMin 5 → 6 min

  const servidor = http.createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (req.method === "GET" && url.pathname === "/api/ponte/poll") {
      const agora = Date.now();
      const param = url.searchParams.get("cursor");
      const cur = param === null ? 0 : Number(param) || 0;
      // comandos sem resultado (claimed ou não) — o cursor NUNCA passa deles
      const naoConcluidos = comandos.filter((c) => c.id > cur && !resultados.has(c.id));
      // pendentes = sem resultado e SEM lease ativo (o relay não reentrega)
      const pendentes = comandos.filter(
        (c) => c.id > cur && !resultados.has(c.id) && !(claimed.get(c.id) > agora)
      );
      const entregues = pendentes.slice(0, 1); // um por poll (a fila enchendo)
      for (const c of entregues) claimed.set(c.id, agora + LEASE);
      const maiorEntregue = entregues.length ? entregues[entregues.length - 1].id : cur;
      const nextCursor = naoConcluidos.length
        ? Math.max(0, Math.min(...naoConcluidos.map((c) => c.id)) - 1)
        : Math.max(cur, maiorEntregue);
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({ ok: true, commands: entregues, nextCursor: nextCursor, pollMs: 300 })
      );
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/ponte/result") {
      let corpo = "";
      req.on("data", (d) => {
        corpo += d;
      });
      req.on("end", () => {
        try {
          const p = JSON.parse(corpo);
          resultados.set(p.id, { payload: p, em: Date.now() });
        } catch (_) {}
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      });
      return;
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: "rota não existe" }));
  });

  await new Promise((r) => servidor.listen(0, "127.0.0.1", r));
  const porta = servidor.address().port;

  const t0 = Date.now();
  const filho = spawn(
    process.execPath,
    [
      AGENT,
      "--server",
      "http://127.0.0.1:" + porta,
      "--token",
      "token-de-teste",
      "--auto",
      "--home",
      home,
    ],
    {
      env: Object.assign({}, process.env, { PONTE_HOME: dados }),
      stdio: ["ignore", "pipe", "pipe"],
    }
  );
  let saida = "";
  filho.stdout.on("data", (d) => (saida += d.toString()));
  filho.stderr.on("data", (d) => (saida += d.toString()));

  // espera os dois resultados chegarem
  const limite = Date.now() + LIMITE_MS + 10000;
  while (Date.now() < limite && !(resultados.has(1) && resultados.has(2))) {
    await sleep(100);
  }
  const decorrido = Date.now() - t0;

  try {
    filho.kill("SIGKILL");
  } catch (_) {}
  servidor.close();

  const r1 = resultados.get(1);
  const r2 = resultados.get(2);

  if (!r2) {
    falha("o comando_stop nunca chegou ao relay (resultado #2 ausente)");
    console.log(saida.slice(-2000));
    return;
  }
  if (!r2.payload.ok) {
    falha("o command_stop voltou com erro: " + JSON.stringify(r2.payload.error));
  } else if (!r2.payload.data || r2.payload.data.parou !== true) {
    falha("o command_stop não parou nada: " + JSON.stringify(r2.payload.data));
  }
  if (decorrido > LIMITE_MS) {
    falha(
      "o comando_stop levou " +
        Math.round(decorrido / 1000) +
        "s — o run_command provavelmente rodou até o fim (o poll ainda espera o comando)"
    );
  }
  if (!r1) {
    // o comando foi morto: o resultado do run_command pode não ter chegado
    // a tempo — mas o stop chegou, que é o que este teste prova.
    console.log(
      "NOTA: o resultado do run_command não chegou até o fim do teste (o comando foi morto — esperado)."
    );
  } else {
    if (!r1.payload.ok) {
      falha("o run_command voltou com erro: " + JSON.stringify(r1.payload.error));
    } else if (!r1.payload.data || r1.payload.data.paradoPorStop !== true) {
      falha(
        "o run_command NÃO foi marcado como parado pela IA: " + JSON.stringify(r1.payload.data)
      );
    }
    if (r1.payload.data && r1.payload.data.mortoPorTimeout) {
      falha("o run_command foi morto por TIMEOUT, não pelo command_stop");
    }
  }

  if (!process.exitCode) {
    console.log(
      "PASSOU — command_stop parou o comando em " +
        Math.round(decorrido / 1000) +
        "s (o comando levaria " +
        DURACAO_SLEEP +
        "s)"
    );
  }
}

main().catch((e) => {
  console.log("FALHOU (erro no teste): " + (e && e.stack ? e.stack : e));
  process.exit(1);
});
