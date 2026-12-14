import fs from "fs";
import path from "path";
import { Readable } from "stream";
import { pipeline } from "stream/promises";

import { getEnhancedVideoInfo } from "@/features/instagram";

import { INSTANOTES, cookiesFile } from "./config";
import { cookiesAvailable } from "./cookies";
import { run } from "./exec";
import { canonicalUrl } from "./shortcode";
import { ReelMeta } from "./types";

export class DownloadError extends Error {
  constructor(message: string, public kind: "permanent" | "transient") {
    super(message);
  }
}

export type Download = { meta: ReelMeta; audioFiles: string[] };

function classify(stderr: string): DownloadError {
  const s = stderr.toLowerCase();
  // Keep just the first sentence of yt-dlp's last ERROR line (it appends long FAQ advice).
  const errorLine = stderr.trim().split("\n").filter((l) => l.includes("ERROR")).pop() ?? stderr.trim().slice(-300);
  const tail = errorLine.replace(/^ERROR:\s*(\[[^\]]+\]\s*[\w-]+:\s*)?/, "").split(/(?<=\.)\s/)[0];
  if (/no video|no video formats|there is no video|not a video/.test(s)) {
    return new DownloadError("This post has no video to transcribe.", "permanent");
  }
  if (/\b404\b|not found|has been removed|unavailable|deleted|unsupported url/.test(s)) {
    return new DownloadError("Reel not found or no longer available.", "permanent");
  }
  if (/login|log in|cookies|rate.?limit|\b429\b|empty media response|private|checkpoint/.test(s)) {
    return new DownloadError(`Instagram wants a login, rate-limited us, or the reel does not exist (${tail})`, "transient");
  }
  return new DownloadError(`Download failed: ${tail}`, "transient");
}

function toIsoDate(timestamp?: number | null, uploadDate?: string | null): string | null {
  if (timestamp) return new Date(timestamp * 1000).toISOString();
  if (uploadDate && /^\d{8}$/.test(uploadDate)) {
    return `${uploadDate.slice(0, 4)}-${uploadDate.slice(4, 6)}-${uploadDate.slice(6, 8)}T00:00:00.000Z`;
  }
  return null;
}

async function ytdlp(shortcode: string, dir: string, withCookies: boolean): Promise<Download> {
  const args = [
    "--no-warnings",
    "--no-progress",
    "--ignore-config",
    // Audio-only stream first; only fall back to a muxed file when no audio-only one exists.
    "-f",
    "ba/b",
    "-x",
    "--audio-format",
    "m4a",
    "--write-info-json",
    "--no-write-playlist-metafiles",
    "-o",
    path.join(dir, "clip-%(playlist_index|1)s.%(ext)s"),
  ];
  if (withCookies) {
    // yt-dlp rewrites the cookie jar on exit, so give it a throwaway copy.
    const copy = path.join(dir, "cookies.txt");
    fs.copyFileSync(cookiesFile(), copy);
    fs.chmodSync(copy, 0o600);
    args.push("--cookies", copy);
  }
  args.push(canonicalUrl(shortcode));

  const result = await run(INSTANOTES.ytdlpBin, args, INSTANOTES.downloadTimeoutMs, dir);
  fs.rmSync(path.join(dir, "cookies.txt"), { force: true });
  if (result.timedOut) throw new DownloadError("Download timed out.", "transient");

  const files = fs.readdirSync(dir);
  const audioFiles = files
    .filter((f) => /^clip-\d+\.m4a$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]))
    .map((f) => path.join(dir, f));
  if (result.code !== 0 || audioFiles.length === 0) throw classify(result.stderr);

  const infoFile = files.find((f) => /^clip-\d+\.info\.json$/.test(f));
  const info = infoFile ? JSON.parse(fs.readFileSync(path.join(dir, infoFile), "utf8")) : {};
  return {
    audioFiles,
    meta: {
      shortcode,
      url: canonicalUrl(shortcode),
      caption: info.description ?? "",
      username: info.channel ?? info.uploader_id ?? "",
      displayName: info.uploader ?? "",
      postedAt: toIsoDate(info.timestamp, info.upload_date),
      likeCount: info.like_count ?? null,
      commentCount: info.comment_count ?? null,
      thumbnail: info.thumbnail ?? null,
      downloader: withCookies ? "yt-dlp+cookies" : "yt-dlp",
    },
  };
}

// Last resort: the repo's original GraphQL/HTML scraper finds a video URL, ffmpeg keeps the audio.
async function graphqlFallback(shortcode: string, dir: string): Promise<Download> {
  const info = await getEnhancedVideoInfo(shortcode, canonicalUrl(shortcode));
  const media = info.medias.find((m) => m.type === "audio") ?? info.medias.find((m) => m.type === "video");
  if (!media?.url) throw new DownloadError("The fallback scraper found no video URL.", "transient");

  const raw = path.join(dir, "fallback-source");
  const res = await fetch(media.url, { cache: "no-store" }); // never put videos in Next's fetch cache
  if (!res.ok || !res.body) throw new DownloadError(`Fallback download failed (${res.status}).`, "transient");
  await pipeline(Readable.fromWeb(res.body as any), fs.createWriteStream(raw));

  const out = path.join(dir, "clip-1.m4a");
  const ff = await run(
    INSTANOTES.ffmpegBin,
    ["-hide_banner", "-loglevel", "error", "-y", "-i", raw, "-vn", "-c:a", "aac", "-b:a", "96k", out],
    INSTANOTES.downloadTimeoutMs
  );
  fs.rmSync(raw, { force: true });
  if (ff.code !== 0) throw new DownloadError(`ffmpeg could not extract audio: ${ff.stderr.slice(-200)}`, "transient");

  return {
    audioFiles: [out],
    meta: {
      shortcode,
      url: canonicalUrl(shortcode),
      caption: info.title ?? "",
      username: info.owner?.username ?? "",
      displayName: info.owner?.full_name ?? info.author ?? "",
      postedAt: null,
      likeCount: info.like_count ?? null,
      commentCount: null,
      thumbnail: info.thumbnail ?? null,
      downloader: "graphql-fallback",
    },
  };
}

function resetDir(dir: string) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

// Anonymous yt-dlp, then yt-dlp with the browser's cookies, then the repo's own scraper.
export async function downloadReelAudio(shortcode: string): Promise<Download> {
  const dir = path.join(INSTANOTES.workDir, shortcode);
  const errors: DownloadError[] = [];

  resetDir(dir);
  try {
    return await ytdlp(shortcode, dir, false);
  } catch (error: any) {
    errors.push(error instanceof DownloadError ? error : new DownloadError(String(error), "transient"));
    if (errors[0].kind === "permanent") throw errors[0];
  }

  if (cookiesAvailable()) {
    resetDir(dir);
    try {
      return await ytdlp(shortcode, dir, true);
    } catch (error: any) {
      errors.push(error instanceof DownloadError ? error : new DownloadError(String(error), "transient"));
    }
  }

  resetDir(dir);
  try {
    return await graphqlFallback(shortcode, dir);
  } catch (error: any) {
    console.error(`[instanotes] ${shortcode} graphql fallback failed:`, error?.message ?? error);
  }

  throw errors[errors.length - 1];
}
