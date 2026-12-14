import { CORS_HEADERS, json, unauthorized } from "@/features/instanotes/auth";
import { service } from "@/features/instanotes/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

// GET ?ids=CODE1,CODE2 for specific reels, or no ids for the most recent jobs.
export async function GET(request: Request) {
  const denied = unauthorized(request);
  if (denied) return denied;

  const svc = service();
  const ids = new URL(request.url).searchParams.get("ids");
  if (ids) {
    const jobs = ids
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
      .slice(0, 100)
      .map((id) => svc.status(id) ?? { shortcode: id, state: "unknown" });
    return json({ jobs });
  }
  return json({ jobs: svc.recent(50), current: svc.current, queued: svc.queueDepth() });
}
