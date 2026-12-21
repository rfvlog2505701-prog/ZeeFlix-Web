// High-Performance Fullscreen Swipe Shorts (TikTok / YouTube Shorts style)
// Vertical Scroll-Snap, Touch Swipe, Seamless Autoplay, Sound Toggle, Firestore Fallback
import {
  apiGet,
  esc,
  fmtCount,
  getParam,
  historyStore,
  requestMediaTicket,
  safeUrl,
  shareVideo,
  state,
  toast,
} from "../core.js";
import { FALLBACK_AV, FALLBACK_THUMB } from "../cards.js";
import { fetchFirestoreShorts, isSubscribedToChannel, setVideoReaction, toggleSubscribeDoc } from "../firebase-client.js";
import { svgIcon } from "../icons.js";
import { mountShell } from "../nav.js";

const main = mountShell("shorts");

let shorts = [];
let activeIndex = 0;
let isMuted = false;
const initialCode = getParam("v") || getParam("id") || "";

main.innerHTML = `<div class="empty-state"><span class="spinner"></span><p>Loading Shorts…</p></div>`;

function renderShortsFeed() {
  if (!shorts.length) {
    main.innerHTML = `
      <div class="empty-state">
        <div class="big-ico">${svgIcon("shorts", 48)}</div>
        <h2>No Shorts Available Yet</h2>
        <p>Upload short portrait videos (up to 60s) from the Creator Studio.</p>
        <a href="/upload.html" class="btn btn-primary btn-lg">${svgIcon("upload", 18)} Upload a Short</a>
      </div>`;
    return;
  }

  main.innerHTML = `
    <div class="shorts-fullscreen-feed" id="shortsFeed">
      ${shorts
        .map((s, i) => {
          const liked = state.collections.likedIds.includes(s.id);
          const thumb = safeUrl(s.thumbnailUrl, FALLBACK_THUMB);
          const av = safeUrl(s.channelLogoUrl, FALLBACK_AV);
          return `
            <section class="short-slide ${i === activeIndex ? "active" : ""}" data-index="${i}" data-id="${esc(s.id)}" data-code="${esc(s.shareCode || s.id)}">
              <div class="short-video-container">
                <video
                  class="short-video-el"
                  id="sv-${i}"
                  playsinline
                  loop
                  preload="${Math.abs(i - activeIndex) <= 1 ? "auto" : "none"}"
                  poster="${esc(thumb)}"
                ></video>

                <!-- Center Tap Ripple Indicator -->
                <div class="short-center-feedback" id="scf-${i}">
                  ${svgIcon("play", 48, "feedback-ico")}
                </div>

                <!-- Sound Mute/Unmute Badge -->
                <button type="button" class="short-sound-btn" id="snd-${i}" aria-label="Toggle sound">
                  ${svgIcon(isMuted ? "volume-mute" : "volume", 20)}
                </button>

                <!-- Bottom Metadata Overlay -->
                <div class="short-meta-overlay">
                  <div class="row" style="gap:10px;margin-bottom:8px;">
                    <a href="/channel.html?id=${encodeURIComponent(s.channelId || "")}" class="row" style="gap:8px;">
                      <img class="vavatar" src="${esc(av)}" alt="${esc(s.channelName || "Creator")}" style="width:36px;height:36px;border:2px solid #fff;">
                      <strong style="color:#fff;font-size:14px;text-shadow:0 1px 3px rgba(0,0,0,0.8);">@${esc(s.channelName || "creator")}</strong>
                    </a>
                    <button type="button" class="btn btn-sm btn-primary s-sub-btn" data-sub-channel="${esc(s.channelId || "")}">Subscribe</button>
                  </div>
                  <h3 class="short-title">${esc(s.title || "ZeeFlix Short")}</h3>
                  <div class="short-music-ticker">
                    <span class="ticker-ico">${svgIcon("voice", 14)}</span>
                    <span class="ticker-text">${esc(s.channelName || "Original Sound")} • ZeeFlix Audio</span>
                  </div>
                </div>

                <!-- Right Action Bar Overlay -->
                <div class="short-action-rail">
                  <button type="button" class="short-action-btn ${liked ? "liked" : ""}" data-action="like" data-id="${esc(s.id)}">
                    <div class="action-circle">${svgIcon("like", 24)}</div>
                    <span class="action-count">${fmtCount(s.likeCount || 0)}</span>
                  </button>

                  <button type="button" class="short-action-btn" data-action="dislike" data-id="${esc(s.id)}">
                    <div class="action-circle">${svgIcon("dislike", 24)}</div>
                    <span class="action-count">Dislike</span>
                  </button>

                  <a href="/comment.html?v=${encodeURIComponent(s.shareCode || s.id)}" class="short-action-btn">
                    <div class="action-circle">${svgIcon("status", 22)}</div>
                    <span class="action-count">${fmtCount(s.commentCount || 0)}</span>
                  </a>

                  <button type="button" class="short-action-btn" data-action="share" data-index="${i}">
                    <div class="action-circle">${svgIcon("share", 22)}</div>
                    <span class="action-count">Share</span>
                  </button>

                  <a href="/watch.html?v=${encodeURIComponent(s.shareCode || s.id)}" class="short-action-btn" title="Open in Player">
                    <div class="action-circle">${svgIcon("fullscreen", 20)}</div>
                    <span class="action-count">Full</span>
                  </a>
                </div>

                <!-- Progress bar at very bottom -->
                <div class="short-progress-track">
                  <div class="short-progress-bar" id="spb-${i}"></div>
                </div>
              </div>
            </section>`;
        })
        .join("")}
    </div>`;

  setupShortsInteraction();
}

let activePlayingIndex = -1;

async function playShortAtIndex(index) {
  if (index < 0 || index >= shorts.length) return;
  if (activePlayingIndex === index) return;

  // Pause previous video
  if (activePlayingIndex >= 0) {
    const prevVid = document.getElementById(`sv-${activePlayingIndex}`);
    if (prevVid) {
      prevVid.pause();
      prevVid.currentTime = 0;
    }
  }

  activePlayingIndex = index;
  activeIndex = index;
  const s = shorts[index];
  const vid = document.getElementById(`sv-${index}`);
  if (!vid) return;

  vid.muted = isMuted;

  // If source already assigned, just play
  if (vid.src) {
    vid.play().catch(() => {
      // Browser may block unmuted autoplay; fall back to muted autoplay
      vid.muted = true;
      isMuted = true;
      updateSoundButtons();
      vid.play().catch(() => {});
    });
    historyStore.push(s, 0);
    return;
  }

  // Resolve video stream URL:
  // 1. Try ticket proxy
  // 2. Fall back directly to direct videoUrl / qualitySources if converter is offline
  let streamUrl = "";
  try {
    const ticket = await requestMediaTicket(s.id, "play", "720p");
    streamUrl = ticket.streamUrl || "";
  } catch {
    streamUrl = s.videoUrl || (s.qualitySources && (s.qualitySources["720p"] || s.qualitySources["360p"] || s.qualitySources["Original"])) || "";
  }

  if (!streamUrl && s.videoUrl) {
    streamUrl = s.videoUrl;
  }

  if (streamUrl) {
    vid.src = streamUrl;
    vid.play().catch(() => {
      vid.muted = true;
      isMuted = true;
      updateSoundButtons();
      vid.play().catch(() => {});
    });
    historyStore.push(s, 0);
  }

  // Update progress bar
  vid.ontimeupdate = () => {
    const bar = document.getElementById(`spb-${index}`);
    if (bar && vid.duration) {
      const pct = (vid.currentTime / vid.duration) * 100;
      bar.style.width = `${pct}%`;
    }
  };

  // Sync address bar without reloading
  if (window.history && window.history.replaceState) {
    window.history.replaceState({}, "", `/shorts.html?v=${encodeURIComponent(s.shareCode || s.id)}`);
  }
}

function updateSoundButtons() {
  shorts.forEach((_, i) => {
    const btn = document.getElementById(`snd-${i}`);
    if (btn) btn.innerHTML = svgIcon(isMuted ? "volume-mute" : "volume", 20);
    const vid = document.getElementById(`sv-${i}`);
    if (vid) vid.muted = isMuted;
  });
}

function setupShortsInteraction() {
  const container = document.getElementById("shortsFeed");
  if (!container) return;

  // Use IntersectionObserver for 100% smooth scroll-snap swipe detection
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
          const idx = Number(entry.target.getAttribute("data-index"));
          if (!Number.isNaN(idx)) {
            playShortAtIndex(idx);
          }
        }
      });
    },
    { root: container, threshold: 0.6 }
  );

  document.querySelectorAll(".short-slide").forEach((slide) => {
    observer.observe(slide);
  });

  // Tap on video to toggle Play/Pause with center ripple
  document.querySelectorAll(".short-video-container").forEach((box, i) => {
    let lastTap = 0;
    box.addEventListener("click", (e) => {
      // Don't intercept clicks on buttons or links
      if (e.target.closest("button") || e.target.closest("a")) return;
      const now = Date.now();
      const vid = document.getElementById(`sv-${i}`);
      const feedback = document.getElementById(`scf-${i}`);

      // Double tap to like
      if (now - lastTap < 300) {
        lastTap = 0;
        const likeBtn = box.querySelector('[data-action="like"]');
        if (likeBtn) likeBtn.click();
        if (feedback) {
          feedback.innerHTML = svgIcon("like", 54, "heart-burst");
          feedback.classList.add("show");
          setTimeout(() => feedback.classList.remove("show"), 600);
        }
        return;
      }
      lastTap = now;

      if (!vid) return;
      if (vid.paused) {
        vid.play().catch(() => {});
        if (feedback) {
          feedback.innerHTML = svgIcon("play", 48, "feedback-ico");
          feedback.classList.add("show");
          setTimeout(() => feedback.classList.remove("show"), 500);
        }
      } else {
        vid.pause();
        if (feedback) {
          feedback.innerHTML = svgIcon("pause", 48, "feedback-ico");
          feedback.classList.add("show");
          setTimeout(() => feedback.classList.remove("show"), 500);
        }
      }
    });
  });

  // Sound toggle buttons
  document.querySelectorAll(".short-sound-btn").forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      isMuted = !isMuted;
      updateSoundButtons();
      toast(isMuted ? "Muted" : "Sound Unmuted", "info");
    };
  });

  // Action buttons
  document.querySelectorAll('[data-action="like"]').forEach((btn) => {
    btn.onclick = async (e) => {
      e.stopPropagation();
      const id = btn.getAttribute("data-id");
      if (!state.user) return toast("Sign in with Google to like", "error");
      try {
        await setVideoReaction(state.user.uid, id, "LIKE");
        if (!state.collections.likedIds.includes(id)) {
          state.collections.likedIds.push(id);
        }
        btn.classList.add("liked");
        toast("Liked!", "success");
      } catch (err) {
        toast(err.message || "Failed to like", "error");
      }
    };
  });

  document.querySelectorAll('[data-action="share"]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const idx = Number(btn.getAttribute("data-index") || "0");
      const s = shorts[idx];
      if (s) shareVideo(s);
    };
  });

  document.querySelectorAll(".s-sub-btn").forEach((btn) => {
    btn.onclick = async (e) => {
      e.stopPropagation();
      const chId = btn.getAttribute("data-sub-channel");
      if (!state.user) return toast("Sign in to subscribe", "error");
      try {
        await toggleSubscribeDoc(state.user.uid, chId, true);
        btn.textContent = "Subscribed ✓";
        btn.classList.remove("btn-primary");
        toast("Subscribed to creator!", "success");
      } catch (err) {
        toast(err.message || "Failed to subscribe", "error");
      }
    };
  });

  // Keyboard navigation (ArrowDown / ArrowUp / Space)
  document.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" && activeIndex < shorts.length - 1) {
      e.preventDefault();
      scrollToIndex(activeIndex + 1);
    } else if (e.key === "ArrowUp" && activeIndex > 0) {
      e.preventDefault();
      scrollToIndex(activeIndex - 1);
    } else if (e.key === " " && activePlayingIndex >= 0) {
      e.preventDefault();
      const vid = document.getElementById(`sv-${activePlayingIndex}`);
      if (vid) {
        if (vid.paused) vid.play().catch(() => {});
        else vid.pause();
      }
    }
  });

  // Scroll to active index
  scrollToIndex(activeIndex);
}

function scrollToIndex(idx) {
  const target = document.querySelector(`.short-slide[data-index="${idx}"]`);
  if (target) {
    target.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

// Initial Load: try catalog first; if converter API is down, fall back to Firestore!
(async () => {
  try {
    const data = await apiGet("/api/catalog?is_short=true&limit=30&offset=0");
    shorts = data.items || [];
  } catch {
    // Graceful direct Firestore fallback so shorts NEVER fail to load
    shorts = await fetchFirestoreShorts(30).catch(() => []);
  }

  if (!shorts.length) {
    shorts = await fetchFirestoreShorts(30).catch(() => []);
  }

  if (initialCode) {
    const found = shorts.findIndex((x) => x.id === initialCode || x.shareCode === initialCode);
    if (found >= 0) activeIndex = found;
  }

  renderShortsFeed();
})();
