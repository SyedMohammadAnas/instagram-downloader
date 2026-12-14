# InstaNotes (Instagram reel → transcript → Obsidian)

This repo also runs **InstaNotes**: click a button beside Instagram's Share icon (or run `instanotes <link>`), and the homelab downloads only the reel's audio, transcribes it with Whisper, and saves it as a note in an Obsidian vault that AI agents can search through an Obsidian MCP server.

```
browser extension / instanotes CLI ──X-Api-Key──▶ Next.js API (/api/instanotes/*)
                                                    │  queue (1 job at a time, dedup by shortcode)
                                                    │  yt-dlp audio-only → yt-dlp + browser cookies → original GraphQL scraper
                                                    ▼
                                       Whisper worker (faster-whisper, GPU, CPU fallback)
                                                    ▼
                                  Obsidian vault  Reels/YYYY-MM/<date>-<author>-<shortcode>.md
                                                    ▼
                                  obsidian-mcp-server (SSE) ◀── AI agents
```

## Run it

```bash
cp .env.example .env            # set INSTANOTES_API_KEY (openssl rand -hex 32), vault dir, bind IP, TZ
mkdir -p data/work data/state   # owned by uid 1000
docker compose up -d --build
curl http://127.0.0.1:3389/api/instanotes/health
```

Services: `instanotes-api` (this Next.js app + yt-dlp + ffmpeg, port 3389), `instanotes-worker` (Whisper, needs an NVIDIA GPU or `WHISPER_DEVICE=cpu`), `instanotes-mcp` (Obsidian MCP over the vault, port 8389, SSE at `/sse`).

## API (all routes need `X-Api-Key`, except health)

| Route | What it does |
|---|---|
| `POST /api/instanotes/ingest` `{url, cookies?, wait?}` | Queue a reel. Returns `state`: `queued`, `processing`, `saved`, `duplicate`, `failed`. `wait` (seconds) blocks until the note exists and returns it as `note`. |
| `GET /api/instanotes/jobs?ids=A,B` | Status of specific reels; without `ids`, recent jobs and queue depth. |
| `GET /api/instanotes/notes/<shortcode>` | The saved note as markdown. |
| `GET /api/instanotes/health` | Queue depth, saved count, worker status. |

Rules: one job at a time with a pause between jobs; a reel whose note exists in the vault is a duplicate (delete the note to redo it); a reel already in the queue is not queued twice; failed reels retry once automatically, and clicking again retries them; image-only posts fail with "no video".

## Browser extension (Firefox + Chrome/Brave)

```bash
cd extension
cp config.example.json config.local.json   # API address + key baked in as defaults (git-ignored)
node build.mjs                             # → dist/firefox and dist/chrome
```

- Chrome/Brave: `chrome://extensions` → Developer mode → Load unpacked → `extension/dist/chrome`.
- Firefox: `about:debugging#/runtime/this-firefox` → Load Temporary Add-on → `extension/dist/firefox/manifest.json` (gone after restart). For a permanent install, sign it as unlisted: `npx web-ext sign --channel=unlisted --source-dir dist/firefox --api-key=... --api-secret=...` with keys from addons.mozilla.org → Developer Hub → Manage API Keys.
- Open the extension settings once and click **Save and allow access** so the browser lets it reach the API.

## CLI for agents

`scripts/instanotes <link>` ingests a reel, waits, and prints the note (config in `~/.config/instanotes/config.json`). `docs/instanotes-agent-skill.md` is a Claude Code skill that tells agents to use it when a link is pasted in chat.

---

# Instagram Videos Downloader

A simple website/API for downloading Instagram videos, built with Next.js. It works seamlessly and allows you to download videos with no hassle.


## Description

This website allows you to easily download Instagram videos in MP4 format. Simply paste the URL of any public Instagram post, and you'll receive the video file. There's also an API that you can integrate into your own applications to download Instagram videos programmatically. The API returns JSON responses with the video URL and other metadata.

_Note: Instagram Stories aren't supported._

You can preview and try the website live on Vercel here: [instagram-reels-downloader-tau.vercel.app](https://instagram-reels-downloader-tau.vercel.app/)

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/riad-azz/Instagram-reels-downloader.git
```

### 2. Install dependencies

```bash
cd Instagram-reels-downloader
npm install
```

### 3. Start the server

For development:

```bash
npm run dev
```

For production (build and start):

```bash
npm run build
npm run start
```

### 4. Docker deployment

Build and run with Docker:

```bash
docker build -t instagram-downloader .
docker run -p 3000:3000 instagram-downloader
```

With environment variables:

```bash
docker run -p 3000:3000 -e USE_UPSTASH="true" -e UPSTASH_REDIS_REST_URL="your-url" -e UPSTASH_REDIS_REST_TOKEN="your-token" instagram-downloader
```

### Endpoint: `/api/video?postUrl={POST_URL}&enhanced={BOOLEAN}`

Parameters:

- `postUrl` : Instagram post or reel link **(required)**.
- `enhanced` : Return enhanced response format **(optional, default: false)**.

#### GET Request examples

**Standard Response:**
```bash
curl -i "http://localhost:3000/api/video?postUrl=https://www.instagram.com/reel/DCUBzY0yiKK/"
```

**Enhanced Response:**
```bash
curl -i "http://localhost:3000/api/video?postUrl=https://www.instagram.com/reel/DCUBzY0yiKK/&enhanced=true"
```

#### Standard API Response

```json
{
  "status": "success",
  "data": {
    "filename": "ig-downloader-1712666263.mp4",
    "width": "640",
    "height": "640",
    "videoUrl": "https://scontent.cdninstagram.com/o1/v/t16/f1/m84/E84E5DFC48EA8...etc"
  }
}
```

#### Enhanced API Response

```json
{
  "success": true,
  "message": "success",
  "data": {
    "url": "https://www.instagram.com/reel/DCUBzY0yiKK/",
    "source": "instagram",
    "title": "Video caption text...",
    "author": "Author Name",
    "shortcode": "DCUBzY0yiKK",
    "view_count": null,
    "like_count": 41670,
    "thumbnail": "https://scontent.cdninstagram.com/...",
    "duration": 53,
    "owner": {
      "username": "username",
      "profile_pic_url": "https://instagram.fhan17-1.fna.fbcdn.net/...",
      "full_name": "Full Name",
      "is_verified": true,
      "is_private": false
    },
    "medias": [
      {
        "id": "3666432237498452700_4279328167",
        "url": "https://instagram.fhan17-1.fna.fbcdn.net/...",
        "thumbnail": "https://scontent.cdninstagram.com/...",
        "quality": "1080x1920p",
        "resolution": "1080x1920",
        "duration": 53,
        "is_audio": true,
        "type": "video",
        "extension": "mp4"
      }
    ],
    "type": "single",
    "error": false
  },
  "timestamp": "2025-01-21T16:04:32.227Z"
}
```

## Rate Limiter - Upstash

To optimize API performance and reduce the load, rate limiting has been implemented using Upstash. This limits the number of requests to the API within a specific time frame to avoid service disruptions.

To enable rate limiting, follow these steps:

1. Create an account on [upstash.com](https://upstash.com/).
2. Create a new Redis database.
3. Click on the newly created database.
4. Under "REST API", click on `.env` and copy the provided variables.
5. Create a `.env.local` file in the root directory.
6. Paste the variables into the `.env.local` file and add the following line:
   ```env
   USE_UPSTASH="true"
   UPSTASH_REDIS_REST_URL="YOUR-UPSTASH-URL"
   UPSTASH_REDIS_REST_TOKEN="YOUR-UPSTASH-TOKEN"
   ```

All rate-limit configurations can be found in `src/features/ratelimit/constants.ts`.

If you want to change the identifier (default is IP), you can modify it in `src/middleware.ts`.

## License

This project is licensed under the **Apache License 2.0**. See the LICENSE.md file for details.
