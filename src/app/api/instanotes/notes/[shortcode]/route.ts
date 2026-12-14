import { CORS_HEADERS, unauthorized } from "@/features/instanotes/auth";
import { service } from "@/features/instanotes/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Returns the saved note as markdown.
export async function GET(request: Request, { params }: { params: { shortcode: string } }) {
  const denied = unauthorized(request);
  if (denied) return denied;
  const note = service().vault.read(params.shortcode);
  if (!note) return new Response("Not found\n", { status: 404, headers: CORS_HEADERS });
  return new Response(note, { headers: { ...CORS_HEADERS, "content-type": "text/markdown; charset=utf-8" } });
}
