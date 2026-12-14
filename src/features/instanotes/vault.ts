import fs from "fs";
import path from "path";

import { INSTANOTES } from "./config";
import { localDate, slug } from "./note";
import { VaultEntry } from "./types";

// The vault itself is the source of truth for "already saved": if you delete a reel's note,
// clicking the button again re-creates it.
export class Vault {
  private entries = new Map<string, VaultEntry>();

  constructor() {
    fs.mkdirSync(path.join(INSTANOTES.vaultDir, INSTANOTES.reelsFolder), { recursive: true });
    this.rescan();
  }

  rescan() {
    this.entries.clear();
    const root = path.join(INSTANOTES.vaultDir, INSTANOTES.reelsFolder);
    const walk = (dir: string) => {
      fs.readdirSync(dir, { withFileTypes: true }).forEach((d) => {
        const full = path.join(dir, d.name);
        if (d.isDirectory()) return walk(full);
        if (!d.name.endsWith(".md")) return;
        const entry = this.readEntry(full);
        if (entry) this.entries.set(entry.shortcode, entry);
      });
    };
    walk(root);
  }

  private readEntry(full: string): VaultEntry | null {
    const text = fs.readFileSync(full, "utf8");
    const fm = text.match(/^---\n([\s\S]*?)\n---/);
    if (!fm) return null;
    const field = (key: string) => {
      const m = fm[1].match(new RegExp(`^${key}:\\s*(.*)$`, "m"));
      if (!m) return "";
      const raw = m[1].trim();
      try {
        return raw.startsWith('"') ? JSON.parse(raw) : raw;
      } catch {
        return raw;
      }
    };
    const shortcode = field("shortcode");
    if (!shortcode) return null;
    return {
      shortcode,
      path: path.relative(INSTANOTES.vaultDir, full),
      title: field("title") || shortcode,
      author: field("author"),
      saved: field("saved"),
      hasSpeech: field("has_speech") !== "false",
    };
  }

  // Returns the entry only if its file still exists.
  find(shortcode: string): VaultEntry | undefined {
    const entry = this.entries.get(shortcode);
    if (!entry) return undefined;
    if (!fs.existsSync(path.join(INSTANOTES.vaultDir, entry.path))) {
      this.entries.delete(shortcode);
      return undefined;
    }
    return entry;
  }

  read(shortcode: string): string | undefined {
    const entry = this.find(shortcode);
    return entry ? fs.readFileSync(path.join(INSTANOTES.vaultDir, entry.path), "utf8") : undefined;
  }

  writeReel(shortcode: string, author: string, savedAt: Date, body: string): VaultEntry {
    const day = localDate(savedAt);
    const month = day.slice(0, 7);
    const rel = path.join(INSTANOTES.reelsFolder, month, `${day}-${slug(author || "unknown")}-${shortcode}.md`);
    const full = path.join(INSTANOTES.vaultDir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    atomicWrite(full, body);
    const entry = this.readEntry(full)!;
    this.entries.set(shortcode, entry);
    this.writeHub();
    return entry;
  }

  list(): VaultEntry[] {
    return Array.from(this.entries.values()).sort((a, b) => b.saved.localeCompare(a.saved));
  }

  writeHub() {
    const entries = this.list();
    const today = localDate(new Date());
    const lines = [
      "---",
      "tags:",
      "  - instanotes",
      "  - hub",
      `updated: ${today}`,
      "---",
      "# InstaNotes",
      "",
      "Knowledge saved from Instagram reels. Each reel is one note in `Reels/YYYY-MM/`, written automatically by the InstaNotes service (browser button or the `instanotes` command). This page is regenerated on every save; edits here are overwritten.",
      "",
      "> [!tip] For AI agents",
      "> - Search this vault for a topic (`search-vault`), then read the matching reel notes.",
      "> - Each note has frontmatter (`shortcode`, `author`, `posted`, `language`, `has_speech`, `hashtags`) and `## Caption` + `## Transcript` sections with timestamps.",
      "> - Cite the reel's `url` when you use what it says. Notes tagged `no-speech` only have the caption.",
      "",
      `## Reels (${entries.length})`,
      "",
      ...entries.map((e) => {
        const link = e.path.replace(/\.md$/, "");
        const safeTitle = e.title.replace(/[\[\]|#^]/g, "");
        return `- ${e.saved ? localDate(e.saved) : "?"} · [[${link}|${safeTitle}]] · @${e.author}${e.hasSpeech ? "" : " · _no speech_"}`;
      }),
      "",
    ];
    atomicWrite(path.join(INSTANOTES.vaultDir, INSTANOTES.hubNote), lines.join("\n"));
  }
}

function atomicWrite(file: string, content: string) {
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.tmp`);
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, file);
}
