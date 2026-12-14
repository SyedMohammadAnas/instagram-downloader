---
name: instanotes
description: Pull knowledge from Instagram reels. Use whenever the user pastes an instagram.com link (reel, /p/, /reels/, /share/) and wants to know what it says, or asks about something they "saw in a reel" / "saved to InstaNotes" / "learned from Instagram". Transcribes the reel on the homelab, saves it to the InstaNotes Obsidian vault, and returns the transcript so you can answer in chat.
---

# InstaNotes

Anas saves Instagram reels as Obsidian notes (one note per reel: caption + timestamped Whisper transcript). Two ways in, both land in the same vault and both skip duplicates:

- Browser button beside Instagram's Share icon (extension).
- The `instanotes` command on this laptop (what you use).

## A link was pasted in chat

1. Run it and wait (transcription takes ~20-90 s; first run after idle loads the model):
   ```bash
   instanotes "<instagram url>"
   ```
   Use a Bash timeout of 660000 ms. Output is the full note markdown (frontmatter + `## Caption` + `## Transcript`). If the reel was saved before, it returns the existing note immediately (no re-download).
2. Answer from the transcript and caption. Cite the reel URL and timestamps like `[1:05]` when quoting.
3. If it prints `failed: ...`, quote the error. `no video` = image post (nothing to transcribe). Login/rate-limit errors usually clear on retry in a few minutes, or when Anas clicks the browser button once (that refreshes the Instagram cookies on the homelab).

Other commands: `instanotes get <url|shortcode>` prints a saved note; `instanotes status` lists recent jobs.

## Recall across saved reels

Use the `instanotes` MCP server (tools `mcp__instanotes__*`, SSE `http://100.70.151.71:8389/sse`, tailnet only):
- `search-vault` with the topic, then `read-note` on matches under `Reels/`.
- `InstaNotes.md` at the vault root is the index of every saved reel.
- Notes tagged `no-speech` have only a caption.

Do not edit reel notes or the index through the MCP unless Anas asks: the service regenerates `InstaNotes.md` on every save.

## Where things run

Homelab stack `~/stacks/instanotes` (repo SyedMohammadAnas/instagram-downloader): `instanotes-api` :3389, `instanotes-worker` (faster-whisper small on the GTX 1650), `instanotes-mcp` :8389. Vault `/DATA/Documents/Obsidian/InstaNotes`. Vault docs: `Projects/InstaNotes/InstaNotes` in the Homelab vault.
