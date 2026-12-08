import { NextRequest } from "next/server";
import {
  addChatMessage,
  chatSince,
  ErroPersistencia,
  isAdminAuthorized,
  LANE_RE,
} from "@/lib/ponte-store";

export const dynamic = "force-dynamic";

const MAX_BODY = 12_000_000; // 12 MB (imagem em base64 + folga do JSON)

// GET /api/ponte/chat/ai?lane=nome&since=N  (somente admin — x-ponte-admin)
// Devolve TODAS as mensagens da lane (user e ai) com id > since.
export async function GET(req: NextRequest) {
  const token = req.headers.get("x-ponte-admin");
  if (!isAdminAuthorized(token)) {
    return Response.json({ ok: false, error: "Não autorizado" }, { status: 401 });
  }
  const url = new URL(req.url);
  const laneParam = url.searchParams.get("lane");
  if (!laneParam || !LANE_RE.test(laneParam)) {
    return Response.json(
      { ok: false, error: 'Lane obrigatória — use a-z, 0-9, "-" e "_" (começando com letra ou número)' },
      { status: 400 }
    );
  }
  const lane = laneParam;
  const since = Math.max(0, parseInt(url.searchParams.get("since") ?? "0", 10) || 0);
  const messages = chatSince(since, lane);
  const lastId = messages.length ? messages[messages.length - 1].id : since;
  return new Response(JSON.stringify({ ok: true, messages, lastId, lane }), {
    status: 200,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

// POST /api/ponte/chat/ai  (somente admin — x-ponte-admin)
// Corpo: { lane, kind: "text"|"image", text?, image?: { mime, name, data } }
// A mensagem entra como from:"ai" na lane indicada.
export async function POST(req: NextRequest) {
  const token = req.headers.get("x-ponte-admin");
  if (!isAdminAuthorized(token)) {
    return Response.json({ ok: false, error: "Não autorizado" }, { status: 401 });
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
    lane?: string;
    kind?: "text" | "image";
    text?: string;
    image?: { mime?: string; name?: string; data?: string };
  };
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, error: "JSON inválido" }, { status: 400 });
  }
  if (!body.lane || !LANE_RE.test(body.lane)) {
    return Response.json(
      { ok: false, error: 'Lane ausente ou inválida — use a-z, 0-9, "-" e "_" (começando com letra ou número)' },
      { status: 400 }
    );
  }
  if (body.kind !== "text" && body.kind !== "image") {
    return Response.json({ ok: false, error: 'kind deve ser "text" ou "image"' }, { status: 400 });
  }
  try {
    const message = addChatMessage(
      body.lane,
      "ai",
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
