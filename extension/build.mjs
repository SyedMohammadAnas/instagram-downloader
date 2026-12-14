// Builds dist/chrome and dist/firefox from src/. Defaults (API address + key) come from
// config.local.json, which is git-ignored so the key never lands in the repo.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(here, "src");
const local = fs.existsSync(path.join(here, "config.local.json"))
  ? JSON.parse(fs.readFileSync(path.join(here, "config.local.json"), "utf8"))
  : {};
const apiBase = (local.apiBase || "http://100.70.151.71:3389").replace(/\/+$/, "");
const apiKey = local.apiKey || "__API_KEY__";

for (const target of ["chrome", "firefox"]) {
  const out = path.join(here, "dist", target);
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync(src, out, { recursive: true, filter: (p) => !p.endsWith(".svg") });

  const manifest = JSON.parse(fs.readFileSync(path.join(src, "manifest.json"), "utf8"));
  // Host patterns without the port: Firefox ignores a ":port" pattern for CORS bypass, so the
  // extension would send CORS preflights that Firefox then blocks.
  const api = new URL(apiBase);
  manifest.host_permissions = manifest.host_permissions.map((h) => h.replace("__API_ORIGIN__", `${api.protocol}//${api.hostname}`));
  if (target === "chrome") {
    manifest.background = { service_worker: "background.js" };
  } else {
    manifest.background = { scripts: ["config.js", "background.js"] };
    manifest.browser_specific_settings = {
      gecko: {
        id: "instanotes@syedmohammadanas.github.io",
        strict_min_version: "142.0",
        data_collection_permissions: { required: ["browsingActivity", "authenticationInfo"] },
      },
    };
  }
  fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify(manifest, null, 2));

  const config = fs
    .readFileSync(path.join(src, "config.js"), "utf8")
    .replace("__API_BASE__", apiBase)
    .replace("__API_KEY__", apiKey);
  fs.writeFileSync(path.join(out, "config.js"), config);
  console.log(`built ${path.relative(process.cwd(), out)}`);
}
