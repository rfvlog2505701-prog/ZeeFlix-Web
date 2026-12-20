// Trending & Explore Charts Page Module
import { apiGet, esc, fmtCount } from "../core.js";
import { bindCardMenus, renderShortCard, renderSkeletonCards, renderVideoCard } from "../cards.js";
import { mountShell } from "../nav.js";

const main = mountShell("trending");
bindCardMenus();

let activeCat = "";

main.innerHTML = `
  <div class="page-header">
    <div>
      <h1 class="page-title">🔥 Trending &amp; Explore</h1>
      <p class="page-subtitle">Top watched videos, hottest Shorts, and live platform charts.</p>
    </div>
  </div>
  <div id="trendStats"></div>
  <div class="chip-bar" id="tCatBar"><button class="chip active" data-cat="">All</button></div>
  <div class="shelf-head"><h2>Top Videos</h2></div>
  <div class="video-grid" id="trendVideos">${renderSkeletonCards(6)}</div>
  <div class="shelf" id="trendShortsWrap"></div>
`;

async function loadTrending() {
  const grid = document.getElementById("trendVideos");
  grid.innerHTML = renderSkeletonCards(6);
  try {
    const qs = new URLSearchParams({ trending: "true", limit: "18", offset: "0", is_short: "false" });
    if (activeCat) qs.set("category", activeCat);
    const data = await apiGet(`/api/catalog?${qs.toString()}`);
    const items = data.items || [];
    grid.innerHTML = items.length ? items.map((v) => renderVideoCard(v)).join("") : `<div class="empty-state" style="grid-column:1/-1;"><div class="big-ico">📈</div><strong>No trending videos yet</strong></div>`;
  } catch (err) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><strong>${esc(err.message)}</strong></div>`;
  }
}

document.getElementById("tCatBar").onclick = (e) => {
  const b = e.target.closest("[data-cat]");
  if (!b) return;
  document.querySelectorAll("#tCatBar .chip").forEach((c) => c.classList.remove("active"));
  b.classList.add("active");
  activeCat = b.getAttribute("data-cat") || "";
  loadTrending();
};

Promise.all([
  apiGet("/api/catalog?action=stats").catch(() => null),
  apiGet("/api/catalog?action=meta").catch(() => ({ categories: [] })),
  apiGet("/api/catalog?trending=true&is_short=true&limit=10&offset=0").catch(() => ({ items: [] })),
]).then(([stats, meta, sData]) => {
  if (stats) {
    document.getElementById("trendStats").innerHTML = `
      <div class="kpi-grid" style="margin-bottom:18px;">
        <div class="kpi-card"><div class="kpi-label">Total Views</div><div class="kpi-value">${fmtCount(stats.totalViews)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Total Likes</div><div class="kpi-value">${fmtCount(stats.totalLikes)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Videos</div><div class="kpi-value">${fmtCount(stats.totalVideos)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Shorts</div><div class="kpi-value">${fmtCount(stats.totalShorts)}</div></div>
      </div>`;
  }
  const cats = meta.categories || [];
  if (cats.length) {
    document.getElementById("tCatBar").innerHTML = `<button class="chip active" data-cat="">All</button>` +
      cats.map((c) => `<button class="chip" data-cat="${esc(c.id)}">${esc(c.name || c.id)}</button>`).join("");
  }
  if ((sData.items || []).length) {
    document.getElementById("trendShortsWrap").innerHTML = `
      <div class="shelf-head"><h2>⚡ Trending Shorts</h2><a href="/shorts.html" class="btn btn-sm btn-ghost">Open Reel →</a></div>
      <div class="shorts-shelf">${sData.items.map(renderShortCard).join("")}</div>`;
  }
});

loadTrending();
