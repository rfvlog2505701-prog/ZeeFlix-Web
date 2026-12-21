// Advanced Custom Video Player Watch Page for ZeeFlix Web v45.0
// Features: Instant Autoplay, Custom Web Audio Voice & Dub Switcher, 360p-2K Quality,
// Speed, Chapters, Theater/PiP, Fullscreen, Silent reCAPTCHA v3 & Direct Firestore Fallback.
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
import {
  addCommentDoc,
  fetchFirestoreVideoByCodeOrId,
  isSubscribedToChannel,
  setVideoReaction,
  toggleSubscribeDoc,
  toggleWatchLaterDoc,
} from "../firebase-client.js";
import { svgIcon } from "../icons.js";
import { mountShell } from "../nav.js";

const main = mountShell("home");
bindCardMenus();

const videoCode =
  getParam("v") ||
  getParam("id") ||
  (window.location.pathname.startsWith("/video/")
    ? window.location.pathname.split("/video/")[1]?.split("/")[0]?.split("?")[0]
    : "");
const startAtSec = Math.max(0, Number(getParam("t", "0")) || 0);

main.innerHTML = `<div class="empty-state"><span class="spinner"></span><p>Loading video…</p></div>`;

let video = null;
let comments = [];
let playerEl = null;
let activeQuality = "";
let subscribed = false;
let audioCtx = null;
let audioSourceNode = null;
let biquadFilter = null;
let activeAudioPreset = "normal";

// Web Audio API FX Presets for voice & tone customizing
function applyAudioPreset(preset) {
  activeAudioPreset = preset;
  if (!playerEl) return;
  try {
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      audioCtx = new AudioContext();
      audioSourceNode = audioCtx.createMediaElementSource(playerEl);
      biquadFilter = audioCtx.createBiquadFilter();
      audioSourceNode.connect(biquadFilter);
      biquadFilter.connect(audioCtx.destination);
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }

    if (preset === "bass_boost") {
      biquadFilter.type = "lowshelf";
      biquadFilter.frequency.value = 160;
      biquadFilter.gain.value = 8;
    } else if (preset === "vocal_boost") {
      biquadFilter.type = "peaking";
      biquadFilter.frequency.value = 2400;
      biquadFilter.Q.value = 1.2;
      biquadFilter.gain.value = 6;
    } else if (preset === "high_pitch") {
      biquadFilter.type = "highshelf";
      biquadFilter.frequency.value = 3200;
      biquadFilter.gain.value = 7;
      playerEl.playbackRate = 1.15;
    } else if (preset === "deep_voice") {
      biquadFilter.type = "lowpass";
      biquadFilter.frequency.value = 1800;
      biquadFilter.gain.value = 4;
      playerEl.playbackRate = 0.9;
    } else if (preset === "cinema") {
      biquadFilter.type = "peaking";
      biquadFilter.frequency.value = 800;
      biquadFilter.gain.value = -3;
    } else {
      // Normal
      biquadFilter.type = "allpass";
      biquadFilter.frequency.value = 1000;
      biquadFilter.gain.value = 0;
      playerEl.playbackRate = 1;
    }
  } catch {
    // If Web Audio already hooked or blocked by browser CORS, continue smoothly
  }
}

function renderChapters(chapters) {
  if (!Array.isArray(chapters) || !chapters.length) return "";
  return `
    <div class="row" style="margin-top:10px;gap:6px;">
      ${chapters
        .map((ch) => {
          const sec = Number(ch.timeSec ?? ch.startSec ?? ch.seconds ?? 0);
          return `<button type="button" class="chapter-pill" data-seek="${sec}"><span class="text-primary">${esc(
            fmtDuration(sec) || "0:00"
          )}</span> ${esc(ch.title || ch.label || "Chapter")}</button>`;
        })
        .join("")}
    </div>`;
}

function renderRelated(items) {
  if (!items || !items.length) return `<p class="muted">No related videos yet.</p>`;
  return items
    .map(
      (r) => `
    <a href="/watch.html?v=${encodeURIComponent(r.shareCode || r.id)}" class="related-item">
      <div class="related-thumb">
        <img src="${esc(safeUrl(r.thumbnailUrl, FALLBACK_THUMB))}" alt="${esc(r.title)}" loading="lazy">
        ${r.durationSec || r.durationMs ? `<span class="vduration">${esc(fmtDuration(r.durationSec || r.durationMs))}</span>` : ""}
      </div>
      <div style="flex:1;min-width:0;">
        <div style="font-size:13.5px;font-weight:700;line-height:1.28;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${esc(
          r.title || "Untitled"
        )}</div>
        <div class="vsub" style="margin-top:4px;">${esc(r.channelName || "")}</div>
        <div class="vsub">${fmtCount(r.viewCount)} views</div>
      </div>
    </a>`
    )
    .join("");
}

function renderCommentPreview() {
  const top = comments.filter((c) => !c.parentCommentId).slice(0, 6);
  if (!top.length) return `<p class="muted">No comments yet. Be the first to share your thoughts!</p>`;
  return top
    .map(
      (c) => `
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
    </div>`
    )
    .join("");
}

// Seamless immediate playback resolution (Ticket with silent fallback to direct stream)
async function startPlayback(requestedQuality = "") {
  if (!playerEl || !video) return;
  const q = requestedQuality || getPrefs().defaultQuality || "1080p";

  let streamUrl = "";
  try {
    const ticket = await requestMediaTicket(video.id, "play", q);
    streamUrl = ticket.streamUrl || "";
    activeQuality = ticket.selectedQuality || q;
  } catch {
    // Graceful direct fallback so playback NEVER halts if converter API is sleeping
    const qs = video.qualitySources || {};
    streamUrl = qs[q] || qs["1080p"] || qs["720p"] || qs["360p"] || video.videoUrl || "";
    activeQuality = q;
  }

  if (!streamUrl && video.videoUrl) {
    streamUrl = video.videoUrl;
  }

  if (!streamUrl) {
    toast("Video stream is still encoding. Please try again shortly.", "warning");
    return;
  }

  const curTime = playerEl.currentTime || startAtSec || 0;
  playerEl.src = streamUrl;

  if (curTime > 0) {
    playerEl.addEventListener(
      "loadedmetadata",
      () => {
        try {
          playerEl.currentTime = curTime;
        } catch {}
      },
      { once: true }
    );
  }

  try {
    await playerEl.play();
  } catch {
    // Autoplay policy fallback: mute and play
    playerEl.muted = true;
    playerEl.play().catch(() => {});
  }

  historyStore.push(video, curTime);
  updateCustomPlayerUI();
}

async function startDownload() {
  const btn = document.getElementById("btnDownload");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Preparing…";
  }
  try {
    const q = document.getElementById("zfQualitySel")?.value || "";
    let downloadUrl = "";
    let downloadName = `${(video.title || "zeeflix_video").replace(/[^a-zA-Z0-9_-]/g, "_")}.mp4`;

    try {
      const ticket = await requestMediaTicket(video.id, "download", q);
      downloadUrl = ticket.streamUrl || "";
      if (ticket.downloadFilename) downloadName = ticket.downloadFilename;
    } catch {
      const qs = video.qualitySources || {};
      downloadUrl = qs[q] || video.videoUrl || "";
    }

    if (!downloadUrl) throw new Error("Download stream not ready");

    const a = document.createElement("a");
    a.href = downloadUrl;
    a.download = downloadName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    downloadLogStore.add({
      id: video.id,
      shareCode: video.shareCode || "",
      title: video.title,
      quality: q || "HD",
      filename: downloadName,
    });
    toast(`Download initiated (${q || "HD"})`, "success");
  } catch (err) {
    toast(err.message || "Download failed", "error");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `${svgIcon("download", 16)} <span>Download</span>`;
    }
  }
}

function updateCustomPlayerUI() {
  const playBtn = document.getElementById("zfPlayPauseBtn");
  const centerBtn = document.getElementById("zfCenterPlay");
  if (!playerEl) return;
  const isPaused = playerEl.paused;
  if (playBtn) playBtn.innerHTML = svgIcon(isPaused ? "play" : "pause", 20);
  if (centerBtn) {
    centerBtn.innerHTML = svgIcon(isPaused ? "play" : "pause", 44);
    centerBtn.classList.toggle("paused", isPaused);
  }
}

async function init() {
  if (!videoCode) {
    main.innerHTML = `
      <div class="empty-state">
        <div class="big-ico">${svgIcon("play", 48)}</div>
        <h2>No video selected</h2>
        <p>Return to home and pick any video to watch.</p>
        <a href="/home.html" class="btn btn-primary btn-lg">Explore Feed</a>
      </div>`;
    return;
  }

  // 1. Fetch catalog detail (with automatic direct Firestore fallback)
  try {
    const detail = await apiGet(`/api/catalog?action=video&id=${encodeURIComponent(videoCode)}`);
    video = detail.video;
    comments = detail.comments || [];
  } catch {
    // If upstream converter server is not configured in Vercel, fetch directly from Firestore!
    video = await fetchFirestoreVideoByCodeOrId(videoCode);
  }

  if (!video) {
    video = await fetchFirestoreVideoByCodeOrId(videoCode);
  }

  if (!video) {
    main.innerHTML = `
      <div class="empty-state">
        <div class="big-ico">⚠️</div>
        <h2>Video Not Found</h2>
        <p>The requested video does not exist or has been removed.</p>
        <a href="/home.html" class="btn btn-primary">Go to Home Feed</a>
      </div>`;
    return;
  }

  document.title = `${video.title || "Watch"} — ZeeFlix`;

  // Fetch related videos
  let relItems = [];
  try {
    const relData = await apiGet(`/api/catalog?action=related&id=${encodeURIComponent(videoCode)}&limit=10`);
    relItems = relData.items || [];
  } catch {
    relItems = [];
  }

  if (state.user && video.channelId) {
    subscribed = await isSubscribedToChannel(state.user.uid, video.channelId).catch(() => false);
  }

  const liked = state.collections.likedIds.includes(video.id);
  const saved = state.collections.watchLaterIds.includes(video.id);
  const rawQualities = Array.isArray(video.availableQualities) && video.availableQualities.length
    ? video.availableQualities
    : ["360p", "720p", "1080p", "1440p"];
  const audioTracksList = Array.isArray(video.audioTracks) && video.audioTracks.length
    ? video.audioTracks
    : ["Original Audio"];

  main.innerHTML = `
    <div class="watch-layout" id="watchLayout">
      <div class="watch-primary-col">
        <!-- Custom ZeeFlix Video Player Frame -->
        <div class="custom-player-wrapper" id="playerWrap">
          <video
            id="zfPlayer"
            class="custom-video-screen"
            playsinline
            poster="${esc(safeUrl(video.thumbnailUrl, FALLBACK_THUMB))}"
          ></video>

          <!-- Ambient Glow Background -->
          <div class="player-ambient-glow" id="ambientGlow"></div>

          <!-- Big Center Play / Seek Ripple -->
          <button type="button" class="player-center-ripple" id="zfCenterPlay" aria-label="Toggle Play">
            ${svgIcon("play", 48)}
          </button>

          <!-- Skip +/-10s Indicators -->
          <div class="player-seek-ripple left" id="seekRippleLeft">-10s</div>
          <div class="player-seek-ripple right" id="seekRippleRight">+10s</div>

          <!-- Custom Player Controls Bar -->
          <div class="player-custom-ui" id="playerControls">
            <!-- Scrubber Timeline -->
            <div class="timeline-bar-wrap" id="timelineWrap">
              <div class="timeline-progress-buffered" id="timelineBuf"></div>
              <div class="timeline-progress-played" id="timelinePlay"></div>
              <div class="timeline-thumb"></div>
              <div class="timeline-hover-time" id="timelineHover">0:00</div>
            </div>

            <div class="player-controls-row">
              <div class="row" style="gap:12px;">
                <button type="button" class="player-ctrl-btn" id="zfPlayPauseBtn" aria-label="Play">
                  ${svgIcon("play", 20)}
                </button>
                <button type="button" class="player-ctrl-btn" id="zfRewindBtn" title="Back 10s">
                  -10s
                </button>
                <button type="button" class="player-ctrl-btn" id="zfForwardBtn" title="Forward 10s">
                  +10s
                </button>

                <!-- Volume & Mute -->
                <div class="row volume-container" style="gap:6px;">
                  <button type="button" class="player-ctrl-btn" id="zfMuteBtn" aria-label="Mute">
                    ${svgIcon("volume", 20)}
                  </button>
                  <input type="range" class="volume-slider" id="zfVolumeSlider" min="0" max="1" step="0.05" value="1">
                </div>

                <!-- Time display -->
                <span class="player-time-display" id="zfTimeDisplay">0:00 / 0:00</span>
              </div>

              <div class="row" style="gap:10px;">
                <!-- Voice & Audio Track Selector -->
                <div class="player-dropdown-wrap">
                  <button type="button" class="player-ctrl-btn" id="zfVoiceMenuBtn" title="Voice & Audio Track">
                    ${svgIcon("voice", 18)} <span>Audio</span>
                  </button>
                  <div class="player-dropdown-box hidden" id="zfVoiceDropdown">
                    <div class="dropdown-header">Audio &amp; Voice Track</div>
                    ${audioTracksList
                      .map(
                        (t) =>
                          `<button type="button" class="dropdown-item ${t === "Original Audio" ? "active" : ""}" data-voice-track="${esc(t)}">${esc(t)}</button>`
                      )
                      .join("")}
                    <div class="dropdown-divider"></div>
                    <div class="dropdown-header">Voice Effect / Presets</div>
                    <button type="button" class="dropdown-item active" data-audio-preset="normal">Normal (Original Voice)</button>
                    <button type="button" class="dropdown-item" data-audio-preset="vocal_boost">🎙️ Vocal Clarity Boost</button>
                    <button type="button" class="dropdown-item" data-audio-preset="bass_boost">🔊 Bass Boost (+8dB)</button>
                    <button type="button" class="dropdown-item" data-audio-preset="cinema">🎧 Cinema Surround</button>
                    <button type="button" class="dropdown-item" data-audio-preset="high_pitch">👧 Anime / High Pitch</button>
                    <button type="button" class="dropdown-item" data-audio-preset="deep_voice">🧔 Deep Male Pitch</button>
                  </div>
                </div>

                <!-- Quality Selector -->
                <div class="player-dropdown-wrap">
                  <button type="button" class="player-ctrl-btn" id="zfQualityMenuBtn" title="Quality">
                    ${svgIcon("quality", 18)} <span id="zfQualityLabel">Auto</span>
                  </button>
                  <div class="player-dropdown-box hidden" id="zfQualityDropdown">
                    <div class="dropdown-header">Resolution Quality</div>
                    ${rawQualities
                      .map(
                        (q) =>
                          `<button type="button" class="dropdown-item" data-quality-val="${esc(q)}">${esc(qualityLabel(q))}</button>`
                      )
                      .join("")}
                  </div>
                </div>

                <!-- Speed Selector -->
                <div class="player-dropdown-wrap">
                  <button type="button" class="player-ctrl-btn" id="zfSpeedMenuBtn" title="Speed">
                    ${svgIcon("speed", 18)} <span id="zfSpeedLabel">1x</span>
                  </button>
                  <div class="player-dropdown-box hidden" id="zfSpeedDropdown">
                    <div class="dropdown-header">Playback Speed</div>
                    ${["0.5", "0.75", "1", "1.25", "1.5", "2"]
                      .map(
                        (sp) =>
                          `<button type="button" class="dropdown-item ${sp === "1" ? "active" : ""}" data-speed-val="${sp}">${sp}x</button>`
                      )
                      .join("")}
                  </div>
                </div>

                <button type="button" class="player-ctrl-btn" id="zfPipBtn" title="Picture in Picture">
                  ${svgIcon("pip", 18)}
                </button>
                <button type="button" class="player-ctrl-btn" id="zfTheaterBtn" title="Theater Mode">
                  ↔
                </button>
                <button type="button" class="player-ctrl-btn" id="zfFullscreenBtn" title="Full Screen">
                  ${svgIcon("fullscreen", 18)}
                </button>
              </div>
            </div>
          </div>
        </div>

        <h1 class="watch-title">${esc(video.title || "Untitled Video")}</h1>

        <div class="row-between" style="gap:14px;margin:12px 0;">
          <div class="row" style="gap:12px;">
            <a href="/channel.html?id=${encodeURIComponent(video.channelId || "")}" class="row" style="gap:10px;">
              <img class="vavatar" src="${esc(safeUrl(video.channelLogoUrl, FALLBACK_AV))}" alt="" style="width:44px;height:44px;">
              <div>
                <strong style="display:block;font-size:15px;">${esc(video.channelName || "ZeeFlix Creator")}</strong>
                <small class="muted">${fmtCount(video.subscriberCount || 0)} subscribers</small>
              </div>
            </a>
            <button type="button" class="btn btn-sm ${subscribed ? "" : "btn-primary"}" id="btnSubscribe">
              ${subscribed ? "Subscribed ✓" : "Subscribe"}
            </button>
          </div>

          <div class="row" style="gap:8px;">
            <button type="button" class="btn btn-sm ${liked ? "active-pill" : ""}" id="btnLike">
              ${svgIcon("like", 16)} <span>${fmtCount(video.likeCount)}</span>
            </button>
            <button type="button" class="btn btn-sm" id="btnDislike">
              ${svgIcon("dislike", 16)}
            </button>
            <button type="button" class="btn btn-sm ${saved ? "active-pill" : ""}" id="btnSave">
              ${svgIcon("history", 16)} <span>${saved ? "Saved" : "Later"}</span>
            </button>
            <button type="button" class="btn btn-sm" id="btnQueue">
              ${svgIcon("playlists", 16)} <span>Queue</span>
            </button>
            <button type="button" class="btn btn-sm" id="btnShare">
              ${svgIcon("share", 16)} <span>Share</span>
            </button>
            <button type="button" class="btn btn-sm" id="btnDownload">
              ${svgIcon("download", 16)} <span>Download</span>
            </button>
            <a href="/watch-party.html?v=${encodeURIComponent(video.shareCode || video.id)}" class="btn btn-sm">
              ${svgIcon("party", 16)} <span>Watch Party</span>
            </a>
            <button type="button" class="btn btn-sm btn-primary" id="btnAi">
              ${svgIcon("ai", 16)} <span>Ask AI</span>
            </button>
          </div>
        </div>

        <div class="desc-box clamped" id="descBox">
          <strong>${fmtCount(video.viewCount)} views • ${fmtTimeAgo(video.createdAt)}</strong>
          ${video.categoryId ? ` • <span class="badge">${esc(video.categoryId)}</span>` : ""}
          <br><br>${esc(video.description || "No description provided.")}
        </div>
        <button type="button" class="btn btn-sm btn-ghost" id="btnDescToggle" style="margin-top:4px;">Show more</button>

        ${renderChapters(video.chapters)}

        <section class="panel" style="margin-top:20px;">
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

      <aside class="panel watch-sidebar-col">
        <div class="panel-header">
          <h2 class="panel-title">Up Next</h2>
          <a href="/home.html" class="btn btn-sm btn-ghost">Home</a>
        </div>
        <div class="col">${renderRelated(relItems)}</div>
      </aside>
    </div>
  `;

  playerEl = document.getElementById("zfPlayer");
  setupPlayerInteractions();

  // Instant Autoplay without any gate button!
  startPlayback(getPrefs().defaultQuality);
}

function setupPlayerInteractions() {
  const wrap = document.getElementById("playerWrap");
  const playBtn = document.getElementById("zfPlayPauseBtn");
  const centerBtn = document.getElementById("zfCenterPlay");
  const muteBtn = document.getElementById("zfMuteBtn");
  const volSlider = document.getElementById("zfVolumeSlider");
  const timeDisplay = document.getElementById("zfTimeDisplay");
  const timeline = document.getElementById("timelineWrap");
  const timelinePlayed = document.getElementById("timelinePlay");
  const timelineBuf = document.getElementById("timelineBuf");
  const timelineHover = document.getElementById("timelineHover");
  const leftRipple = document.getElementById("seekRippleLeft");
  const rightRipple = document.getElementById("seekRippleRight");

  const togglePlay = () => {
    if (!playerEl) return;
    if (playerEl.paused) playerEl.play().catch(() => {});
    else playerEl.pause();
    updateCustomPlayerUI();
  };

  playBtn.onclick = togglePlay;
  centerBtn.onclick = togglePlay;

  // Double click to seek +/-10s
  let clickTimer = null;
  wrap.addEventListener("click", (e) => {
    if (e.target.closest(".player-custom-ui")) return;
    const rect = wrap.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    if (clickTimer) {
      clearTimeout(clickTimer);
      clickTimer = null;
      if (clickX < rect.width * 0.4) {
        playerEl.currentTime = Math.max(0, playerEl.currentTime - 10);
        leftRipple.classList.add("show");
        setTimeout(() => leftRipple.classList.remove("show"), 500);
      } else if (clickX > rect.width * 0.6) {
        playerEl.currentTime = Math.min(playerEl.duration || 0, playerEl.currentTime + 10);
        rightRipple.classList.add("show");
        setTimeout(() => rightRipple.classList.remove("show"), 500);
      } else {
        togglePlay();
      }
    } else {
      clickTimer = setTimeout(() => {
        clickTimer = null;
        togglePlay();
      }, 260);
    }
  });

  document.getElementById("zfRewindBtn").onclick = () => {
    if (playerEl) playerEl.currentTime = Math.max(0, playerEl.currentTime - 10);
  };
  document.getElementById("zfForwardBtn").onclick = () => {
    if (playerEl) playerEl.currentTime = Math.min(playerEl.duration || 0, playerEl.currentTime + 10);
  };

  // Volume & Mute
  muteBtn.onclick = () => {
    if (!playerEl) return;
    playerEl.muted = !playerEl.muted;
    muteBtn.innerHTML = svgIcon(playerEl.muted ? "volume-mute" : "volume", 20);
    volSlider.value = playerEl.muted ? 0 : playerEl.volume;
  };
  volSlider.oninput = (e) => {
    if (!playerEl) return;
    playerEl.volume = Number(e.target.value);
    playerEl.muted = playerEl.volume === 0;
    muteBtn.innerHTML = svgIcon(playerEl.muted ? "volume-mute" : "volume", 20);
  };

  // Timeline Progress Scrubber
  playerEl.ontimeupdate = () => {
    if (!playerEl || !playerEl.duration) return;
    const pct = (playerEl.currentTime / playerEl.duration) * 100;
    timelinePlayed.style.width = `${pct}%`;
    timeDisplay.textContent = `${fmtDuration(playerEl.currentTime)} / ${fmtDuration(playerEl.duration)}`;
    if (playerEl.buffered.length > 0) {
      const bufEnd = playerEl.buffered.end(playerEl.buffered.length - 1);
      const bufPct = (bufEnd / playerEl.duration) * 100;
      timelineBuf.style.width = `${bufPct}%`;
    }
  };

  timeline.onclick = (e) => {
    const rect = timeline.getBoundingClientRect();
    const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    if (playerEl && playerEl.duration) {
      playerEl.currentTime = pos * playerEl.duration;
    }
  };

  timeline.onmousemove = (e) => {
    const rect = timeline.getBoundingClientRect();
    const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    timelineHover.style.left = `${pos * 100}%`;
    if (playerEl && playerEl.duration) {
      timelineHover.textContent = fmtDuration(pos * playerEl.duration);
    }
  };

  // Dropdowns (Voice, Quality, Speed)
  const closeAllDropdowns = () => {
    document.querySelectorAll(".player-dropdown-box").forEach((b) => b.classList.add("hidden"));
  };

  document.getElementById("zfVoiceMenuBtn").onclick = (e) => {
    e.stopPropagation();
    const d = document.getElementById("zfVoiceDropdown");
    const wasOpen = !d.classList.contains("hidden");
    closeAllDropdowns();
    if (!wasOpen) d.classList.remove("hidden");
  };

  document.getElementById("zfQualityMenuBtn").onclick = (e) => {
    e.stopPropagation();
    const d = document.getElementById("zfQualityDropdown");
    const wasOpen = !d.classList.contains("hidden");
    closeAllDropdowns();
    if (!wasOpen) d.classList.remove("hidden");
  };

  document.getElementById("zfSpeedMenuBtn").onclick = (e) => {
    e.stopPropagation();
    const d = document.getElementById("zfSpeedDropdown");
    const wasOpen = !d.classList.contains("hidden");
    closeAllDropdowns();
    if (!wasOpen) d.classList.remove("hidden");
  };

  document.addEventListener("click", () => closeAllDropdowns());

  // Voice presets selection
  document.querySelectorAll("[data-audio-preset]").forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll("[data-audio-preset]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const preset = btn.getAttribute("data-audio-preset");
      applyAudioPreset(preset);
      toast(`Applied Audio Preset: ${btn.textContent.trim()}`, "info");
      closeAllDropdowns();
    };
  });

  // Quality change
  document.querySelectorAll("[data-quality-val]").forEach((btn) => {
    btn.onclick = () => {
      const q = btn.getAttribute("data-quality-val");
      document.getElementById("zfQualityLabel").textContent = qualityLabel(q);
      startPlayback(q);
      toast(`Switched quality to ${qualityLabel(q)}`, "info");
      closeAllDropdowns();
    };
  });

  // Speed change
  document.querySelectorAll("[data-speed-val]").forEach((btn) => {
    btn.onclick = () => {
      const s = Number(btn.getAttribute("data-speed-val"));
      playerEl.playbackRate = s;
      document.getElementById("zfSpeedLabel").textContent = `${s}x`;
      toast(`Speed set to ${s}x`, "info");
      closeAllDropdowns();
    };
  });

  // PiP & Fullscreen & Theater
  document.getElementById("zfPipBtn").onclick = async () => {
    if (document.pictureInPictureElement) await document.exitPictureInPicture().catch(() => {});
    else if (playerEl.requestPictureInPicture) await playerEl.requestPictureInPicture().catch(() => {});
  };

  document.getElementById("zfTheaterBtn").onclick = () => {
    document.getElementById("watchLayout").classList.toggle("theater");
  };

  document.getElementById("zfFullscreenBtn").onclick = () => {
    if (!document.fullscreenElement) wrap.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  };

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
    if (e.key === " " || e.key === "k") {
      e.preventDefault();
      togglePlay();
    } else if (e.key === "f") {
      document.getElementById("zfFullscreenBtn").click();
    } else if (e.key === "m") {
      muteBtn.click();
    } else if (e.key === "ArrowLeft" || e.key === "j") {
      document.getElementById("zfRewindBtn").click();
    } else if (e.key === "ArrowRight" || e.key === "l") {
      document.getElementById("zfForwardBtn").click();
    }
  });

  // Social & Actions
  document.getElementById("btnDownload").onclick = startDownload;
  document.getElementById("btnShare").onclick = () => shareVideo(video);
  document.getElementById("btnQueue").onclick = () => {
    queueStore.add(video);
    toast("Added to Queue", "success");
  };
  document.getElementById("btnLike").onclick = async () => {
    if (!state.user) return toast("Sign in to like this video", "error");
    try {
      await setVideoReaction(state.user.uid, video.id, "LIKE");
      toast("Liked video!", "success");
    } catch (err) {
      toast(err.message || "Failed to like", "error");
    }
  };
  document.getElementById("btnSubscribe").onclick = async () => {
    if (!state.user) return toast("Sign in to subscribe", "error");
    try {
      subscribed = !subscribed;
      await toggleSubscribeDoc(state.user.uid, video.channelId, subscribed);
      const b = document.getElementById("btnSubscribe");
      b.textContent = subscribed ? "Subscribed ✓" : "Subscribe";
      b.classList.toggle("btn-primary", !subscribed);
      toast(subscribed ? "Subscribed to channel!" : "Unsubscribed", "info");
    } catch (err) {
      toast(err.message || "Action failed", "error");
    }
  };

  document.getElementById("btnDescToggle").onclick = (e) => {
    const box = document.getElementById("descBox");
    box.classList.toggle("clamped");
    e.target.textContent = box.classList.contains("clamped") ? "Show more" : "Show less";
  };
}

init();
