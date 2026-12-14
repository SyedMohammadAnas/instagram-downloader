/* InstaNotes content script: adds a button beside Instagram's Share icon. */
(() => {
  const ext = globalThis.browser ?? globalThis.chrome;
  const SHARE_LABEL = /^(share|share post)$/i;
  const CODE_IN_PATH = /\/(?:[A-Za-z0-9_.]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,64})/;

  const GEM = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <path class="in-gem" d="M12 2.2 18.6 6.8 17.8 16.6 12 21.8 6.2 16.6 5.4 6.8Z"/>
      <path class="in-facet" d="M12 2.2 13.6 11.4 8.6 13.8 5.4 6.8M13.6 11.4 17.8 16.6M8.6 13.8 12 21.8"/>
      <circle class="in-ring" cx="12" cy="12" r="10.5"/>
      <path class="in-check" d="M8.2 12.4l2.6 2.6 5-5.2"/>
    </svg>`;

  const LABELS = {
    idle: "Save to InstaNotes",
    queued: "InstaNotes: queued",
    processing: "InstaNotes: downloading / transcribing",
    saved: "Saved to InstaNotes",
    duplicate: "Already in InstaNotes",
    failed: "InstaNotes failed (click to retry)",
  };

  const states = new Map(); // shortcode -> latest job view

  function toast(text, kind = "info") {
    let host = document.getElementById("instanotes-toast");
    if (!host) {
      host = document.createElement("div");
      host.id = "instanotes-toast";
      document.body.appendChild(host);
    }
    const item = document.createElement("div");
    item.className = `instanotes-toast-item ${kind}`;
    item.textContent = text;
    host.appendChild(item);
    setTimeout(() => item.remove(), 4500);
  }

  function shortcodeFromHref(href) {
    try {
      const m = new URL(href, location.origin).pathname.match(CODE_IN_PATH);
      return m ? m[1] : null;
    } catch {
      return null;
    }
  }

  // Which reel does this action bar belong to?
  function shortcodeFor(el) {
    const here = location.pathname.match(CODE_IN_PATH)?.[1] ?? null;
    const isFeedOfReels = location.pathname.startsWith("/reels/");
    if (el.closest('[role="dialog"]') && here) return here; // post opened as a modal
    if (here && !isFeedOfReels) return here; // a single post/reel page
    const article = el.closest("article");
    if (article) {
      const links = article.querySelectorAll('a[href*="/p/"], a[href*="/reel/"]');
      for (const a of links) {
        const code = shortcodeFromHref(a.getAttribute("href"));
        if (code) return code;
      }
    }
    return here; // /reels/<code>/ feed: the visible reel is the one in the address bar
  }

  function render(btn, state, detail) {
    btn.dataset.state = state;
    btn.title = detail ? `${LABELS[state]}: ${detail}` : LABELS[state];
    btn.setAttribute("aria-label", btn.title);
  }

  function renderAll() {
    document.querySelectorAll(".instanotes-btn[data-shortcode]").forEach((btn) => {
      const view = states.get(btn.dataset.shortcode);
      if (!view) return;
      const state = view.state === "duplicate" ? "duplicate" : view.state;
      const detail = view.state === "failed" ? view.error : view.title;
      if (LABELS[state]) render(btn, state, detail);
    });
  }

  async function send(message) {
    try {
      return await ext.runtime.sendMessage(message);
    } catch (error) {
      return { ok: false, error: "Extension was reloaded. Refresh this tab." };
    }
  }

  async function onClick(event) {
    event.preventDefault();
    event.stopPropagation();
    const btn = event.currentTarget;
    if (btn.dataset.state === "queued" || btn.dataset.state === "processing") return;
    const code = shortcodeFor(btn);
    if (!code) {
      toast("InstaNotes: couldn't find which reel this is. Open the reel and try again.", "error");
      return;
    }
    btn.dataset.shortcode = code;
    render(btn, "queued");
    const res = await send({ type: "ingest", url: `https://www.instagram.com/p/${code}/` });
    if (!res?.ok) {
      render(btn, "failed", res?.error);
      toast(`InstaNotes: ${res?.error ?? "request failed"}`, "error");
      if (res?.needsSetup) send({ type: "openOptions" });
      return;
    }
    states.set(code, res);
    renderAll();
    if (res.state === "duplicate" || res.state === "saved") toast(`Already in InstaNotes: ${res.title ?? code}`);
    else if (res.duplicate) toast("InstaNotes: already in the queue");
    else toast(res.requeued ? "InstaNotes: retrying this reel" : "InstaNotes: queued");
    schedulePoll();
  }

  let pollTimer = null;
  function schedulePoll() {
    if (!pollTimer) pollTimer = setTimeout(poll, 3000);
  }

  async function poll() {
    pollTimer = null;
    const active = [...states.values()]
      .filter((v) => v.state === "queued" || v.state === "processing")
      .map((v) => v.shortcode);
    if (!active.length) return;
    const res = await send({ type: "status", shortcodes: active });
    if (res?.ok) {
      res.jobs.forEach((view) => {
        const before = states.get(view.shortcode);
        states.set(view.shortcode, view);
        if (before?.state !== view.state) {
          if (view.state === "saved") toast(`Saved to InstaNotes: ${view.title ?? view.shortcode}`, "success");
          if (view.state === "failed") toast(`InstaNotes failed: ${view.error ?? view.shortcode}`, "error");
        }
      });
      renderAll();
    }
    schedulePoll();
  }

  function makeButton() {
    const btn = document.createElement("div");
    btn.className = "instanotes-btn";
    btn.setAttribute("role", "button");
    btn.tabIndex = 0;
    const svg = new DOMParser().parseFromString(GEM, "image/svg+xml").documentElement;
    btn.appendChild(document.importNode(svg, true));
    render(btn, "idle");
    btn.addEventListener("click", onClick);
    btn.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") onClick(e);
    });
    return btn;
  }

  // Climb from the Share control to the child of the action row so our button becomes a sibling.
  function actionSlot(svg) {
    let node = svg.closest('[role="button"], button, a') ?? svg;
    for (let i = 0; i < 4 && node.parentElement; i++) {
      const parent = node.parentElement;
      if (parent.children.length >= 3) return node;
      node = parent;
    }
    return node;
  }

  function scan() {
    document.querySelectorAll("svg[aria-label]").forEach((svg) => {
      if (svg.dataset.instanotesBound) return;
      if (!SHARE_LABEL.test(svg.getAttribute("aria-label") || "")) return;
      if (svg.closest(".instanotes-btn, nav, header")) return;
      svg.dataset.instanotesBound = "1";
      const slot = actionSlot(svg);
      const btn = makeButton();
      if (slot.parentElement && getComputedStyle(slot.parentElement).flexDirection === "column") {
        btn.classList.add("vertical");
      }
      slot.insertAdjacentElement("afterend", btn);
      const code = shortcodeFor(btn);
      // Pre-mark reels that are already saved (not in the /reels/ feed, where the URL is ambiguous).
      if (code && !location.pathname.startsWith("/reels/")) {
        btn.dataset.shortcode = code;
        prefetch.add(code);
      }
    });
    if (prefetch.size) flushPrefetch();
  }

  const prefetch = new Set();
  let prefetchTimer = null;
  function flushPrefetch() {
    if (prefetchTimer) return;
    prefetchTimer = setTimeout(async () => {
      prefetchTimer = null;
      const codes = [...prefetch].filter((c) => !states.has(c));
      prefetch.clear();
      if (!codes.length) return;
      const res = await send({ type: "status", shortcodes: codes });
      if (!res?.ok) return;
      res.jobs.forEach((view) => {
        if (view.state && view.state !== "unknown") states.set(view.shortcode, view);
      });
      renderAll();
      schedulePoll();
    }, 800);
  }

  // Instagram is a single-page app and reuses the same action bar when you move between
  // reels in a modal, so re-resolve every button's reel whenever the URL changes.
  let lastHref = location.href;
  function onNavigate() {
    document.querySelectorAll(".instanotes-btn").forEach((btn) => {
      const code = location.pathname.startsWith("/reels/") ? null : shortcodeFor(btn);
      if (code === (btn.dataset.shortcode ?? null)) return;
      if (code) {
        btn.dataset.shortcode = code;
        prefetch.add(code);
      } else {
        delete btn.dataset.shortcode;
      }
      render(btn, "idle");
    });
    renderAll();
    if (prefetch.size) flushPrefetch();
  }

  let scanQueued = false;
  new MutationObserver(() => {
    if (scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(() => {
      scanQueued = false;
      if (location.href !== lastHref) {
        lastHref = location.href;
        onNavigate();
      }
      scan();
    });
  }).observe(document.documentElement, { childList: true, subtree: true });
  scan();
})();
