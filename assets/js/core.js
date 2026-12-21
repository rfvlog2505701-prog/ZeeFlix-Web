// Core Utilities, Config, reCAPTCHA v3, Storage, Toasts, Modals, Share & TTS
export const WEB_VERSION = "45.0";
export const DEFAULT_WEB_BASE = "https://webzeeflix.vercel.app";

export const state = {
  config: null,
  user: null,
  idToken: "",
  isPremium: false,
  collections: { likedIds: [], watchLaterIds: [], channel: null, notifications: [], myVideos: [], myPlaylists: [] },
  authListeners: new Set(),
};

export function onAuthUpdate(cb) {
  state.authListeners.add(cb);
  return () => state.authListeners.delete(cb);
}

export function notifyAuthListeners() {
  state.authListeners.forEach((cb) => {
    try { cb(state); } catch { /* ignore listener error */ }
  });
}

export function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function safeUrl(url, fallback = "") {
  const s = String(url ?? "").trim();
  if (!s) return fallback;
  if (s.startsWith("/") && !s.startsWith("//")) return s;
  try {
    const u = new URL(s);
    if (u.protocol === "https:" || u.protocol === "http:") return u.href;
  } catch { /* invalid url */ }
  return fallback;
}

export function fmtCount(n) {
  const v = Number(n || 0);
  if (!Number.isFinite(v) || v <= 0) return "0";
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)}B`;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return String(Math.floor(v));
}

export function fmtDuration(secOrMs) {
  let n = Number(secOrMs || 0);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n > 20000) n = Math.floor(n / 1000); // normalize ms if large
  const h = Math.floor(n / 3600);
  const m = Math.floor((n % 3600) / 60);
  const s = Math.floor(n % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function fmtTimeAgo(ts) {
  let ms = Number(ts || 0);
  if (ts && typeof ts === "object" && ts.seconds) ms = ts.seconds * 1000;
  if (!Number.isFinite(ms) || ms <= 0) return "Recently";
  if (ms < 2_000_000_000) ms *= 1000;
  const diff = Math.max(1, Math.floor((Date.now() - ms) / 1000));
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 2592000) return `${Math.floor(diff / 86400)}d ago`;
  if (diff < 31536000) return `${Math.floor(diff / 2592000)}mo ago`;
  return `${Math.floor(diff / 31536000)}y ago`;
}

export function getParam(name, fallback = "") {
  return new URLSearchParams(window.location.search).get(name) || fallback;
}

export function qualityLabel(q) {
  const s = String(q || "");
  if (s === "1440p") return "2K (1440p)";
  return s || "Auto";
}

export function getShareUrl(video) {
  const base = (state.config?.webBaseUrl || DEFAULT_WEB_BASE).replace(/\/+$/, "");
  if (video?.shareUrl && /^https?:\/\//i.test(video.shareUrl)) return video.shareUrl;
  const code = video?.shareCode || video?.id || "";
  return `${base}/video/${encodeURIComponent(code)}`;
}

// Local Preferences & Client State (NO App Lock PIN system on web)
const PREFS_KEY = "zf_prefs_v45";
const DEFAULT_PREFS = {
  theme: "light",
  defaultQuality: "1080p",
  autoplay: true,
  dataSaver: false,
  kidsMode: false,
  incognito: false,
  pauseHistory: false,
  dubLang: "bn",
  captionsDefault: true,
};

export function getPrefs() {
  try {
    return { ...DEFAULT_PREFS, ...(JSON.parse(localStorage.getItem(PREFS_KEY) || "{}")) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function setPrefs(patch) {
  const next = { ...getPrefs(), ...patch };
  localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  applyTheme(next.theme);
  return next;
}

export function applyTheme(theme) {
  const allowed = new Set(["dark", "light", "amoled", "midnight"]);
  document.documentElement.setAttribute("data-theme", allowed.has(theme) ? theme : "light");
}

function readJsonList(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function writeJsonList(key, arr, maxLen = 80) {
  localStorage.setItem(key, JSON.stringify(arr.slice(0, maxLen)));
}

export const historyStore = {
  list: () => readJsonList("zf_history_v45"),
  push(video, progressSec = 0) {
    const prefs = getPrefs();
    if (!video || !video.id || prefs.incognito || prefs.pauseHistory) return;
    const item = {
      id: video.id,
      shareCode: video.shareCode || "",
      title: video.title || "Untitled",
      thumbnailUrl: video.thumbnailUrl || "",
      channelId: video.channelId || "",
      channelName: video.channelName || "ZeeFlix Creator",
      durationSec: Number(video.durationSec || video.durationMs || 0),
      viewCount: Number(video.viewCount || 0),
      isShort: Boolean(video.isShort),
      progressSec: Math.max(0, Math.floor(Number(progressSec) || 0)),
      watchedAt: Date.now(),
    };
    const next = [item, ...this.list().filter((x) => x.id !== item.id)];
    writeJsonList("zf_history_v45", next, 120);
  },
  remove(id) {
    writeJsonList("zf_history_v45", this.list().filter((x) => x.id !== id), 120);
  },
  clear() {
    localStorage.removeItem("zf_history_v45");
  },
};

export const queueStore = {
  list: () => readJsonList("zf_queue_v45"),
  add(video) {
    if (!video || !video.id) return;
    const next = [
      { id: video.id, shareCode: video.shareCode || "", title: video.title || "Untitled", thumbnailUrl: video.thumbnailUrl || "", channelName: video.channelName || "", durationSec: video.durationSec || 0, addedAt: Date.now() },
      ...this.list().filter((x) => x.id !== video.id),
    ];
    writeJsonList("zf_queue_v45", next, 50);
  },
  remove(id) {
    writeJsonList("zf_queue_v45", this.list().filter((x) => x.id !== id), 50);
  },
  clear() {
    localStorage.removeItem("zf_queue_v45");
  },
};

export const downloadLogStore = {
  list: () => readJsonList("zf_downloads_v45"),
  add(entry) {
    const next = [{ ...entry, downloadedAt: Date.now() }, ...this.list()];
    writeJsonList("zf_downloads_v45", next, 60);
  },
  clear() {
    localStorage.removeItem("zf_downloads_v45");
  },
};

export const recentSearchStore = {
  list: () => readJsonList("zf_recent_searches_v45"),
  add(q) {
    const clean = String(q || "").trim();
    if (!clean) return;
    writeJsonList("zf_recent_searches_v45", [clean, ...this.list().filter((x) => x.toLowerCase() !== clean.toLowerCase())], 15);
  },
  clear() {
    localStorage.removeItem("zf_recent_searches_v45");
  },
};

export const readNotifStore = {
  set: () => new Set(readJsonList("zf_read_notifs_v45")),
  mark(id) {
    const s = this.set();
    s.add(id);
    writeJsonList("zf_read_notifs_v45", [...s], 200);
  },
  markAll(ids) {
    const s = this.set();
    ids.forEach((id) => s.add(id));
    writeJsonList("zf_read_notifs_v45", [...s], 200);
  },
};

export const pollVoteStore = {
  map() {
    try { return JSON.parse(localStorage.getItem("zf_poll_votes_v45") || "{}"); } catch { return {}; }
  },
  get(postId) { return this.map()[postId] || ""; },
  set(postId, opt) {
    const m = this.map();
    m[postId] = opt;
    localStorage.setItem("zf_poll_votes_v45", JSON.stringify(m));
  },
};

// API wrappers
export async function apiGet(path) {
  const resp = await fetch(path, { credentials: "same-origin" });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || data.detail || `Request failed (${resp.status})`);
  return data;
}

export async function apiPost(path, body, extraHeaders = {}) {
  const resp = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...extraHeaders },
    body: JSON.stringify(body || {}),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || data.detail || `Request failed (${resp.status})`);
  return data;
}

export async function loadPublicConfig() {
  if (state.config) return state.config;
  try {
    state.config = await apiGet("/api/config");
  } catch {
    state.config = { ok: false, webBaseUrl: DEFAULT_WEB_BASE, recaptchaEnabled: false, firebase: null };
  }
  return state.config;
}

// reCAPTCHA v3 loader strictly for play_video, download_video, and upload_video
let recaptchaPromise = null;
function ensureRecaptchaScript(siteKey) {
  if (!siteKey) return Promise.resolve(false);
  if (window.grecaptcha && window.grecaptcha.execute) return Promise.resolve(true);
  if (recaptchaPromise) return recaptchaPromise;
  recaptchaPromise = new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(siteKey)}`;
    s.async = true;
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
  return recaptchaPromise;
}

export async function getRecaptchaToken(action) {
  const cfg = await loadPublicConfig();
  if (!cfg.recaptchaEnabled || !cfg.recaptchaSiteKey) return "";
  const ok = await ensureRecaptchaScript(cfg.recaptchaSiteKey);
  if (!ok || !window.grecaptcha) return "";
  return new Promise((resolve) => {
    window.grecaptcha.ready(() => {
      window.grecaptcha.execute(cfg.recaptchaSiteKey, { action }).then(resolve).catch(() => resolve(""));
    });
  });
}

export async function requestMediaTicket(videoId, mode = "play", quality = "") {
  const action = mode === "download" ? "download_video" : "play_video";
  const recaptchaToken = await getRecaptchaToken(action);
  return apiPost("/api/media", { videoId, mode, quality, recaptchaToken });
}

// Toasts & Modals
export function toast(msg, type = "info") {
  let stack = document.getElementById("zfToastStack");
  if (!stack) {
    stack = document.createElement("div");
    stack.id = "zfToastStack";
    stack.className = "toast-stack";
    document.body.appendChild(stack);
  }
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = String(msg || "");
  stack.appendChild(el);
  setTimeout(() => { el.remove(); }, type === "error" ? 7500 : 3400);
}

export function openModal(title, bodyHtml, onMount) {
  closeModal();
  const backdrop = document.createElement("div");
  backdrop.id = "zfModal";
  backdrop.className = "modal-backdrop";
  backdrop.innerHTML = `
    <div class="modal-box" role="dialog" aria-modal="true">
      <div class="row-between" style="margin-bottom:14px;">
        <h3 style="margin:0;font-size:17px;font-weight:800;">${esc(title)}</h3>
        <button class="icon-btn" id="zfModalClose" type="button" aria-label="Close">✕</button>
      </div>
      <div id="zfModalBody">${bodyHtml}</div>
    </div>`;
  document.body.appendChild(backdrop);
  backdrop.querySelector("#zfModalClose").onclick = closeModal;
  backdrop.onclick = (e) => { if (e.target === backdrop) closeModal(); };
  if (typeof onMount === "function") onMount(backdrop.querySelector("#zfModalBody"), closeModal);
}

export function closeModal() {
  document.getElementById("zfModal")?.remove();
}

export async function copyText(text, okMsg = "Copied to clipboard!") {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg, "success");
  } catch {
    prompt("Copy link:", text);
  }
}

export async function shareVideo(video) {
  const url = getShareUrl(video);
  if (navigator.share) {
    try {
      await navigator.share({ title: video.title || "ZeeFlix", url });
      return;
    } catch { /* fallback to copy */ }
  }
  await copyText(url, "Share link copied!");
}

// Shared TTS Audio Player (server AI narrator voice)
let activeAudio = null;
export function stopTts() {
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.src = "";
    activeAudio = null;
  }
  if (window.speechSynthesis) window.speechSynthesis.cancel();
}

export async function playTts(text, language = "bn", voiceId = "") {
  stopTts();
  const clean = String(text || "").trim().slice(0, 1500);
  if (!clean) return;
  try {
    const resp = await fetch("/api/ai?action=tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: clean, language, voice_id: voiceId }),
    });
    if (!resp.ok) throw new Error("TTS fallback");
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    activeAudio = new Audio(url);
    activeAudio.onended = () => URL.revokeObjectURL(url);
    await activeAudio.play();
    return true;
  } catch {
    // Graceful browser speech fallback only if server TTS is offline
    if (window.speechSynthesis) {
      const utt = new SpeechSynthesisUtterance(clean);
      utt.lang = language === "bn" ? "bn-BD" : language === "hi" ? "hi-IN" : "en-US";
      window.speechSynthesis.speak(utt);
      return true;
    }
    toast("TTS audio is currently unavailable", "error");
    return false;
  }
}
