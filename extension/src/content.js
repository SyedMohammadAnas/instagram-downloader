/* InstaNotes content script: adds a button beside Instagram's Share icon. */
(() => {
  const ext = globalThis.browser ?? globalThis.chrome;
  const SHARE_LABEL = /^(share|share post)$/i;
  const CODE_IN_PATH = /\/(?:[A-Za-z0-9_.]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,64})/;

  // Obsidian logo (crystal only, no background tile), from obsidian-icon.svg. Gradient ids get a
  // per-button suffix so a hidden or removed button never breaks another button's fills.
  let logoSeq = 0;
  const logoSvg = () => {
    const u = `-${++logoSeq}`;
    return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <circle class="in-ring" cx="12" cy="12" r="11.2"/>
      <svg class="in-logo" x="1.5" y="1.5" width="21" height="21" viewBox="36 36 440 440">
        <defs><radialGradient id="in-b${u}" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="matrix(-48 -185 123 -32 179 429.7)"> <stop stop-color="#fff" stop-opacity=".4"/> <stop offset="1" stop-opacity=".1"/> </radialGradient><radialGradient id="in-c${u}" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="matrix(41 -310 229 30 341.6 351.3)"> <stop stop-color="#fff" stop-opacity=".6"/> <stop offset="1" stop-color="#fff" stop-opacity=".1"/> </radialGradient><radialGradient id="in-d${u}" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="matrix(57 -261 178 39 190.5 296.3)"> <stop stop-color="#fff" stop-opacity=".8"/> <stop offset="1" stop-color="#fff" stop-opacity=".4"/> </radialGradient><radialGradient id="in-e${u}" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="matrix(-79 -133 153 -90 321.4 464.2)"> <stop stop-color="#fff" stop-opacity=".3"/> <stop offset="1" stop-opacity=".3"/> </radialGradient><radialGradient id="in-f${u}" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="matrix(-29 136 -92 -20 300.7 149.9)"> <stop stop-color="#fff" stop-opacity="0"/> <stop offset="1" stop-color="#fff" stop-opacity=".2"/> </radialGradient><radialGradient id="in-g${u}" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="matrix(72 73 -155 153 137.8 225.2)"> <stop stop-color="#fff" stop-opacity=".2"/> <stop offset="1" stop-color="#fff" stop-opacity=".4"/> </radialGradient><radialGradient id="in-h${u}" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="matrix(20 118 -251 43 215.1 273.7)"> <stop stop-color="#fff" stop-opacity=".1"/> <stop offset="1" stop-color="#fff" stop-opacity=".3"/> </radialGradient><radialGradient id="in-i${u}" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="matrix(-162 -85 268 -510 374.4 371.7)"> <stop stop-color="#fff" stop-opacity=".2"/> <stop offset=".5" stop-color="#fff" stop-opacity=".2"/> <stop offset="1" stop-color="#fff" stop-opacity=".3"/> </radialGradient></defs>
        <path d="M359.9 434.3c-2.6 19.1-21.3 34-40 28.9-26.4-7.3-57-18.7-84.7-20.8l-42.3-3.2a27.9 27.9 0 0 1-18-8.4l-73-75a27.9 27.9 0 0 1-5.4-31s45.1-99 46.8-104.2c1.7-5.1 7.8-50 11.4-74.2a28 28 0 0 1 9-16.6l86.2-77.5a28 28 0 0 1 40.6 3.5l72.5 92a29.7 29.7 0 0 1 6.2 18.3c0 17.4 1.5 53.2 11.1 76.3a303 303 0 0 0 35.6 58.5 14 14 0 0 1 1.1 15.7c-6.4 10.8-18.9 31.4-36.7 57.9a143.3 143.3 0 0 0-20.4 59.8Z" fill="#6C31E3"/>
        <path d="M182.7 436.4c33.9-68.7 33-118 18.5-153-13.2-32.4-37.9-52.8-57.3-65.5-.4 1.9-1 3.7-1.8 5.4L96.5 324.8a27.9 27.9 0 0 0 5.5 31l72.9 75c2.3 2.3 5 4.2 7.8 5.6Z" fill="url(#in-b${u})"/>
        <path d="M274.9 297c9.1.9 18 2.9 26.8 6.1 27.8 10.4 53.1 33.8 74 78.9 1.5-2.6 3-5.1 4.6-7.5a1222 1222 0 0 0 36.7-57.9 14 14 0 0 0-1-15.7 303 303 0 0 1-35.7-58.5c-9.6-23-11-58.9-11.1-76.3 0-6.6-2.1-13.1-6.2-18.3l-72.5-92-1.2-1.5c5.3 17.5 5 31.5 1.7 44.2-3 11.8-8.6 22.5-14.5 33.8-2 3.8-4 7.7-5.9 11.7a140 140 0 0 0-15.8 58c-1 24.2 3.9 54.5 20 95Z" fill="url(#in-c${u})"/>
        <path d="M274.8 297c-16.1-40.5-21-70.8-20-95 1-24 8-42 15.8-58l6-11.7c5.8-11.3 11.3-22 14.4-33.8a78.5 78.5 0 0 0-1.7-44.2 28 28 0 0 0-39.4-2l-86.2 77.5a28 28 0 0 0-9 16.6L144.2 216c0 .7-.2 1.3-.3 2 19.4 12.6 44 33 57.3 65.3 2.6 6.4 4.8 13.1 6.4 20.4a200 200 0 0 1 67.2-6.8Z" fill="url(#in-d${u})"/>
        <path d="M320 463.2c18.6 5.1 37.3-9.8 39.9-29a153 153 0 0 1 15.9-52.2c-21-45.1-46.3-68.5-74-78.9-29.5-11-61.6-7.3-94.2.6 7.3 33.1 3 76.4-24.8 132.7 3.1 1.6 6.6 2.5 10.1 2.8l43.9 3.3c23.8 1.7 59.3 14 83.2 20.7Z" fill="url(#in-e${u})"/>
        <path fill-rule="evenodd" clip-rule="evenodd" d="M255 200.5c-1.1 24 1.9 51.4 18 91.8l-5-.5c-14.5-42.1-17.7-63.7-16.6-88 1-24.3 8.9-43 16.7-59 2-4 6.6-11.5 8.6-15.3 5.8-11.3 9.7-17.2 13-27.5 4.8-14.4 3.8-21.2 3.2-28 3.7 24.5-10.4 45.8-21 67.5a145 145 0 0 0-17 59Z" fill="url(#in-f${u})"/>
        <path fill-rule="evenodd" clip-rule="evenodd" d="M206 285.1c2 4.4 3.7 8 4.9 13.5l-4.3 1c-1.7-6.4-3-11-5.5-16.5-14.6-34.3-38-52-57-65 23 12.4 46.7 31.9 61.9 67Z" fill="url(#in-g${u})"/>
        <path fill-rule="evenodd" clip-rule="evenodd" d="M211.1 303c8 37.5-1 85.2-27.5 131.6 22.2-46 33-90.1 24-131l3.5-.7Z" fill="url(#in-h${u})"/>
        <path fill-rule="evenodd" clip-rule="evenodd" d="M302.7 299.5c43.5 16.3 60.3 52 72.8 81.9-15.5-31.2-37-65.7-74.4-78.5-28.4-9.8-52.4-8.6-93.5.7l-.9-4c43.6-10 66.4-11.2 96 0Z" fill="url(#in-i${u})"/>
      </svg>
      <g class="in-badge"><circle cx="19" cy="19" r="5"/><path d="M16.8 19.1l1.5 1.5 2.9-3"/></g>
      <g class="in-error"><circle cx="19" cy="19" r="5"/><path d="M19 16.4v3.2M19 21.4v.1"/></g>
    </svg>`;
  };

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
    const svg = new DOMParser().parseFromString(logoSvg(), "image/svg+xml").documentElement;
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
      // One button per action row: Instagram re-renders the Share icon (new <svg>, no flag),
      // and some layouts have two Share icons in the same row.
      if (slot.parentElement?.querySelector(":scope > .instanotes-btn")) return;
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
  // A reloaded/updated extension leaves the previous copy's buttons in open tabs: start clean.
  document.querySelectorAll(".instanotes-btn").forEach((b) => b.remove());
  document.querySelectorAll("svg[data-instanotes-bound]").forEach((svg) => delete svg.dataset.instanotesBound);
  scan();
})();
