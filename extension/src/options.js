const ext = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);
const status = (text, ok) => {
  $("status").textContent = text;
  $("status").className = `status ${ok ? "ok" : "bad"}`;
};

async function load() {
  const saved = await ext.storage.local.get(["apiBase", "apiKey", "sendCookies"]);
  const s = { ...INSTANOTES_DEFAULTS, ...saved };
  $("apiBase").value = s.apiBase.startsWith("__") ? "" : s.apiBase;
  $("apiKey").value = s.apiKey.startsWith("__") ? "" : s.apiKey;
  $("sendCookies").checked = s.sendCookies !== false;
}

$("save").onclick = async () => {
  const apiBase = $("apiBase").value.trim().replace(/\/+$/, "");
  let origin;
  try {
    const u = new URL(apiBase);
    origin = `${u.protocol}//${u.hostname}`; // no port: Firefox match patterns ignore ports
  } catch {
    return status("Enter a full address like http://100.70.151.71:3389", false);
  }
  // Must run directly inside the click handler: browsers only show the prompt for user gestures.
  const granted = await ext.permissions.request({ origins: [`${origin}/*`, "*://*.instagram.com/*"] });
  await ext.storage.local.set({ apiBase, apiKey: $("apiKey").value.trim(), sendCookies: $("sendCookies").checked });
  status(granted ? "Saved. Access granted." : "Saved, but access was not granted, so requests will fail.", granted);
};

$("test").onclick = async () => {
  status("Testing...", true);
  const res = await ext.runtime.sendMessage({ type: "recent" });
  if (res?.ok) status(`Connected. ${res.jobs.length} recent job(s), ${res.queued} queued.`, true);
  else status(res?.error ?? "Failed.", false);
};

load();
