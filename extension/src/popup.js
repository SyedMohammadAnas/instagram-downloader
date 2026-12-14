const ext = globalThis.browser ?? globalThis.chrome;
document.getElementById("settings").onclick = () => ext.runtime.openOptionsPage();

function row(job) {
  const li = document.createElement("li");
  const title = document.createElement("a");
  title.className = "t";
  title.href = job.url;
  title.target = "_blank";
  title.textContent = job.title || (job.author ? `@${job.author} · ${job.shortcode}` : job.shortcode);
  const state = document.createElement("span");
  state.className = `s ${job.state}`;
  state.textContent = job.state === "processing" ? job.status : job.state;
  li.append(title, state);
  const meta = document.createElement("span");
  meta.className = "muted";
  meta.textContent = [job.author && `@${job.author}`, job.hasSpeech === false && "no speech", job.updatedAt && new Date(job.updatedAt).toLocaleString()]
    .filter(Boolean)
    .join(" · ");
  li.append(meta);
  if (job.state === "failed" && job.error) {
    const err = document.createElement("span");
    err.className = "e";
    err.textContent = job.error;
    li.append(err);
  }
  return li;
}

async function refresh() {
  const res = await ext.runtime.sendMessage({ type: "recent" });
  const summary = document.getElementById("summary");
  const list = document.getElementById("jobs");
  if (!res?.ok) {
    summary.textContent = res?.error ?? "Could not reach InstaNotes.";
    summary.className = "status bad";
    return;
  }
  summary.className = "muted";
  summary.textContent = res.queued ? `${res.queued} in queue${res.current ? ` · working on ${res.current}` : ""}` : "Queue is empty";
  list.replaceChildren(...res.jobs.map(row));
}

refresh();
setInterval(refresh, 3000);
