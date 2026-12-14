import fs from "fs";
import path from "path";

import { cookiesFile } from "./config";
import { CookieInput } from "./types";

// The extension forwards the browser's instagram.com cookies. They are only used when an
// anonymous download fails, and are kept as a 0600 Netscape file for yt-dlp.
export function saveCookies(cookies: CookieInput[] | undefined): boolean {
  if (!Array.isArray(cookies)) return false;
  const usable = cookies.filter(
    (c) =>
      c &&
      typeof c.name === "string" &&
      typeof c.value === "string" &&
      typeof c.domain === "string" &&
      /(^|\.)instagram\.com$/.test(c.domain.replace(/^\./, ""))
  );
  if (!usable.some((c) => c.name === "sessionid")) return false;

  const lines = ["# Netscape HTTP Cookie File"];
  usable.forEach((c) => {
    const domain = c.domain.startsWith(".") ? c.domain : `.${c.domain}`;
    const clean = (v: string) => v.replace(/[\t\r\n]/g, "");
    lines.push(
      [
        domain,
        "TRUE",
        clean(c.path || "/"),
        c.secure ? "TRUE" : "FALSE",
        String(Math.floor(c.expirationDate ?? 0)),
        clean(c.name),
        clean(c.value),
      ].join("\t")
    );
  });

  const file = cookiesFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, lines.join("\n") + "\n", { mode: 0o600 });
  fs.renameSync(tmp, file);
  return true;
}

export function cookiesAvailable(): boolean {
  try {
    return fs.statSync(cookiesFile()).size > 0;
  } catch {
    return false;
  }
}
