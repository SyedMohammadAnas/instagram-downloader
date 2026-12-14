import fs from "fs";
import path from "path";

import { fetchReelIdFromShareURL } from "@/features/instagram/utils";

import { INSTANOTES } from "./config";
import { saveCookies } from "./cookies";
import { DownloadError, downloadReelAudio } from "./downloader";
import { renderNote } from "./note";
import { canonicalUrl, isShareUrl, isShortcode, shortcodeFromUrl } from "./shortcode";
import { JobStore } from "./store";
import { CookieInput, Job, Transcript, VaultEntry } from "./types";
import { Vault } from "./vault";
import { transcribe } from "./worker";

export type IngestState = "queued" | "processing" | "saved" | "duplicate" | "failed";

export type JobView = {
  shortcode: string;
  url: string;
  state: IngestState;
  status: Job["status"] | "saved";
  error?: string;
  errorKind?: string;
  attempts: number;
  notePath?: string;
  title?: string;
  author?: string;
  hasSpeech?: boolean;
  updatedAt: string;
};

export class HttpError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

class InstaNotesService {
  readonly store = new JobStore();
  readonly vault = new Vault();
  private wake: (() => void) | null = null;
  private running = false;
  current: string | null = null;

  constructor() {
    this.vault.writeHub();
    void this.loop();
  }

  async resolveShortcode(input: string): Promise<string> {
    const trimmed = (input ?? "").trim();
    if (isShortcode(trimmed) && !trimmed.includes("/")) return trimmed;
    const direct = shortcodeFromUrl(trimmed);
    if (direct) return direct;
    if (isShareUrl(trimmed)) {
      const resolved = await fetchReelIdFromShareURL(trimmed).catch(() => null);
      if (resolved && isShortcode(resolved)) return resolved;
      throw new HttpError("Could not resolve that Instagram share link.", 422);
    }
    throw new HttpError("Not an Instagram post or reel link.", 400);
  }

  async ingest(input: string, cookies?: CookieInput[]): Promise<JobView & { duplicate: boolean; requeued: boolean }> {
    if (cookies) saveCookies(cookies);
    const shortcode = await this.resolveShortcode(input);

    const saved = this.vault.find(shortcode);
    if (saved) return { ...this.savedView(shortcode, saved), state: "duplicate", duplicate: true, requeued: false };

    const existing = this.store.get(shortcode);
    if (existing && ["queued", "downloading", "transcribing", "writing"].includes(existing.status)) {
      return { ...this.view(existing), duplicate: true, requeued: false };
    }

    const now = new Date().toISOString();
    // New reel, a failed one being retried by a fresh click, or a "done" one whose note was deleted.
    const job = this.store.upsert({
      shortcode,
      url: canonicalUrl(shortcode),
      status: "queued",
      attempts: 0,
      createdAt: now,
      updatedAt: now,
      source: existing ? "retry" : "new",
    });
    this.kick();
    return { ...this.view(job), duplicate: false, requeued: Boolean(existing) };
  }

  status(shortcode: string): JobView | null {
    const saved = this.vault.find(shortcode);
    const job = this.store.get(shortcode);
    if (job && job.status !== "done") return this.view(job);
    if (saved) return this.savedView(shortcode, saved);
    return job ? this.view(job) : null;
  }

  recent(limit = 30): JobView[] {
    return this.store.all().slice(0, limit).map((j) => this.status(j.shortcode) ?? this.view(j));
  }

  queueDepth(): number {
    return this.store.all().filter((j) => j.status !== "done" && j.status !== "failed").length;
  }

  async waitFor(shortcode: string, timeoutMs: number): Promise<JobView | null> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const view = this.status(shortcode);
      if (!view || view.state === "saved" || view.state === "duplicate" || view.state === "failed") return view;
      await sleep(1000);
    }
    return this.status(shortcode);
  }

  private view(job: Job): JobView {
    const state: IngestState =
      job.status === "queued"
        ? "queued"
        : job.status === "done"
          ? "saved"
          : job.status === "failed"
            ? "failed"
            : "processing";
    return {
      shortcode: job.shortcode,
      url: job.url,
      state,
      status: job.status,
      error: job.error,
      errorKind: job.errorKind,
      attempts: job.attempts,
      notePath: job.notePath,
      title: job.title,
      author: job.author,
      hasSpeech: job.hasSpeech,
      updatedAt: job.updatedAt,
    };
  }

  private savedView(shortcode: string, entry: VaultEntry): JobView {
    return {
      shortcode,
      url: canonicalUrl(shortcode),
      state: "saved",
      status: "saved",
      attempts: this.store.get(shortcode)?.attempts ?? 0,
      notePath: entry.path,
      title: entry.title,
      author: entry.author,
      hasSpeech: entry.hasSpeech,
      updatedAt: entry.saved,
    };
  }

  private kick() {
    this.wake?.();
  }

  // One job at a time: the GPU is shared and Instagram dislikes bursts.
  private async loop() {
    if (this.running) return;
    this.running = true;
    for (;;) {
      const job = this.store.nextRunnable();
      if (!job) {
        const next = this.store
          .all()
          .filter((j) => j.status === "queued" && j.notBefore)
          .map((j) => Date.parse(j.notBefore!))
          .sort((a, b) => a - b)[0];
        await new Promise<void>((resolve) => {
          this.wake = resolve;
          if (next) setTimeout(resolve, Math.max(500, next - Date.now()));
        });
        this.wake = null;
        continue;
      }
      this.current = job.shortcode;
      await this.process(job.shortcode);
      this.current = null;
      await sleep(INSTANOTES.pauseBetweenJobsMs);
    }
  }

  private async process(shortcode: string) {
    const workDir = path.join(INSTANOTES.workDir, shortcode);
    const job = this.store.update(shortcode, { status: "downloading", error: undefined, errorKind: undefined, notBefore: undefined })!;
    job.attempts += 1;
    this.store.upsert(job);
    const started = Date.now();
    try {
      const download = await downloadReelAudio(shortcode);
      console.log(`[instanotes] ${shortcode} downloaded via ${download.meta.downloader} (${download.audioFiles.length} clip(s))`);

      this.store.update(shortcode, { status: "transcribing", author: download.meta.username });
      const clips: Transcript[] = [];
      for (const file of download.audioFiles) clips.push(await transcribe(file));

      this.store.update(shortcode, { status: "writing" });
      const savedAt = new Date();
      const { title, body } = renderNote(download.meta, clips, savedAt);
      const entry = this.vault.writeReel(shortcode, download.meta.username, savedAt, body);

      this.store.update(shortcode, {
        status: "done",
        notePath: entry.path,
        title,
        author: download.meta.username,
        hasSpeech: clips.some((c) => c.hasSpeech),
      });
      console.log(`[instanotes] ${shortcode} saved -> ${entry.path} in ${((Date.now() - started) / 1000).toFixed(1)}s`);
    } catch (error: any) {
      const kind = error instanceof DownloadError ? error.kind : "transient";
      const message = error?.message ?? String(error);
      const current = this.store.get(shortcode)!;
      if (kind === "transient" && current.attempts < INSTANOTES.maxAutoAttempts) {
        this.store.update(shortcode, {
          status: "queued",
          error: `${message} (retrying automatically)`,
          errorKind: kind,
          notBefore: new Date(Date.now() + INSTANOTES.retryDelayMs).toISOString(),
        });
      } else {
        this.store.update(shortcode, { status: "failed", error: message, errorKind: kind });
      }
      console.error(`[instanotes] ${shortcode} attempt ${current.attempts} failed (${kind}): ${message}`);
    } finally {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  }
}

const globalRef = globalThis as unknown as { __instanotes?: InstaNotesService };

export function service(): InstaNotesService {
  if (!globalRef.__instanotes) globalRef.__instanotes = new InstaNotesService();
  return globalRef.__instanotes;
}
