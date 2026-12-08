import { NextRequest } from "next/server";
import { isAdminAuthorized, laneForAgent, ponte, readChatImage } from "@/lib/ponte-store";

export const dynamic = "force-dynamic";

// GET /api/ponte/chat/image?id=N
// Bytes crus da imagem da mensagem N. Autoriza:
//  - admin (x-ponte-admin): qualquer imagem;
//  - agente (x-ponte-token): só as da PRÓPRIA lane.
export async function GET(req: NextRequest) {
  const admin = req.headers.get("x-ponte-admin");
  const agent = req.headers.get("x-ponte-token");
  const ehAdmin = isAdminAuthorized(admin);
  const lane = laneForAgent(agent);
  if (!ehAdmin && !lane) {
    return Response.json({ ok: false, error: "Não autorizado" }, { status: 401 });
  }

  const url = new URL(req.url);
  const rawId = url.searchParams.get("id") ?? "";
  // Só inteiro positivo — nada de "12/../../etc/passwd" virar caminho.
  if (!/^\d{1,12}$/.test(rawId)) {
    return Response.json({ ok: false, error: "id inválido" }, { status: 400 });
  }
  const id = parseInt(rawId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    return Response.json({ ok: false, error: "id inválido" }, { status: 400 });
  }

  const s = ponte();
  const msg = s.chat.find((m) => m.id === id && m.kind === "image");
  if (!msg) {
    return Response.json({ ok: false, error: "Imagem não encontrada" }, { status: 404 });
  }
  // Agente só vê imagem da própria lane (admin vê todas).
  if (!ehAdmin && msg.lane !== lane) {
    return Response.json({ ok: false, error: "Imagem de outra lane" }, { status: 403 });
  }

  const img = readChatImage(id, ehAdmin ? undefined : lane ?? undefined);
  if (!img) {
    return Response.json({ ok: false, error: "Imagem não encontrada" }, { status: 404 });
  }
  return new Response(img.data, {
    status: 200,
    headers: {
      "content-type": img.mime,
      "content-length": String(img.data.length),
      "cache-control": "no-store",
    },
  });
}
