// Shared Navigation Shell (Topbar, Collapsible Sidebar, Mobile Bottom Nav, Auth Sync)
import {
  applyTheme,
  apiGet,
  esc,
  getPrefs,
  loadPublicConfig,
  notifyAuthListeners,
  readNotifStore,
  recentSearchStore,
  safeUrl,
  state,
  toast,
  WEB_VERSION,
} from "./core.js";
import {
  checkPremiumEntitlement,
  fetchUserCollections,
  googleSignIn,
  googleSignOut,
  initFirebaseClient,
} from "./firebase-client.js";
import { svgIcon } from "./icons.js";

const NAV_MAIN = [
  { key: "home", href: "/home.html", icon: "home", label: "Home" },
  { key: "shorts", href: "/shorts.html", icon: "shorts", label: "Shorts" },
  { key: "trending", href: "/trending.html", icon: "trending", label: "Trending" },
  { key: "status", href: "/status.html", icon: "status", label: "Status & Polls" },
];

const NAV_EXPERIENCE = [
  { key: "ai", href: "/ai.html", icon: "ai", label: "AI Assistant" },
  { key: "watch-party", href: "/watch-party.html", icon: "party", label: "Watch Party" },
  { key: "search", href: "/search.html", icon: "search", label: "Explore Search" },
];

const NAV_LIBRARY = [
  { key: "playlists", href: "/playlists.html", icon: "playlists", label: "Library & Playlists" },
  { key: "history", href: "/history.html", icon: "history", label: "History" },
  { key: "notifications", href: "/notifications.html", icon: "bell", label: "Notifications" },
];

const NAV_CREATOR = [
  { key: "upload", href: "/upload.html", icon: "upload", label: "Upload Studio" },
  { key: "analytics", href: "/analytics.html", icon: "analytics", label: "Creator Analytics" },
  { key: "profile", href: "/profile.html", icon: "profile", label: "Profile & Channel" },
  { key: "settings", href: "/settings.html", icon: "settings", label: "Settings" },
];

function renderLinks(items, activeKey) {
  return items
    .map(
      (item) => `
      <a href="${item.href}" class="nav-link ${item.key === activeKey ? "active" : ""}">
        <span class="nav-ico">${svgIcon(item.icon, 20)}</span>
        <span class="nav-label">${esc(item.label)}</span>
      </a>`
    )
    .join("");
}

export function mountShell(activeKey = "home") {
  const prefs = getPrefs();
  applyTheme(prefs.theme || "light");

  const root = document.getElementById("app");
  if (!root) return null;

  const bannerParts = [];
  if (prefs.kidsMode) bannerParts.push("🧒 Kids Mode active");
  if (prefs.incognito) bannerParts.push("🕵️ Incognito Mode active (history paused)");
  if (prefs.dataSaver) bannerParts.push("📶 Data Saver active");

  root.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <div class="topbar-left">
          <button class="icon-btn" id="zfMenuBtn" type="button" aria-label="Toggle Menu">${svgIcon("menu", 22)}</button>
          <a href="/home.html" class="brand">
            <span class="brand-mark">Z▶</span>
            <span class="brand-text">ZeeFlix</span>
            <span class="brand-ver">v${WEB_VERSION}</span>
          </a>
        </div>

        <form class="topbar-search" id="zfSearchForm" autocomplete="off">
          <input type="search" id="zfSearchInput" placeholder="Search videos, shorts, anime, channels..." aria-label="Search">
          <div class="search-actions">
            <button class="icon-btn" id="zfVoiceBtn" type="button" title="Voice Search" aria-label="Voice Search">${svgIcon("mic", 18)}</button>
            <button class="icon-btn" type="submit" title="Search" aria-label="Search">${svgIcon("search", 18)}</button>
          </div>
          <div class="search-suggest-box hidden" id="zfSuggestBox"></div>
        </form>

        <div class="topbar-right">
          <a href="/upload.html" class="btn btn-sm hide-mobile" title="Upload">${svgIcon("upload", 16)} <span>Create</span></a>
          <a href="/notifications.html" class="icon-btn bordered" title="Notifications" aria-label="Notifications">
            ${svgIcon("bell", 19)}<span class="notif-badge hidden" id="zfNotifBadge">0</span>
          </a>
          <button class="user-pill" id="zfAuthBtn" type="button">
            ${svgIcon("profile", 18)} <span>Sign in</span>
          </button>
        </div>
      </header>

      ${bannerParts.length ? `<div class="status-banner">${esc(bannerParts.join("  •  "))} <a href="/settings.html" style="text-decoration:underline;">Manage</a></div>` : ""}

      <div class="app-body">
        <aside class="sidebar" id="zfSidebar">
          ${renderLinks(NAV_MAIN, activeKey)}
          <div class="nav-divider"></div>
          <div class="nav-section-title">Experience</div>
          ${renderLinks(NAV_EXPERIENCE, activeKey)}
          <div class="nav-divider"></div>
          <div class="nav-section-title">You</div>
          ${renderLinks(NAV_LIBRARY, activeKey)}
          <div class="nav-divider"></div>
          <div class="nav-section-title">Creator & App</div>
          ${renderLinks(NAV_CREATOR, activeKey)}
          <div class="sidebar-footer">
            <strong>ZeeFlix Web Hybrid v${WEB_VERSION}</strong><br>
            Fast multi-page web app linked to your ZeeFlix Cloud Server & Firebase.
          </div>
        </aside>
        <div class="sidebar-backdrop" id="zfBackdrop"></div>

        <main class="main-content" id="pageContent"></main>
      </div>

      <nav class="bottom-nav" aria-label="Mobile Navigation">
        <a href="/home.html" class="bnav-item ${activeKey === "home" ? "active" : ""}"><span class="bnav-ico">${svgIcon("home", 22)}</span>Home</a>
        <a href="/shorts.html" class="bnav-item ${activeKey === "shorts" ? "active" : ""}"><span class="bnav-ico">${svgIcon("shorts", 22)}</span>Shorts</a>
        <a href="/upload.html" class="bnav-create" title="Upload">${svgIcon("upload", 22)}</a>
        <a href="/status.html" class="bnav-item ${activeKey === "status" ? "active" : ""}"><span class="bnav-ico">${svgIcon("status", 22)}</span>Status</a>
        <a href="/playlists.html" class="bnav-item ${activeKey === "playlists" ? "active" : ""}"><span class="bnav-ico">${svgIcon("playlists", 22)}</span>Library</a>
      </nav>
    </div>
  `;

  const sidebar = document.getElementById("zfSidebar");
  const backdrop = document.getElementById("zfBackdrop");
  document.getElementById("zfMenuBtn").onclick = () => {
    if (window.innerWidth <= 1024) {
      sidebar.classList.toggle("mobile-open");
      backdrop.classList.toggle("show");
    } else {
      sidebar.classList.toggle("collapsed");
    }
  };
  backdrop.onclick = () => {
    sidebar.classList.remove("mobile-open");
    backdrop.classList.remove("show");
  };

  const form = document.getElementById("zfSearchForm");
  const input = document.getElementById("zfSearchInput");
  const suggestBox = document.getElementById("zfSuggestBox");
  const urlQ = new URLSearchParams(window.location.search).get("q");
  if (urlQ) input.value = urlQ;

  form.onsubmit = (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (q) recentSearchStore.add(q);
    window.location.href = `/search.html?q=${encodeURIComponent(q)}`;
  };

  let sugTimer = null;
  input.oninput = () => {
    clearTimeout(sugTimer);
    const q = input.value.trim();
    if (q.length < 2) {
      const recent = recentSearchStore.list().slice(0, 5);
      if (!recent.length) { suggestBox.classList.add("hidden"); return; }
      suggestBox.innerHTML = recent.map((r) => `<button type="button" class="search-suggest-item" data-q="${esc(r)}">🕒 ${esc(r)}</button>`).join("");
      suggestBox.classList.remove("hidden");
      return;
    }
    sugTimer = setTimeout(async () => {
      try {
        const data = await apiGet(`/api/catalog?action=search&q=${encodeURIComponent(q)}`);
        const items = [...new Set([...(data.suggestions || []), ...(data.videos || []).map((v) => v.title)])].slice(0, 7);
        if (!items.length) { suggestBox.classList.add("hidden"); return; }
        suggestBox.innerHTML = items.map((s) => `<button type="button" class="search-suggest-item" data-q="${esc(s)}">🔍 ${esc(s)}</button>`).join("");
        suggestBox.classList.remove("hidden");
      } catch {
        suggestBox.classList.add("hidden");
      }
    }, 240);
  };
  suggestBox.onclick = (e) => {
    const btn = e.target.closest("[data-q]");
    if (!btn) return;
    const q = btn.getAttribute("data-q");
    recentSearchStore.add(q);
    window.location.href = `/search.html?q=${encodeURIComponent(q)}`;
  };
  document.addEventListener("click", (e) => {
    if (!form.contains(e.target)) suggestBox.classList.add("hidden");
  });

  document.getElementById("zfVoiceBtn").onclick = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast("Voice search not supported in this browser", "error"); return; }
    const rec = new SR();
    rec.lang = "bn-BD";
    toast("Listening... speak now", "info");
    rec.onresult = (ev) => {
      const txt = ev.results?.[0]?.[0]?.transcript || "";
      if (txt) {
        input.value = txt;
        recentSearchStore.add(txt);
        window.location.href = `/search.html?q=${encodeURIComponent(txt)}`;
      }
    };
    rec.onerror = () => toast("Voice search stopped", "error");
    rec.start();
  };

  const authBtn = document.getElementById("zfAuthBtn");
  const updateAuthUI = () => {
    if (state.user) {
      const av = safeUrl(state.user.photoURL);
      authBtn.innerHTML = `${av ? `<img src="${esc(av)}" alt="">` : "<span>👤</span>"}<span>${esc((state.user.displayName || "Account").split(" ")[0])}</span>`;
      authBtn.title = "View Profile & Channel";
    } else {
      authBtn.innerHTML = `<span>🔑</span><span>Sign in</span>`;
      authBtn.title = "Sign in with Google";
    }
    const readSet = readNotifStore.set();
    const unread = (state.collections.notifications || []).filter((n) => !readSet.has(n.id)).length;
    const badge = document.getElementById("zfNotifBadge");
    if (unread > 0) {
      badge.textContent = unread > 99 ? "99+" : String(unread);
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }
  };

  window.addEventListener("zf-auth-error", (ev) => {
    if (ev?.detail) toast(ev.detail, "error");
  });

  authBtn.onclick = async () => {
    if (state.user) {
      window.location.href = "/profile.html";
      return;
    }
    const prevHtml = authBtn.innerHTML;
    authBtn.disabled = true;
    authBtn.innerHTML = `<span>⏳</span><span>Signing in…</span>`;
    try {
      const cfg = await loadPublicConfig();
      const res = await googleSignIn(cfg?.firebase || null, cfg?.firebaseMissingVars || []);
      if (res?.redirecting) {
        toast("Redirecting to Google Sign-In…", "info");
        return;
      }
      toast("Signed in with Google!", "success");
    } catch (err) {
      toast(err.message || "Sign-in failed", "error");
    } finally {
      authBtn.disabled = false;
      if (!state.user) authBtn.innerHTML = prevHtml;
      updateAuthUI();
    }
  };

  loadPublicConfig().then(async (cfg) => {
    if (cfg?.firebase) {
      await initFirebaseClient(cfg.firebase, async (user, token) => {
        state.user = user;
        state.idToken = token;
        if (user) {
          const [prem, cols] = await Promise.all([
            checkPremiumEntitlement(user.uid),
            fetchUserCollections(user.uid),
          ]);
          state.isPremium = prem;
          state.collections = cols;
        } else {
          state.isPremium = false;
          state.collections = { likedIds: [], watchLaterIds: [], channel: null, notifications: [], myVideos: [], myPlaylists: [] };
        }
        updateAuthUI();
        notifyAuthListeners();
      });
    } else {
      updateAuthUI();
      notifyAuthListeners();
    }
  });

  updateAuthUI();
  return document.getElementById("pageContent");
}

export async function signOutAndNotify() {
  await googleSignOut();
  toast("Signed out", "info");
}
