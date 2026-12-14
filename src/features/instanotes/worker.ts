import { INSTANOTES } from "./config";
import { Transcript } from "./types";

// The Whisper worker shares the /work volume, so we send a path instead of uploading bytes.
export async function transcribe(audioPath: string): Promise<Transcript> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), INSTANOTES.transcribeTimeoutMs);
  try {
    const res = await fetch(`${INSTANOTES.workerUrl}/transcribe`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: audioPath }),
      signal: controller.signal,
      cache: "no-store",
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Whisper worker ${res.status}: ${body?.detail ?? "unknown error"}`);
    return {
      language: body.language ?? null,
      languageProbability: body.language_probability ?? null,
      duration: body.duration ?? 0,
      hasSpeech: Boolean(body.has_speech),
      segments: body.segments ?? [],
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function workerHealth(): Promise<unknown> {
  try {
    const res = await fetch(`${INSTANOTES.workerUrl}/health`, {
      signal: AbortSignal.timeout(3000),
      // Next.js caches fetch() in route handlers by default; health must always be live.
      cache: "no-store",
    });
    return await res.json();
  } catch (error: any) {
    return { ok: false, error: error?.message ?? String(error) };
  }
}
