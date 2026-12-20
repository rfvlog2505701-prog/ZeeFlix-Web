// Dedicated Fuzzy Search Page with Type Filters, Channels, Playlists, Suggestions & Recent History
import { apiGet, esc, fmtCount, getParam, recentSearchStore, safeUrl } from "../core.js";
import { bindCardMenus, FALLBACK_AV, FALLBACK_THUMB, renderShortCard, renderSkeletonCards, renderVideoCard } from "../cards.js";
import { mountShell } from "../nav.js";

const main = mountShell("search");
bindCardMenus();

const q = getParam("q").trim();
let typeFilter = "all";
let rawData = { videos: [], channels: [], playlists: [], suggestions: [] };

function renderResults() {
  const out = document.getElementById("searchResults");
  if (!out) return;
  const videos = rawData.videos || [];
  const fullVids = videos.filter((v) => !v.isShort);
  const shortVids = videos.filter((v) => v.isShort);
  const channels = rawData.channels || [];
  const playlists = rawData.playlists || [];

  let html = "";
  if ((typeFilter === "all" || typeFilter === "channels") && channels.length) {
    html += `<div class="shelf"><div class="shelf-head"><h2>Channels (${channels.length})</h2></div>
      <div class="kpi-grid">${channels.map((c) => `
        <a href="/channel.html?id=${encodeURIComponent(c.id || "")}" class="kpi-card row">
          <img class="vavatar" src="${esc(safeUrl(c.logoUrl, FALLBACK_AV))}" alt="" style="width:48px;height:48px;">
          <div style="min-width:0;"><strong>${esc(c.name || "Channel")}</strong><div class="text-muted" style="font-size:12px;">${fmtCount(c.subscriberCount)} subscribers</div></div>
        </a>`).join("")}</div></div>`;
  }
  if ((typeFilter === "all" || typeFilter === "videos") && fullVids.length) {
    html += `<div class="shelf"><div class="shelf-head"><h2>Videos (${fullVids.length})</h2></div><div class="video-grid">${fullVids.map((v) => renderVideoCard(v)).join("")}</div></div>`;
  }
  if ((typeFilter === "all" || typeFilter === "shorts") && shortVids.length) {
    html += `<div class="shelf"><div class="shelf-head"><h2>Shorts (${shortVids.length})</h2></div><div class="shorts-grid">${shortVids.map(renderShortCard).join("")}</div></div>`;
  }
  if ((typeFilter === "all" || typeFilter === "playlists") && playlists.length) {
    html += `<div class="shelf"><div class="shelf-head"><h2>Playlists (${playlists.length})</h2></div>
      <div class="video-grid compact">${playlists.map((p) => `
        <a href="/playlists.html?id=${encodeURIComponent(p.id)}" class="vcard">
          <div class="vthumb"><img src="${esc(safeUrl(p.thumbnailUrl, FALLBACK_THUMB))}" alt=""><span class="vduration">${fmtCount(p.videoCount)} videos</span></div>
          <div class="vinfo"><h3 class="vtitle">${esc(p.title || "Playlist")}</h3><div class="vsub">${esc(p.channelName || "")}</div></div>
        </a>`).join("")}</div></div>`;
  }

  if (!html) {
    html = `<div class="empty-state"><div class="big-ico">🔍</div><strong>No results found${q ? ` for "${esc(q)}"` : ""}</strong><p>Try a broader keyword or browse Trending.</p></div>`;
  }
  out.innerHTML = html;
}

const recents = recentSearchStore.list();
main.innerHTML = `
  <div class="page-header">
    <div>
      <h1 class="page-title">🔍 Search${q ? `: "${esc(q)}"` : ""}</h1>
      <p class="page-subtitle">Fuzzy search across videos, shorts, anime, channels &amp; playlists.</p>
    </div>
    ${recents.length ? `<button type="button" class="btn btn-sm" id="clearRecBtn">Clear recent</button>` : ""}
  </div>

  ${recents.length ? `<div class="chip-bar">${recents.map((r) => `<a href="/search.html?q=${encodeURIComponent(r)}" class="chip">🕒 ${esc(r)}</a>`).join("")}</div>` : ""}

  <div class="tabs" id="sTabs">
    <button class="tab-btn active" data-t="all">All</button>
    <button class="tab-btn" data-t="videos">Videos</button>
    <button class="tab-btn" data-t="shorts">Shorts</button>
    <button class="tab-btn" data-t="channels">Channels</button>
    <button class="tab-btn" data-t="playlists">Playlists</button>
  </div>

  <div id="searchResults">${q ? `<div class="video-grid">${renderSkeletonCards(6)}</div>` : `<div class="empty-state"><div class="big-ico">🔎</div><strong>Type something in the search bar above</strong><p>Supports English, Bengali, and typo-tolerant fuzzy search.</p></div>`}</div>
`;

document.getElementById("clearRecBtn")?.addEventListener("click", () => { recentSearchStore.clear(); location.reload(); });
document.getElementById("sTabs").onclick = (e) => {
  const b = e.target.closest("[data-t]");
  if (!b) return;
  document.querySelectorAll("#sTabs .tab-btn").forEach((x) => x.classList.remove("active"));
  b.classList.add("active");
  typeFilter = b.getAttribute("data-t");
  renderResults();
};

if (q) {
  recentSearchStore.add(q);
  apiGet(`/api/catalog?action=search&q=${encodeURIComponent(q)}`)
    .then((d) => { rawData = d; renderResults(); })
    .catch((err) => { document.getElementById("searchResults").innerHTML = `<div class="empty-state"><strong>${esc(err.message)}</strong></div>`; });
}
