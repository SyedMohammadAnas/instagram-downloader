export type JobStatus =
  | "queued"
  | "downloading"
  | "transcribing"
  | "writing"
  | "done"
  | "failed";

export type Job = {
  shortcode: string;
  url: string;
  status: JobStatus;
  attempts: number;
  createdAt: string;
  updatedAt: string;
  // Earliest time a queued retry may start (ISO); unset means now.
  notBefore?: string;
  error?: string;
  // "permanent" failures (not a video, deleted) are not retried automatically.
  errorKind?: "permanent" | "transient";
  notePath?: string;
  title?: string;
  author?: string;
  hasSpeech?: boolean;
  source?: string;
};

export type CookieInput = {
  name: string;
  value: string;
  domain: string;
  path?: string;
  secure?: boolean;
  httpOnly?: boolean;
  expirationDate?: number;
};

export type ReelMeta = {
  shortcode: string;
  url: string;
  caption: string;
  username: string;
  displayName: string;
  postedAt: string | null;
  likeCount: number | null;
  commentCount: number | null;
  thumbnail: string | null;
  downloader: "yt-dlp" | "yt-dlp+cookies" | "graphql-fallback";
};

export type Segment = { start: number; end: number; text: string };

export type Transcript = {
  language: string | null;
  languageProbability: number | null;
  duration: number;
  hasSpeech: boolean;
  segments: Segment[];
};

export type VaultEntry = {
  shortcode: string;
  path: string; // vault-relative, e.g. Reels/2026-12/2026-12-15-user-CODE.md
  title: string;
  author: string;
  saved: string;
  hasSpeech: boolean;
};
