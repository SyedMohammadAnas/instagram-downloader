import { ReelMeta, Segment, Transcript } from "./types";

const q = (value: unknown) => JSON.stringify(value ?? "");

// Calendar date (YYYY-MM-DD) in the configured TZ, so notes file under the owner's local day.
export function localDate(value: Date | string): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return d.toLocaleDateString("en-CA", { timeZone: process.env.TZ || "UTC" });
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

export function hashtags(caption: string): string[] {
  const found = caption.match(/#[\p{L}\p{N}_]+/gu) ?? [];
  return Array.from(new Set(found.map((t) => t.slice(1).toLowerCase())));
}

export function titleFrom(meta: ReelMeta): string {
  const line = meta.caption
    .split("\n")
    .map((l) => l.replace(/#[\p{L}\p{N}_]+/gu, "").replace(/@[\w.]+/g, "").trim())
    .find((l) => l.length > 0);
  const base = line ? line : `Reel by @${meta.username || "unknown"}`;
  return base.length > 90 ? `${base.slice(0, 87).trimEnd()}...` : base;
}

// Merge Whisper segments into ~30 s paragraphs, each led by its start time, so agents get
// readable prose that can still be cited by timestamp.
function paragraphs(segments: Segment[]): string[] {
  const out: string[] = [];
  let start = -1;
  let buffer: string[] = [];
  const push = () => {
    if (buffer.length) out.push(`**[${formatClock(start)}]** ${buffer.join(" ")}`);
    buffer = [];
    start = -1;
  };
  segments.forEach((seg) => {
    const text = seg.text.trim();
    if (!text) return;
    if (start < 0) start = seg.start;
    buffer.push(text);
    if (seg.end - start >= 30 || (/[.!?]$/.test(text) && seg.end - start >= 20)) push();
  });
  push();
  return out;
}

export function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "unknown";
}

export function renderNote(meta: ReelMeta, clips: Transcript[], savedAt: Date): { title: string; body: string } {
  const title = titleFrom(meta);
  const saved = savedAt.toISOString();
  const day = localDate(savedAt);
  const posted = meta.postedAt ? localDate(meta.postedAt) : null;
  const duration = clips.reduce((sum, c) => sum + (c.duration || 0), 0);
  const hasSpeech = clips.some((c) => c.hasSpeech);
  const language = clips.find((c) => c.hasSpeech && c.language)?.language ?? clips[0]?.language ?? null;
  const tags = hashtags(meta.caption);
  const author = meta.username ? `@${meta.username}` : "unknown";
  const profile = meta.username ? `https://www.instagram.com/${meta.username}/` : meta.url;

  const front = [
    "---",
    "tags:",
    "  - instanotes",
    "  - reel",
    hasSpeech ? null : "  - no-speech",
    `aliases: [${q(`${meta.shortcode}`)}]`,
    `date: ${day}`,
    `updated: ${day}`,
    `title: ${q(title)}`,
    `shortcode: ${q(meta.shortcode)}`,
    `url: ${q(meta.url)}`,
    `author: ${q(meta.username)}`,
    `author_name: ${q(meta.displayName)}`,
    `posted: ${posted ?? '""'}`,
    `saved: ${q(saved)}`,
    `duration_sec: ${Math.round(duration)}`,
    `language: ${q(language ?? "")}`,
    `has_speech: ${hasSpeech}`,
    `clips: ${clips.length}`,
    `hashtags: [${tags.map(q).join(", ")}]`,
    `downloader: ${q(meta.downloader)}`,
    "---",
  ].filter((l) => l !== null);

  const lines: string[] = [
    ...(front as string[]),
    `# ${title}`,
    "",
    "Up: [[InstaNotes]]",
    "",
    "> [!info] Source",
    `> [${author}](${profile})${meta.displayName ? ` (${meta.displayName})` : ""} · posted ${posted ?? "unknown"} · ${formatClock(duration)} · ${language ?? "?"} · [Open on Instagram](${meta.url})`,
    "",
    "## Caption",
    "",
    meta.caption.trim() || "_No caption._",
    "",
    "## Transcript",
    "",
  ];

  if (!hasSpeech) {
    lines.push("> [!warning] No speech detected", "> The audio is music or silence. Only the caption above carries information.", "");
  } else {
    clips.forEach((clip, i) => {
      if (clips.length > 1) lines.push(`### Clip ${i + 1} of ${clips.length}`, "");
      if (!clip.hasSpeech) {
        lines.push("_No speech in this clip._", "");
      } else {
        paragraphs(clip.segments).forEach((p) => lines.push(p, ""));
      }
    });
  }

  return { title, body: lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n" };
}
