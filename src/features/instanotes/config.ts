import path from "path";

// All InstaNotes settings come from the environment so the same image runs anywhere.
const env = (key: string, fallback: string) => process.env[key] ?? fallback;

export const INSTANOTES = {
  apiKey: env("INSTANOTES_API_KEY", ""),
  vaultDir: env("INSTANOTES_VAULT_DIR", "/vault"),
  workDir: env("INSTANOTES_WORK_DIR", "/work"),
  stateDir: env("INSTANOTES_STATE_DIR", "/state"),
  workerUrl: env("INSTANOTES_WORKER_URL", "http://worker:8000"),
  ytdlpBin: env("INSTANOTES_YTDLP_BIN", "yt-dlp"),
  ffmpegBin: env("INSTANOTES_FFMPEG_BIN", "ffmpeg"),
  // Pause between jobs so a batch of clicks does not look like a scraper burst.
  pauseBetweenJobsMs: Number(env("INSTANOTES_PAUSE_MS", "4000")),
  downloadTimeoutMs: Number(env("INSTANOTES_DOWNLOAD_TIMEOUT_MS", "180000")),
  transcribeTimeoutMs: Number(env("INSTANOTES_TRANSCRIBE_TIMEOUT_MS", "900000")),
  maxAutoAttempts: Number(env("INSTANOTES_MAX_AUTO_ATTEMPTS", "2")),
  retryDelayMs: Number(env("INSTANOTES_RETRY_DELAY_MS", "60000")),
  // Folder inside the vault that holds one note per reel.
  reelsFolder: "Reels",
  hubNote: "InstaNotes.md",
};

export const jobsFile = () => path.join(INSTANOTES.stateDir, "jobs.json");
export const cookiesFile = () => path.join(INSTANOTES.stateDir, "ig-cookies.txt");
