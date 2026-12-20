// Watch History Page Module (search, pause toggle, resume timestamps, delete item/all)
import { esc, fmtDuration, fmtTimeAgo, getPrefs, historyStore, safeUrl, setPrefs, toast } from "../core.js";
import { FALLBACK_THUMB } from "../cards.js";
import { mountShell } from "../nav.js";

const main = mountShell("history");
let filter = "";

function render() {
  const prefs = getPrefs();
  const list = historyStore.list().filter((x) => !filter || (x.title || "").toLowerCase().includes(filter.toLowerCase()));

  main.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">🕒 Watch History</h1>
        <p class="page-subtitle">Resume right where you left off. Saved locally in your browser.</p>
      </div>
      <div class="row">
        <button type="button" class="btn btn-sm ${prefs.pauseHistory ? "active-pill" : ""}" id="pauseBtn">${prefs.pauseHistory ? "▶ Resume History" : "⏸ Pause History"}</button>
        <button type="button" class="btn btn-sm btn-danger" id="clearAllBtn">🗑 Clear All</button>
      </div>
    </div>

    <div class="field" style="max-width:420px;margin-bottom:18px;">
      <input class="input" id="histFilter" placeholder="Filter watch history…" value="${esc(filter)}">
    </div>

    <div class="col" id="histListWrap">
      ${renderHistoryItems(list)}
    </div>`;

  document.getElementById("pauseBtn").onclick = () => {
    const next = setPrefs({ pauseHistory: !prefs.pauseHistory });
    toast(next.pauseHistory ? "Watch history paused" : "Watch history resumed", "info");
    render();
  };
  document.getElementById("clearAllBtn").onclick = () => {
    if (!confirm("Clear all watch history?")) return;
    historyStore.clear();
    toast("History cleared", "success");
    render();
  };
  const bindRm = () => {
    main.querySelectorAll("[data-hrm]").forEach((b) => {
      b.onclick = () => { historyStore.remove(b.getAttribute("data-hrm")); render(); };
    });
  };
  bindRm();
  document.getElementById("histFilter").oninput = (e) => {
    filter = e.target.value;
    const filtered = historyStore.list().filter((x) => !filter || (x.title || "").toLowerCase().includes(filter.toLowerCase()));
    document.getElementById("histListWrap").innerHTML = renderHistoryItems(filtered);
    bindRm();
  };
}

function renderHistoryItems(list) {
  return list.length ? list.map((h) => `
    <div class="panel row-between">
      <a href="/watch.html?v=${encodeURIComponent(h.shareCode || h.id)}&t=${Number(h.progressSec || 0)}" class="row" style="flex:1;min-width:200px;">
        <img src="${esc(safeUrl(h.thumbnailUrl, FALLBACK_THUMB))}" alt="" style="width:136px;aspect-ratio:16/9;object-fit:cover;border-radius:10px;">
        <div style="min-width:0;">
          <strong>${esc(h.title)}</strong>
          <div class="text-muted" style="font-size:12.5px;">${esc(h.channelName)} • ${fmtTimeAgo(h.watchedAt)}</div>
          ${h.progressSec > 0 ? `<span class="badge badge-ok" style="margin-top:4px;">Resume at ${esc(fmtDuration(h.progressSec))}</span>` : ""}
        </div>
      </a>
      <button type="button" class="btn btn-sm btn-ghost text-danger" data-hrm="${esc(h.id)}">Remove</button>
    </div>`).join("") : `<div class="empty-state"><div class="big-ico">🕒</div><strong>Watch history is empty</strong><p>Videos and Shorts you play will appear here.</p></div>`;
}

render();
