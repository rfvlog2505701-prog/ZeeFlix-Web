// Dedicated Vertical Shorts Reel Module
import { apiGet, esc, fmtCount, getParam, historyStore, requestMediaTicket, safeUrl, shareVideo, state, toast } from "../core.js";
import { FALLBACK_AV, FALLBACK_THUMB } from "../cards.js";
import { setVideoReaction } from "../firebase-client.js";
import { mountShell } from "../nav.js";

const main = mountShell("shorts");
let shorts = [];
let idx = 0;
const startCode = getParam("v");

main.innerHTML = `<div class="empty-state"><span class="spinner"></span><p>Loading Shorts…</p></div>`;

async function playCurrentShort() {
  const s = shorts[idx];
  const vidEl = document.getElementById("shortPlayer");
  const poster = document.getElementById("shortPoster");
  const playBtn = document.getElementById("shortPlayTrigger");
  if (!s || !vidEl) return;
  if (playBtn) { playBtn.disabled = true; playBtn.textContent = "Verifying…"; }
  try {
    const ticket = await requestMediaTicket(s.id, "play", "720p");
    vidEl.src = ticket.streamUrl;
    vidEl.classList.remove("hidden");
    poster?.classList.add("hidden");
    playBtn?.classList.add("hidden");
    await vidEl.play().catch(() => {});
    historyStore.push(s, 0);
  } catch (err) {
    toast(err.message || "Could not unlock short", "error");
    if (playBtn) { playBtn.disabled = false; playBtn.textContent = "▶ Play Short"; }
  }
}

function renderStage() {
  if (!shorts.length) {
    main.innerHTML = `<div class="empty-state"><div class="big-ico">⚡</div><strong>No Shorts yet</strong><p><a href="/upload.html?tab=short" class="btn btn-primary">Upload First Short</a></p></div>`;
    return;
  }
  const s = shorts[idx];
  const liked = state.collections.likedIds.includes(s.id);
  main.innerHTML = `
    <div class="shorts-reel-wrap">
      <div class="col hide-mobile" style="gap:10px;">
        <button type="button" class="icon-btn bordered" id="prevShort" ${idx === 0 ? "disabled" : ""} title="Previous Short">↑</button>
        <span class="badge" style="text-align:center;">${idx + 1}/${shorts.length}</span>
        <button type="button" class="icon-btn bordered" id="nextShort" ${idx >= shorts.length - 1 ? "disabled" : ""} title="Next Short">↓</button>
      </div>

      <div class="shorts-stage">
        <img id="shortPoster" class="reel-poster" src="${esc(safeUrl(s.thumbnailUrl, FALLBACK_THUMB))}" alt="${esc(s.title)}">
        <video id="shortPlayer" class="hidden" loop playsinline controls></video>
        <button type="button" id="shortPlayTrigger" class="btn btn-primary btn-lg" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:8;">▶ Play Short</button>

        <div class="shorts-side-rail">
          <button type="button" class="reel-btn" id="sLike"><span class="circle">${liked ? "❤️" : "👍"}</span><span>${fmtCount(s.likeCount)}</span></button>
          <a href="/comment.html?v=${encodeURIComponent(s.shareCode || s.id)}" class="reel-btn"><span class="circle">💬</span><span>Chat</span></a>
          <button type="button" class="reel-btn" id="sShare"><span class="circle">🔗</span><span>Share</span></button>
          <a href="/watch.html?v=${encodeURIComponent(s.shareCode || s.id)}" class="reel-btn"><span class="circle">🎬</span><span>Full</span></a>
          <a href="/upload.html?tab=short" class="reel-btn"><span class="circle">➕</span><span>New</span></a>
        </div>

        <div class="shorts-overlay-bottom">
          <a href="/channel.html?id=${encodeURIComponent(s.channelId || "")}" class="row" style="margin-bottom:8px;">
            <img class="vavatar" src="${esc(safeUrl(s.channelLogoUrl, FALLBACK_AV))}" alt="" style="width:32px;height:32px;">
            <strong style="font-size:13.5px;">@${esc(s.channelName || "creator")}</strong>
          </a>
          <div style="font-size:15px;font-weight:700;line-height:1.3;">${esc(s.title || "Untitled Short")}</div>
          <div style="font-size:12px;opacity:0.8;margin-top:4px;">${fmtCount(s.viewCount)} views</div>
        </div>
      </div>
    </div>`;

  document.getElementById("shortPlayTrigger").onclick = playCurrentShort;
  document.getElementById("prevShort").onclick = () => { if (idx > 0) { idx--; renderStage(); } };
  document.getElementById("nextShort").onclick = () => { if (idx < shorts.length - 1) { idx++; renderStage(); } };
  document.getElementById("sShare").onclick = () => shareVideo(s);
  document.getElementById("sLike").onclick = async () => {
    if (!state.user) return toast("Sign in with Google to like", "error");
    try {
      await setVideoReaction(state.user.uid, s.id, "LIKE");
      if (!state.collections.likedIds.includes(s.id)) state.collections.likedIds.push(s.id);
      toast("Liked Short!", "success");
      renderStage();
    } catch (err) { toast(err.message, "error"); }
  };
}

document.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" && idx < shorts.length - 1) { idx++; renderStage(); }
  if (e.key === "ArrowUp" && idx > 0) { idx--; renderStage(); }
});

(async () => {
  try {
    const data = await apiGet("/api/catalog?is_short=true&limit=24&offset=0");
    shorts = data.items || [];
    if (startCode) {
      const found = shorts.findIndex((x) => x.id === startCode || x.shareCode === startCode);
      if (found >= 0) idx = found;
    }
    renderStage();
  } catch (err) {
    main.innerHTML = `<div class="empty-state"><div class="big-ico">⚠️</div><strong>${esc(err.message)}</strong></div>`;
  }
})();
