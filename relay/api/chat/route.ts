import { NextRequest } from "next/server";
import {
  addChatMessage,
  chatSince,
  ErroPersistencia,
  isAgentAuthorized,
  laneForAgent,
} from "@/lib/ponte-store";

export const dynamic = "force-dynamic";

const MAX_BODY = 12_000_000; // 12 MB (imagem em base64 + folga do JSON)

// GET /api/ponte/chat?since=N  (agente, header x-ponte-token)
// Devolve TODAS as mensagens da lane do token (user e ai) com id > since.
// NÃO chama markSeen: quem prova presença da máquina é o /poll do agent.js
// (o app pode estar aberto com o agente parado — o /status mentiria).
export async function GET(req: NextRequest) {
  const token = req.headers.get("x-ponte-token");
  const lane = laneForAgent(token);
  if (!isAgentAuthorized(token) || !lane) {
    return Response.json({ ok: false, error: "Token inválido ou ausente" }, { status: 401 });
  }
  const url = new URL(req.url);
  const since = Math.max(0, parseInt(url.searchParams.get("since") ?? "0", 10) || 0);
  const messages = chatSince(since, lane);
  // Mesmo critério de /results: cursor só avança com mensagem nova.
  const lastId = messages.length ? messages[messages.length - 1].id : since;
  return new Response(JSON.stringify({ ok: true, messages, lastId, lane }), {
    status: 200,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

// POST /api/ponte/chat  (agente, header x-ponte-token)
// Corpo: { kind: "text"|"image", text?: string, image?: { mime, name, data } }
// A mensagem entra como from:"user" na lane do token. Também NÃO marca
// presença — enviar mensagem não significa que o agent.js está rodando.
export async function POST(req: NextRequest) {
  const token = req.headers.get("x-ponte-token");
  const lane = laneForAgent(token);
  if (!isAgentAuthorized(token) || !lane) {
    return Response.json({ ok: false, error: "Token inválido ou ausente" }, { status: 401 });
  }
  const len = parseInt(req.headers.get("content-length") ?? "0", 10);
  if (len > MAX_BODY) {
    return Response.json({ ok: false, error: "Corpo grande demais (limite 12 MB)" }, { status: 413 });
  }
  if (!len && (req.headers.get("transfer-encoding") ?? "").toLowerCase().includes("chunked")) {
    return Response.json(
      { ok: false, error: "Chunked sem content-length não é aceito (limite não verificável)" },
      { status: 411 }
    );
  }
  const raw = await req.text();
  if (raw.length > MAX_BODY) {
    return Response.json({ ok: false, error: "Corpo grande demais (limite 12 MB)" }, { status: 413 });
  }
  let body: {
    kind?: "text" | "image";
    text?: string;
    image?: { mime?: string; name?: string; data?: string };
  };
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, error: "JSON inválido" }, { status: 400 });
  }
  if (body.kind !== "text" && body.kind !== "image") {
    return Response.json({ ok: false, error: 'kind deve ser "text" ou "image"' }, { status: 400 });
  }
  try {
    const message = addChatMessage(
      lane,
      "user",
      body.kind,
      body.text,
      body.kind === "image"
        ? {
            mime: String(body.image?.mime ?? ""),
            name: String(body.image?.name ?? "imagem"),
            data: String(body.image?.data ?? ""),
          }
        : undefined
    );
    return Response.json({ ok: true, message });
  } catch (e) {
    const status = e instanceof ErroPersistencia ? 503 : 400;
    return Response.json(
      { ok: false, error: e instanceof Error ? e.message : "Erro ao enviar mensagem" },
      { status }
    );
  }
}
