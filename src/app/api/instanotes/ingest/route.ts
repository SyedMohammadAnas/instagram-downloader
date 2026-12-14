import { CORS_HEADERS, json, unauthorized } from "@/features/instanotes/auth";
import { HttpError, service } from "@/features/instanotes/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

// POST { url, cookies?, wait? }  wait = seconds to block until the note exists (for agents/CLI).
export async function POST(request: Request) {
  const denied = unauthorized(request);
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  if (!body?.url || typeof body.url !== "string") return json({ error: "Body must include url." }, 400);

  try {
    const svc = service();
    const result = await svc.ingest(body.url, Array.isArray(body.cookies) ? body.cookies : undefined);
    const waitSeconds = Math.min(Math.max(Number(body.wait) || 0, 0), 900);
    if (!waitSeconds) return json(result, result.duplicate ? 200 : 202);

    const final = (await svc.waitFor(result.shortcode, waitSeconds * 1000)) ?? result;
    const note = final.state === "saved" || final.state === "duplicate" ? svc.vault.read(result.shortcode) : undefined;
    return json({ ...final, duplicate: result.duplicate, note }, 200);
  } catch (error: any) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    console.error("[instanotes] ingest error", error);
    return json({ error: "Internal error." }, 500);
  }
}
