import { json } from "@/features/instanotes/auth";
import { service } from "@/features/instanotes/service";
import { workerHealth } from "@/features/instanotes/worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Unauthenticated liveness probe. Touching service() also starts the queue after a restart.
export async function GET() {
  const svc = service();
  return json({
    ok: true,
    service: "instanotes",
    queued: svc.queueDepth(),
    current: svc.current,
    savedReels: svc.vault.list().length,
    worker: await workerHealth(),
  });
}
