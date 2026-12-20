// Dedicated Video Player Watch Page (reCAPTCHA v3 play/download tickets, 360p-2K quality, chapters, speed, theater/PiP, reactions, subscribe, comments preview, related, AI quick modal)
import {
  apiGet,
  apiPost,
  downloadLogStore,
  esc,
  fmtCount,
  fmtDuration,
  fmtTimeAgo,
  getParam,
  getPrefs,
  historyStore,
  openModal,
  playTts,
  qualityLabel,
  queueStore,
  requestMediaTicket,
  safeUrl,
  shareVideo,
  state,
  stopTts,
  toast,
} from "../core.js";
import { bindCardMenus, FALLBACK_AV, FALLBACK_THUMB, openReportModal } from "../cards.js";
import { addCommentDoc, isSubscribedToChannel, setVideoReaction, toggleSubscribeDoc, toggleWatchLaterDoc } from "../firebase-client.js";
import { mountShell } from "../nav.js";

const main = mountShell("home");
bindCardMenus();

const videoCode = getParam("v") || getParam("id") || window.location.pathname.split("/video/")[1]?.split("/")[0] || "";
const startAtSec = Math.max(0, Number(getParam("t", "0")) || 0);

main.innerHTML = `<div class="empty-state"><span class="spinner"></span><p>Loading video…</p></div>`;

let video = null;
let comments = [];
let playerEl = null;
let activeQuality = "";
let subscribed = false;

function renderChapters(chapters) {
  if (!Array.isArray(chapters) || !chapters.length) return "";
  return `
    <div class="row" style="margin-top:10px;gap:6px;">
      ${chapters.map((ch) => {
        const sec = Number(ch.timeSec ?? ch.startSec ?? ch.seconds ?? 0);
        return `<button type="button" class="chapter-pill" data-seek="${sec}"><span class="text-primary">${esc(fmtDuration(sec) || "0:00")}</span> ${esc(ch.title || ch.label || "Chapter")}</button>`;
      }).join("")}
    </div>`;
}

function renderRelated(items) {
  if (!items || !items.length) return `<p class="muted">No related videos yet.</p>`;
  return items.map((r) => `
    <a href="/watch.html?v=${encodeURIComponent(r.shareCode || r.id)}" class="related-item">
      <div class="related-thumb">
        <img src="${esc(safeUrl(r.thumbnailUrl, FALLBACK_THUMB))}" alt="${esc(r.title)}" loading="lazy">
        ${r.durationSec || r.durationMs ? `<span class="vduration">${esc(fmtDuration(r.durationSec || r.durationMs))}</span>` : ""}
      </div>
      <div style="flex:1;min-width:0;">
        <div style="font-size:13.5px;font-weight:700;line-height:1.28;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${esc(r.title || "Untitled")}</div>
        <div class="vsub" style="margin-top:4px;">${esc(r.channelName || "")}</div>
        <div class="vsub">${fmtCount(r.viewCount)} views</div>
      </div>
    </a>`).join("");
}

function renderCommentPreview() {
  const top = comments.filter((c) => !c.parentCommentId).slice(0, 5);
  if (!top.length) return `<p class="muted">No comments yet. Be the first to comment!</p>`;
  return top.map((c) => `
    <div class="comment-item">
      <img class="vavatar" src="${esc(safeUrl(c.userAvatarUrl, FALLBACK_AV))}" alt="">
      <div class="comment-body">
        <div class="comment-head">
          <strong>${esc(c.userName || "Viewer")}</strong>
          ${c.isPinned ? `<span class="badge badge-ok">📌 Pinned</span>` : ""}
          ${c.isCreatorHearted ? `<span class="badge">❤️</span>` : ""}
          <span class="text-muted">${fmtTimeAgo(c.createdAt)}</span>
        </div>
        <p class="comment-text">${esc(c.text)}</p>
      </div>
    </div>`).join("");
}

async function startPlayback(quality = "") {
  const gate = document.getElementById("playerGate");
  const playBtn = document.getElementById("gatePlayBtn");
  if (playBtn) { playBtn.disabled = true; playBtn.textContent = "Verifying ticket…"; }
  try {
    const ticket = await requestMediaTicket(video.id, "play", quality || getPrefs().defaultQuality);
    activeQuality = ticket.selectedQuality || "Original";
    playerEl.src = ticket.streamUrl;
    playerEl.classList.remove("hidden");
    gate?.classList.add("hidden");
    const qSel = document.getElementById("qualitySelect");
    if (qSel && Array.isArray(ticket.availableQualities)) {
      qSel.innerHTML = ticket.availableQualities.map((q) => `<option value="${esc(q)}" ${q === activeQuality ? "selected" : ""}>${esc(qualityLabel(q))}</option>`).join("");
    }
    if (startAtSec > 0) {
      playerEl.addEventListener("loadedmetadata", () => { try { playerEl.currentTime = startAtSec; } catch {} }, { once: true });
    }
    await playerEl.play().catch(() => {});
    historyStore.push(video, startAtSec);
    toast(`Playing in ${qualityLabel(activeQuality)}`, "success");
  } catch (err) {
    toast(err.message || "Could not start playback", "error");
    if (playBtn) { playBtn.disabled = false; playBtn.textContent = "▶ Try Again"; }
  }
}

async function startDownload() {
  const btn = document.getElementById("btnDownload");
  btn.disabled = true;
  btn.textContent = "Preparing…";
  try {
    const q = document.getElementById("qualitySelect")?.value || "";
    const ticket = await requestMediaTicket(video.id, "download", q);
    const a = document.createElement("a");
    a.href = ticket.streamUrl;
    a.download = ticket.downloadFilename || "zeeflix_video.mp4";
    document.body.appendChild(a);
    a.click();
    a.remove();
    downloadLogStore.add({
      id: video.id,
      shareCode: video.shareCode || "",
      title: video.title,
      quality: ticket.selectedQuality || q || "HD",
      filename: ticket.downloadFilename || "zeeflix_video.mp4",
    });
    toast(`Download started (${qualityLabel(ticket.selectedQuality)})`, "success");
  } catch (err) {
    toast(err.message || "Download failed", "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "⬇️ Download";
  }
}

function openQuickAiModal() {
  openModal(
    `✨ Ask AI — ${video.title}`,
    `<div class="col">
      <div class="row">
        <button type="button" class="btn btn-sm btn-primary" id="qaiSum">Summarize</button>
        <button type="button" class="btn btn-sm" id="qaiRec">Similar Picks</button>
        <button type="button" class="btn btn-sm" id="qaiTts">🔊 Listen</button>
        <button type="button" class="btn btn-sm" id="qaiStop">⏹ Stop</button>
        <a href="/ai.html?v=${encodeURIComponent(video.shareCode || video.id)}" class="btn btn-sm btn-ghost">Full AI Page →</a>
      </div>
      <div id="qaiOut" class="desc-box" style="min-height:110px;">Tap Summarize or ask a question about this video.</div>
      <form id="qaiForm" class="row" style="flex-wrap:nowrap;">
        <input class="input" name="msg" placeholder="Ask anything about this video…" required>
        <button class="btn btn-primary" type="submit">Send</button>
      </form>
    </div>`,
    (body) => {
      const out = body.querySelector("#qaiOut");
      let lastReply = "";
      const run = async (mode, message) => {
        out.textContent = "Thinking…";
        try {
          const res = await apiPost("/api/ai?action=chat", {
            video_id: video.id,
            mode,
            message,
            title: video.title,
            description: video.description || "",
          });
          lastReply = res.reply || res.answer || res.message || JSON.stringify(res);
          out.textContent = lastReply;
        } catch (err) {
          out.textContent = `Error: ${err.message}`;
        }
      };
      body.querySelector("#qaiSum").onclick = () => run("summarize", "Summarize this video briefly.");
      body.querySelector("#qaiRec").onclick = () => run("recommend", "Recommend similar videos or anime.");
      body.querySelector("#qaiTts").onclick = () => lastReply ? playTts(lastReply, getPrefs().dubLang) : toast("Generate a reply first", "info");
      body.querySelector("#qaiStop").onclick = stopTts;
      body.querySelector("#qaiForm").onsubmit = (e) => {
        e.preventDefault();
        const m = new FormData(e.target).get("msg");
        e.target.reset();
        run("chat", m);
      };
    }
  );
}

async function init() {
  if (!videoCode) {
    main.innerHTML = `<div class="empty-state"><div class="big-ico">🎬</div><strong>No video selected</strong><p><a href="/home.html" class="btn btn-primary">Go to Home</a></p></div>`;
    return;
  }
  try {
    const [detail, relData] = await Promise.all([
      apiGet(`/api/catalog?action=video&id=${encodeURIComponent(videoCode)}`),
      apiGet(`/api/catalog?action=related&id=${encodeURIComponent(videoCode)}&limit=10`).catch(() => ({ items: [] })),
    ]);
    video = detail.video;
    comments = detail.comments || [];
    if (!video) throw new Error("Video not found");
    document.title = `${video.title || "Watch"} — ZeeFlix`;

    if (state.user && video.channelId) {
      subscribed = await isSubscribedToChannel(state.user.uid, video.channelId);
    }

    const liked = state.collections.likedIds.includes(video.id);
    const saved = state.collections.watchLaterIds.includes(video.id);
    const qOpts = (video.availableQualities && video.availableQualities.length ? video.availableQualities : ["360p", "720p", "1080p", "1440p"]);

    main.innerHTML = `
      <div class="watch-layout" id="watchLayout">
        <div>
          <div class="player-frame">
            <video id="zfPlayer" class="hidden" controls playsinline preload="metadata" poster="${esc(safeUrl(video.thumbnailUrl, FALLBACK_THUMB))}"></video>
            <div class="player-gate" id="playerGate">
              <img class="player-poster-bg" src="${esc(safeUrl(video.thumbnailUrl, FALLBACK_THUMB))}" alt="">
              <div style="position:relative;z-index:2;max-width:440px;">
                <span class="badge badge-2k" style="margin-bottom:8px;">Protected Stream • reCAPTCHA v3</span>
                <h2 style="margin:0 0 8px;font-size:20px;">${esc(video.title || "Ready to play")}</h2>
                <p class="muted" style="margin:0 0 14px;font-size:13px;">Tap play to unlock a signed streaming ticket up to ${esc(qualityLabel(qOpts[qOpts.length - 1]))}.</p>
                <button type="button" class="btn btn-primary btn-lg" id="gatePlayBtn">▶ Play Video</button>
              </div>
            </div>
          </div>

          <div class="player-controls-bar">
            <div class="row">
              <label class="muted" style="font-size:12.5px;font-weight:700;">Quality</label>
              <select class="select" id="qualitySelect" style="width:auto;padding:6px 10px;">
                ${qOpts.map((q) => `<option value="${esc(q)}" ${q === getPrefs().defaultQuality ? "selected" : ""}>${esc(qualityLabel(q))}</option>`).join("")}
              </select>
              <label class="muted" style="font-size:12.5px;font-weight:700;">Speed</label>
              <select class="select" id="speedSelect" style="width:auto;padding:6px 10px;">
                <option value="0.5">0.5x</option>
                <option value="0.75">0.75x</option>
                <option value="1" selected>1x</option>
                <option value="1.25">1.25x</option>
                <option value="1.5">1.5x</option>
                <option value="2">2x</option>
              </select>
            </div>
            <div class="row">
              <button type="button" class="btn btn-sm" id="btnPip">🗗 PiP</button>
              <button type="button" class="btn btn-sm" id="btnTheater">↔ Theater</button>
              <button type="button" class="btn btn-sm" id="btnDownload">⬇️ Download</button>
            </div>
          </div>

          <h1 class="watch-title">${esc(video.title || "Untitled Video")}</h1>

          <div class="row-between" style="gap:14px;margin:10px 0;">
            <div class="row">
              <a href="/channel.html?id=${encodeURIComponent(video.channelId || "")}" class="row">
                <img class="vavatar" src="${esc(safeUrl(video.channelLogoUrl, FALLBACK_AV))}" alt="" style="width:42px;height:42px;">
                <div>
                  <strong style="display:block;">${esc(video.channelName || "ZeeFlix Creator")}</strong>
                  <small class="muted">${fmtCount(video.subscriberCount || 0)} subscribers</small>
                </div>
              </a>
              <button type="button" class="btn btn-sm ${subscribed ? "" : "btn-primary"}" id="btnSubscribe">${subscribed ? "Subscribed ✓" : "Subscribe"}</button>
            </div>

            <div class="row">
              <button type="button" class="btn btn-sm ${liked ? "active-pill" : ""}" id="btnLike">👍 ${fmtCount(video.likeCount)}</button>
              <button type="button" class="btn btn-sm" id="btnDislike">👎</button>
              <button type="button" class="btn btn-sm ${saved ? "active-pill" : ""}" id="btnSave">${saved ? "✓ Saved" : "🕒 Later"}</button>
              <button type="button" class="btn btn-sm" id="btnQueue">➕ Queue</button>
              <button type="button" class="btn btn-sm" id="btnShare">🔗 Share</button>
              <a href="/watch-party.html?v=${encodeURIComponent(video.shareCode || video.id)}" class="btn btn-sm">🎉 Watch Party</a>
              <button type="button" class="btn btn-sm btn-primary" id="btnAi">✨ Ask AI</button>
              <button type="button" class="btn btn-sm" id="btnReport">🚩</button>
            </div>
          </div>

          <div class="desc-box clamped" id="descBox">
            <strong>${fmtCount(video.viewCount)} views • ${fmtTimeAgo(video.createdAt)}</strong>
            ${video.categoryId ? ` • <span class="badge">${esc(video.categoryId)}</span>` : ""}
            <br><br>${esc(video.description || "No description provided.")}
          </div>
          <button type="button" class="btn btn-sm btn-ghost" id="btnDescToggle" style="margin-top:4px;">Show more</button>

          ${renderChapters(video.chapters)}

          <section class="panel" style="margin-top:18px;">
            <div class="panel-header">
              <h2 class="panel-title">💬 Comments (${comments.length})</h2>
              <a href="/comment.html?v=${encodeURIComponent(video.shareCode || video.id)}" class="btn btn-sm btn-primary">Open Full Comments Hub →</a>
            </div>
            <form id="quickCommentForm" class="row" style="margin-bottom:14px;flex-wrap:nowrap;">
              <input class="input" name="text" placeholder="Add a comment…" required>
              <button class="btn btn-primary" type="submit">Post</button>
            </form>
            <div id="commentPreviewList">${renderCommentPreview()}</div>
          </section>
        </div>

        <aside class="panel">
          <div class="panel-header">
            <h2 class="panel-title">Up Next</h2>
            <a href="/home.html" class="btn btn-sm btn-ghost">Home</a>
          </div>
          <div class="col">${renderRelated(relData.items || [])}</div>
        </aside>
      </div>
    `;

    playerEl = document.getElementById("zfPlayer");
    document.getElementById("gatePlayBtn").onclick = () => startPlayback();
    document.getElementById("qualitySelect").onchange = (e) => {
      if (!playerEl.classList.contains("hidden")) {
        const curTime = playerEl.currentTime || 0;
        startPlayback(e.target.value).then(() => {
          playerEl.addEventListener("loadedmetadata", () => { try { playerEl.currentTime = curTime; } catch {} }, { once: true });
        });
      }
    };
    document.getElementById("speedSelect").onchange = (e) => { playerEl.playbackRate = Number(e.target.value) || 1; };
    document.getElementById("btnPip").onclick = async () => {
      if (document.pictureInPictureElement) await document.exitPictureInPicture().catch(() => {});
      else if (playerEl.requestPictureInPicture) await playerEl.requestPictureInPicture().catch(() => toast("Play video first for PiP", "info"));
    };
    document.getElementById("btnTheater").onclick = () => document.getElementById("watchLayout").classList.toggle("theater");
    document.getElementById("btnDownload").onclick = startDownload;
    document.getElementById("btnQueue").onclick = () => { queueStore.add(video); toast("Added to Watch Queue", "success"); };
    document.getElementById("btnShare").onclick = () => shareVideo(video);
    document.getElementById("btnAi").onclick = openQuickAiModal;
    document.getElementById("btnReport").onclick = () => openReportModal("video", video.id);

    document.getElementById("btnDescToggle").onclick = (e) => {
      const box = document.getElementById("descBox");
      box.classList.toggle("clamped");
      e.target.textContent = box.classList.contains("clamped") ? "Show more" : "Show less";
    };

    document.querySelectorAll("[data-seek]").forEach((btn) => {
      btn.onclick = () => {
        if (playerEl.classList.contains("hidden")) {
          toast("Start playback first to jump to a chapter", "info");
          return;
        }
        playerEl.currentTime = Number(btn.getAttribute("data-seek")) || 0;
        playerEl.play().catch(() => {});
      };
    });

    document.getElementById("btnSubscribe").onclick = async (e) => {
      if (!state.user) return toast("Sign in with Google to subscribe", "error");
      subscribed = !subscribed;
      try {
        await toggleSubscribeDoc(state.user.uid, video.channelId, subscribed);
        e.target.textContent = subscribed ? "Subscribed ✓" : "Subscribe";
        e.target.classList.toggle("btn-primary", !subscribed);
        toast(subscribed ? "Subscribed!" : "Unsubscribed", "success");
      } catch (err) { subscribed = !subscribed; toast(err.message, "error"); }
    };

    document.getElementById("btnLike").onclick = async (e) => {
      if (!state.user) return toast("Sign in with Google to like", "error");
      try {
        await setVideoReaction(state.user.uid, video.id, "LIKE");
        if (!state.collections.likedIds.includes(video.id)) state.collections.likedIds.push(video.id);
        e.target.classList.add("active-pill");
        toast("Liked video!", "success");
      } catch (err) { toast(err.message, "error"); }
    };

    document.getElementById("btnDislike").onclick = async () => {
      if (!state.user) return toast("Sign in with Google first", "error");
      try {
        await setVideoReaction(state.user.uid, video.id, "DISLIKE");
        state.collections.likedIds = state.collections.likedIds.filter((x) => x !== video.id);
        document.getElementById("btnLike").classList.remove("active-pill");
        toast("Feedback saved", "info");
      } catch (err) { toast(err.message, "error"); }
    };

    document.getElementById("btnSave").onclick = async (e) => {
      if (!state.user) return toast("Sign in with Google to save", "error");
      const add = !state.collections.watchLaterIds.includes(video.id);
      try {
        await toggleWatchLaterDoc(state.user.uid, video.id, add);
        if (add) state.collections.watchLaterIds.push(video.id);
        else state.collections.watchLaterIds = state.collections.watchLaterIds.filter((x) => x !== video.id);
        e.target.classList.toggle("active-pill", add);
        e.target.textContent = add ? "✓ Saved" : "🕒 Later";
        toast(add ? "Saved to Watch Later" : "Removed", "success");
      } catch (err) { toast(err.message, "error"); }
    };

    document.getElementById("quickCommentForm").onsubmit = async (e) => {
      e.preventDefault();
      if (!state.user) return toast("Sign in with Google to comment", "error");
      const txt = new FormData(e.target).get("text").trim();
      if (!txt) return;
      try {
        const cid = await addCommentDoc({
          user: state.user,
          videoId: video.id,
          text: txt,
          timestampSec: playerEl && !playerEl.classList.contains("hidden") ? playerEl.currentTime : 0,
          isPremium: state.isPremium,
        });
        comments.unshift({ id: cid, userName: state.user.displayName || "Viewer", userAvatarUrl: state.user.photoURL || "", text: txt, createdAt: Date.now() });
        document.getElementById("commentPreviewList").innerHTML = renderCommentPreview();
        e.target.reset();
        toast("Comment posted!", "success");
      } catch (err) { toast(err.message, "error"); }
    };

    // Save watch progress every 15s
    let lastSaved = 0;
    playerEl.addEventListener("timeupdate", () => {
      const now = Date.now();
      if (now - lastSaved > 15000 && playerEl.currentTime > 2) {
        lastSaved = now;
        historyStore.push(video, playerEl.currentTime);
      }
    });
  } catch (err) {
    main.innerHTML = `<div class="empty-state"><div class="big-ico">⚠️</div><strong>${esc(err.message || "Video unavailable")}</strong><p><a href="/home.html" class="btn btn-primary">Back to Home</a></p></div>`;
  }
}

init();
