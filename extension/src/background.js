/* InstaNotes background: the only place that talks to the homelab API. */
if (typeof INSTANOTES_DEFAULTS === "undefined" && typeof importScripts === "function") {
  importScripts("config.js");
}
const ext = globalThis.browser ?? globalThis.chrome;

async function settings() {
  const saved = await ext.storage.local.get(["apiBase", "apiKey", "sendCookies"]);
  const merged = { ...INSTANOTES_DEFAULTS, ...saved };
  merged.apiBase = String(merged.apiBase || "").replace(/\/+$/, "");
  return merged;
}

async function hasApiPermission(apiBase) {
  try {
    const u = new URL(apiBase);
    return await ext.permissions.contains({ origins: [`${u.protocol}//${u.hostname}/*`] });
  } catch {
    return false;
  }
}

async function instagramCookies() {
  try {
    const cookies = await ext.cookies.getAll({ domain: "instagram.com" });
    return cookies.map((c) => ({
      name: c.name,
      value: c.value,
      domain: c.domain,
      path: c.path,
      secure: c.secure,
      httpOnly: c.httpOnly,
      expirationDate: c.expirationDate,
    }));
  } catch {
    return undefined;
  }
}

async function api(path, init = {}) {
  const s = await settings();
  if (!s.apiBase || !s.apiKey || s.apiKey.startsWith("__")) {
    return { ok: false, error: "InstaNotes is not configured. Open the extension settings." , needsSetup: true };
  }
  if (!(await hasApiPermission(s.apiBase))) {
    return { ok: false, error: "Allow InstaNotes to reach your homelab: open the extension settings and click Save.", needsSetup: true };
  }
  try {
    const res = await fetch(s.apiBase + path, {
      ...init,
      headers: { "content-type": "application/json", "x-api-key": s.apiKey, ...(init.headers || {}) },
      signal: AbortSignal.timeout(20000),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, status: res.status, error: body.error || `HTTP ${res.status}` };
    return { ok: true, ...body };
  } catch (error) {
    return { ok: false, error: `Homelab unreachable (${error.message}). Is Tailscale connected?` };
  }
}

async function ingest(url) {
  const s = await settings();
  const cookies = s.sendCookies ? await instagramCookies() : undefined;
  return api("/api/instanotes/ingest", { method: "POST", body: JSON.stringify({ url, cookies }) });
}

ext.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const reply = (p) => {
    p.then(sendResponse, (e) => sendResponse({ ok: false, error: String(e) }));
    return true; // keep the channel open for the async response
  };
  switch (msg?.type) {
    case "ingest":
      return reply(ingest(msg.url));
    case "status":
      return reply(api(`/api/instanotes/jobs?ids=${encodeURIComponent((msg.shortcodes || []).join(","))}`));
    case "recent":
      return reply(api("/api/instanotes/jobs"));
    case "openOptions":
      ext.runtime.openOptionsPage();
      return false;
    default:
      return false;
  }
});
