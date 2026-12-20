// Comprehensive Settings Hub (Appearance, Playback, AI Dubbing, Privacy, Data & About)
// NOTE: Strictly NO 4-digit App Lock PIN system on Web (per user instruction).
import { downloadLogStore, esc, getPrefs, historyStore, queueStore, recentSearchStore, setPrefs, toast, WEB_VERSION } from "../core.js";
import { mountShell } from "../nav.js";

const main = mountShell("settings");
let section = "appearance";

function toggleRow(id, title, desc, checked) {
  return `
    <div class="toggle-row">
      <div>
        <strong>${esc(title)}</strong>
        <div class="text-muted" style="font-size:12.5px;">${esc(desc)}</div>
      </div>
      <label class="switch">
        <input type="checkbox" id="${id}" ${checked ? "checked" : ""}>
        <span class="slider"></span>
      </label>
    </div>`;
}

function render() {
  const prefs = getPrefs();
  let panel = "";

  if (section === "appearance") {
    panel = `
      <h2 class="panel-title" style="margin-bottom:14px;">🎨 Appearance &amp; Theme</h2>
      <div class="kpi-grid">
        ${[
          ["dark", "Cinema Dark", "Balanced deep navy studio theme"],
          ["amoled", "AMOLED Black", "Pure black for OLED displays"],
          ["midnight", "Midnight Blue", "Rich sapphire accent look"],
          ["light", "Clean Light", "Bright daytime interface"],
        ].map(([k, label, desc]) => `
          <button type="button" class="kpi-card" data-theme-pick="${k}" style="text-align:left;${prefs.theme === k ? "border-color:var(--primary-2);box-shadow:0 0 0 2px rgba(0,194,255,.2);" : ""}">
            <div class="kpi-label">${prefs.theme === k ? "✓ Active" : "Theme"}</div>
            <div style="font-size:16px;font-weight:800;margin:6px 0 4px;">${label}</div>
            <div class="kpi-sub">${desc}</div>
          </button>`).join("")}
      </div>`;
  } else if (section === "playback") {
    panel = `
      <h2 class="panel-title" style="margin-bottom:14px;">🎬 Playback &amp; Streaming</h2>
      <div class="field" style="max-width:300px;margin-bottom:14px;">
        <label>Default Video Quality</label>
        <select class="select" id="sDefaultQ">
          <option value="360p" ${prefs.defaultQuality === "360p" ? "selected" : ""}>360p (Data Saver)</option>
          <option value="720p" ${prefs.defaultQuality === "720p" ? "selected" : ""}>720p HD</option>
          <option value="1080p" ${prefs.defaultQuality === "1080p" ? "selected" : ""}>1080p Full HD</option>
          <option value="1440p" ${prefs.defaultQuality === "1440p" ? "selected" : ""}>2K (1440p)</option>
        </select>
      </div>
      ${toggleRow("sAutoplay", "Autoplay Videos", "Automatically begin playback after unlocking a stream ticket.", prefs.autoplay)}
      ${toggleRow("sDataSaver", "Data Saver Banner", "Highlight lower-bandwidth mode across the app.", prefs.dataSaver)}
      ${toggleRow("sCaptions", "Captions Enabled by Default", "Prefer subtitles/captions when available.", prefs.captionsDefault)}`;
  } else if (section === "ai") {
    panel = `
      <h2 class="panel-title" style="margin-bottom:14px;">✨ AI Assistant &amp; Narrator Defaults</h2>
      <div class="field" style="max-width:300px;margin-bottom:10px;">
        <label>Preferred AI Narration &amp; Dubbing Language</label>
        <select class="select" id="sDubLang">
          <option value="bn" ${prefs.dubLang === "bn" ? "selected" : ""}>Bangla (বাংলা)</option>
          <option value="hi" ${prefs.dubLang === "hi" ? "selected" : ""}>Hindi (हिन्दी)</option>
          <option value="en" ${prefs.dubLang === "en" ? "selected" : ""}>English</option>
        </select>
      </div>
      <p class="muted" style="font-size:13px;">AI chat, summaries, and TTS voices run securely through your Vercel proxy and Converter Server.</p>
      <a href="/ai.html" class="btn btn-primary btn-sm" style="margin-top:8px;">Open AI Assistant →</a>`;
  } else if (section === "privacy") {
    panel = `
      <h2 class="panel-title" style="margin-bottom:14px;">🛡️ Privacy &amp; Browsing Modes</h2>
      ${toggleRow("sIncognito", "Incognito Mode", "Temporarily pause saving local watch history while browsing.", prefs.incognito)}
      ${toggleRow("sPauseHist", "Pause Watch History", "Stop recording new videos into Watch History.", prefs.pauseHistory)}
      ${toggleRow("sKids", "Kids Mode Indicator", "Enable family-friendly browsing banner in the topbar.", prefs.kidsMode)}
      <p class="text-muted" style="font-size:12.5px;margin-top:14px;">Security note: Protected playback, direct downloads, and uploads are verified by Google reCAPTCHA v3 and signed session tickets. No client-side PIN lock is used on the web app.</p>`;
  } else if (section === "data") {
    panel = `
      <h2 class="panel-title" style="margin-bottom:14px;">💾 Local Browser Data</h2>
      <div class="col">
        <div class="row-between toggle-row"><div><strong>Watch History</strong><div class="text-muted">${historyStore.list().length} saved entries</div></div><button class="btn btn-sm btn-danger" id="clrHist">Clear</button></div>
        <div class="row-between toggle-row"><div><strong>Watch Queue</strong><div class="text-muted">${queueStore.list().length} queued videos</div></div><button class="btn btn-sm btn-danger" id="clrQueue">Clear</button></div>
        <div class="row-between toggle-row"><div><strong>Recent Searches</strong><div class="text-muted">${recentSearchStore.list().length} queries</div></div><button class="btn btn-sm btn-danger" id="clrSearch">Clear</button></div>
        <div class="row-between toggle-row"><div><strong>Downloads Log</strong><div class="text-muted">${downloadLogStore.list().length} records</div></div><button class="btn btn-sm btn-danger" id="clrDl">Clear</button></div>
      </div>`;
  } else {
    panel = `
      <h2 class="panel-title" style="margin-bottom:14px;">ℹ️ About ZeeFlix Web Hybrid v${WEB_VERSION}</h2>
      <p class="muted">Multi-page hybrid streaming web app engineered with clean dedicated HTML pages, modular CSS/JS, Firebase Auth &amp; Firestore integration, and secure Vercel API proxies for your ZeeFlix Cloud Converter Server.</p>
      <div class="row" style="margin-top:12px;">
        <span class="badge badge-ok">Web Hybrid v${WEB_VERSION}</span>
        <span class="badge badge-2k">360p – 2K (1440p)</span>
        <span class="badge">reCAPTCHA v3 Protected</span>
      </div>`;
  }

  main.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">⚙️ Settings</h1>
        <p class="page-subtitle">Customize your ZeeFlix Web experience across theme, playback, AI, privacy, and local storage.</p>
      </div>
    </div>

    <div class="settings-layout">
      <nav class="panel settings-nav" id="sNav" style="padding:10px;">
        <button type="button" class="${section === "appearance" ? "active" : ""}" data-s="appearance">🎨 Appearance</button>
        <button type="button" class="${section === "playback" ? "active" : ""}" data-s="playback">🎬 Playback</button>
        <button type="button" class="${section === "ai" ? "active" : ""}" data-s="ai">✨ AI &amp; Dubbing</button>
        <button type="button" class="${section === "privacy" ? "active" : ""}" data-s="privacy">🛡️ Privacy &amp; Modes</button>
        <button type="button" class="${section === "data" ? "active" : ""}" data-s="data">💾 Data &amp; Storage</button>
        <button type="button" class="${section === "about" ? "active" : ""}" data-s="about">ℹ️ About</button>
      </nav>
      <div class="panel">${panel}</div>
    </div>`;

  document.getElementById("sNav").onclick = (e) => {
    const b = e.target.closest("[data-s]");
    if (!b) return;
    section = b.getAttribute("data-s");
    render();
  };

  main.querySelectorAll("[data-theme-pick]").forEach((b) => {
    b.onclick = () => {
      setPrefs({ theme: b.getAttribute("data-theme-pick") });
      toast("Theme updated!", "success");
      render();
    };
  });

  document.getElementById("sDefaultQ")?.addEventListener("change", (e) => { setPrefs({ defaultQuality: e.target.value }); toast("Default quality saved", "success"); });
  document.getElementById("sAutoplay")?.addEventListener("change", (e) => setPrefs({ autoplay: e.target.checked }));
  document.getElementById("sDataSaver")?.addEventListener("change", (e) => { setPrefs({ dataSaver: e.target.checked }); render(); });
  document.getElementById("sCaptions")?.addEventListener("change", (e) => setPrefs({ captionsDefault: e.target.checked }));
  document.getElementById("sDubLang")?.addEventListener("change", (e) => { setPrefs({ dubLang: e.target.value }); toast("AI language saved", "success"); });
  document.getElementById("sIncognito")?.addEventListener("change", (e) => { setPrefs({ incognito: e.target.checked }); toast("Incognito preference updated", "info"); });
  document.getElementById("sPauseHist")?.addEventListener("change", (e) => setPrefs({ pauseHistory: e.target.checked }));
  document.getElementById("sKids")?.addEventListener("change", (e) => { setPrefs({ kidsMode: e.target.checked }); toast("Kids Mode updated", "info"); });

  document.getElementById("clrHist")?.addEventListener("click", () => { historyStore.clear(); toast("Watch history cleared", "success"); render(); });
  document.getElementById("clrQueue")?.addEventListener("click", () => { queueStore.clear(); toast("Queue cleared", "success"); render(); });
  document.getElementById("clrSearch")?.addEventListener("click", () => { recentSearchStore.clear(); toast("Recent searches cleared", "success"); render(); });
  document.getElementById("clrDl")?.addEventListener("click", () => { downloadLogStore.clear(); toast("Downloads log cleared", "success"); render(); });
}

render();
