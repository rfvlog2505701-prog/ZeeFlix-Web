// Home Feed Module: 3-video initial lazy load + infinite scroll, categories, Continue Watching, Shorts & Series shelves
import { apiGet, esc, fmtCount, historyStore, safeUrl } from "../core.js";
import { bindCardMenus, FALLBACK_THUMB, renderShortCard, renderSkeletonCards, renderVideoCard } from "../cards.js";
import { mountShell } from "../nav.js";

const main = mountShell("home");
bindCardMenus();

let activeCategory = "";
let offset = 0;
let loading = false;
let hasMore = true;

main.innerHTML = `
  <section class="hero-card">
    <div>
      <h1>Stream, Dub &amp; Watch Together</h1>
      <p>Fast 3-video lazy feed with infinite scroll, 360p–2K (1440p) adaptive streams, AI Bengali/Hindi/English dubbing, Shorts reels, community polls, and live Watch Parties.</p>
    </div>
    <div class="row">
      <a href="/shorts.html" class="btn btn-primary">⚡ Watch Shorts</a>
      <a href="/ai.html" class="btn">✨ Ask AI</a>
      <a href="/upload.html" class="btn">⬆️ Upload</a>
    </div>
  </section>

  <div class="chip-bar" id="catBar">
    <button class="chip active" data-cat="">All</button>
  </div>

  <div id="continueShelfWrap"></div>

  <div class="shelf-head">
    <h2>🔥 Recommended For You</h2>
    <span class="badge" id="feedCountBadge">Loading…</span>
  </div>
  <div class="video-grid" id="homeGrid">${renderSkeletonCards(3)}</div>

  <div class="load-more-sentinel" id="homeSentinel">
    <button class="btn" id="loadMoreBtn" type="button">Load more videos</button>
  </div>

  <div id="shortsShelfWrap"></div>
  <div id="seriesShelfWrap"></div>
`;

const catBar = document.getElementById("catBar");
const grid = document.getElementById("homeGrid");
const countBadge = document.getElementById("feedCountBadge");
const loadMoreBtn = document.getElementById("loadMoreBtn");
const sentinel = document.getElementById("homeSentinel");
let totalLoaded = 0;

function renderContinueWatching() {
  const wrap = document.getElementById("continueShelfWrap");
  const list = historyStore.list().filter((x) => !x.isShort).slice(0, 4);
  if (!list.length) { wrap.innerHTML = ""; return; }
  wrap.innerHTML = `
    <section class="shelf" style="margin-top:8px;">
      <div class="shelf-head">
        <h2>⏯️ Continue Watching</h2>
        <a href="/history.html" class="btn btn-sm btn-ghost">See all →</a>
      </div>
      <div class="video-grid compact">
        ${list.map((h) => {
          const pct = h.durationSec > 0 ? Math.min(98, Math.round((h.progressSec / (h.durationSec > 20000 ? h.durationSec / 1000 : h.durationSec)) * 100)) : 20;
          return renderVideoCard(h, { progressPct: pct });
        }).join("")}
      </div>
    </section>`;
}

async function loadMeta() {
  try {
    const meta = await apiGet("/api/catalog?action=meta");
    const cats = meta.categories || [];
    if (cats.length) {
      catBar.innerHTML = `<button class="chip ${activeCategory === "" ? "active" : ""}" data-cat="">All</button>` +
        cats.map((c) => `<button class="chip ${activeCategory === c.id ? "active" : ""}" data-cat="${esc(c.id)}">${esc(c.name || c.id)}</button>`).join("");
    }
    const pls = (meta.playlists || []).slice(0, 8);
    if (pls.length) {
      document.getElementById("seriesShelfWrap").innerHTML = `
        <section class="shelf">
          <div class="shelf-head">
            <h2>🎬 Series &amp; Playlists</h2>
            <a href="/playlists.html" class="btn btn-sm btn-ghost">Explore →</a>
          </div>
          <div class="video-grid compact">
            ${pls.map((p) => `
              <a href="/playlists.html?id=${encodeURIComponent(p.id)}" class="vcard">
                <div class="vthumb">
                  <img src="${esc(safeUrl(p.thumbnailUrl, FALLBACK_THUMB))}" alt="${esc(p.title)}" loading="lazy">
                  <span class="vduration">${fmtCount(p.videoCount)} eps</span>
                </div>
                <div class="vinfo">
                  <h3 class="vtitle">${esc(p.title || "Playlist")}</h3>
                  <div class="vsub">${esc(p.channelName || "ZeeFlix")}</div>
                </div>
              </a>`).join("")}
          </div>
        </section>`;
    }
  } catch { /* non-fatal */ }
}

async function loadShortsShelf() {
  try {
    const data = await apiGet("/api/catalog?is_short=true&limit=10&offset=0");
    const items = data.items || [];
    if (!items.length) return;
    document.getElementById("shortsShelfWrap").innerHTML = `
      <section class="shelf">
        <div class="shelf-head">
          <h2>⚡ ZeeFlix Shorts</h2>
          <a href="/shorts.html" class="btn btn-sm btn-ghost">Open Reel →</a>
        </div>
        <div class="shorts-shelf">${items.map(renderShortCard).join("")}</div>
      </section>`;
  } catch { /* non-fatal */ }
}

async function loadPage(reset = false) {
  if (loading) return;
  if (reset) {
    offset = 0;
    totalLoaded = 0;
    hasMore = true;
    grid.innerHTML = renderSkeletonCards(3);
  }
  if (!hasMore) return;
  loading = true;
  loadMoreBtn.disabled = true;
  loadMoreBtn.textContent = "Loading…";

  try {
    const qs = new URLSearchParams({ limit: "3", offset: String(offset), is_short: "false" });
    if (activeCategory) qs.set("category", activeCategory);
    const data = await apiGet(`/api/catalog?${qs.toString()}`);
    const items = data.items || [];
    if (reset) grid.innerHTML = "";
    if (!items.length && offset === 0) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><div class="big-ico">🎬</div><strong>No videos in this category yet</strong><p>Try another category or upload the first video!</p></div>`;
      hasMore = false;
    } else {
      grid.insertAdjacentHTML("beforeend", items.map((v) => renderVideoCard(v)).join(""));
      totalLoaded += items.length;
      offset += items.length;
      hasMore = Boolean(data.hasMore ?? (items.length === 3));
    }
    countBadge.textContent = `${totalLoaded} loaded`;
    loadMoreBtn.classList.toggle("hidden", !hasMore);
  } catch (err) {
    if (reset) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><div class="big-ico">⚠️</div><strong>Could not load videos</strong><p>${esc(err.message)}</p></div>`;
    }
    hasMore = false;
    loadMoreBtn.classList.add("hidden");
  } finally {
    loading = false;
    loadMoreBtn.disabled = false;
    loadMoreBtn.textContent = "Load more videos";
  }
}

catBar.onclick = (e) => {
  const btn = e.target.closest("[data-cat]");
  if (!btn) return;
  catBar.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
  btn.classList.add("active");
  activeCategory = btn.getAttribute("data-cat") || "";
  loadPage(true);
};

loadMoreBtn.onclick = () => loadPage(false);

// Infinite scroll using IntersectionObserver (3 videos per batch like YouTube mobile)
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting && hasMore && !loading && totalLoaded > 0) {
      loadPage(false);
    }
  }, { rootMargin: "220px" });
  io.observe(sentinel);
}

renderContinueWatching();
loadMeta();
loadShortsShelf();
loadPage(true);
