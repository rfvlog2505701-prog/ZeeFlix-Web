// 3-Tab Upload Studio (Video, Short, Status/Community Post) with Narrator Voice Bank Picker, demo playback, PRO lock, chapters, & reCAPTCHA v3
import { apiGet, esc, getParam, getRecaptchaToken, onAuthUpdate, state, toast } from "../core.js";
import { createCommunityPostDoc, getFreshIdToken } from "../firebase-client.js";
import { mountShell } from "../nav.js";

const main = mountShell("upload");
let activeTab = getParam("tab") || "video";
if (!["video", "short", "status"].includes(activeTab)) activeTab = "video";

let voices = [];
let selectedVoiceId = "";
let categories = [];
let demoAudio = null;

function stopDemo() {
  if (demoAudio) { demoAudio.pause(); demoAudio.src = ""; demoAudio = null; }
}

function renderVoiceCards() {
  if (!voices.length) return `<p class="muted">Default Narrator Voice will be used.</p>`;
  return `
    <div class="voice-grid">
      ${voices.map((v) => {
        const locked = Boolean(v.is_premium || v.requires_premium) && !state.isPremium;
        const selected = selectedVoiceId === v.id;
        return `
          <div class="voice-card ${selected ? "selected" : ""}" data-voice-pick="${esc(v.id)}" data-locked="${locked ? "1" : "0"}">
            <div class="row-between">
              <strong style="font-size:13.5px;">${esc(v.name || "Narrator")}</strong>
              ${locked ? `<span class="badge badge-pro">🔒 PRO</span>` : v.is_default ? `<span class="badge badge-ok">Default</span>` : `<span class="badge">Free</span>`}
            </div>
            <small class="muted">${esc(v.notes || v.gender || "AI Narrator voice")}</small>
            <div class="row">
              <button type="button" class="btn btn-sm" data-demo-url="${esc(v.demo_url || "")}">▶ Demo</button>
              <button type="button" class="btn btn-sm btn-ghost" data-demo-stop="1">⏹</button>
            </div>
          </div>`;
      }).join("")}
    </div>`;
}

function render() {
  const signedInNote = state.user
    ? `<span class="badge badge-ok">Signed in as ${esc(state.user.displayName || state.user.email)} ${state.isPremium ? "• PRO" : ""}</span>`
    : `<span class="badge badge-live">Sign in with Google required to upload</span>`;

  main.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">⬆️ Upload Studio</h1>
        <p class="page-subtitle">Upload Videos (360p–2K idle ladder), Shorts, or Status/Community Polls — protected by reCAPTCHA v3.</p>
      </div>
      ${signedInNote}
    </div>

    <div class="tabs">
      <button type="button" class="tab-btn ${activeTab === "video" ? "active" : ""}" data-tab="video">🎬 Full Video</button>
      <button type="button" class="tab-btn ${activeTab === "short" ? "active" : ""}" data-tab="short">⚡ Short (Vertical)</button>
      <button type="button" class="tab-btn ${activeTab === "status" ? "active" : ""}" data-tab="status">📝 Status / Poll</button>
    </div>

    ${activeTab === "status" ? `
      <div class="panel" style="max-width:720px;">
        <h2 class="panel-title" style="margin-bottom:14px;">Create Status or Community Poll</h2>
        <form id="statusForm" class="form-grid">
          <div class="field">
            <label>Post Message</label>
            <textarea class="textarea" name="text" placeholder="Share an update, announcement, or poll question…" required></textarea>
          </div>
          <div class="field">
            <label>Image URL (optional)</label>
            <input class="input" type="url" name="imageUrl" placeholder="https://...">
          </div>
          <div class="field">
            <label>Poll Options (one per line, optional — up to 6)</label>
            <textarea class="textarea" name="poll" placeholder="Option A&#10;Option B&#10;Option C"></textarea>
          </div>
          <button type="submit" class="btn btn-primary btn-lg">Publish Status</button>
        </form>
      </div>
    ` : `
      <form id="uploadForm" class="panel form-grid" style="max-width:880px;">
        <div class="field">
          <label>${activeTab === "short" ? "Short Video File (MP4/MOV/WebM)" : "Video File (MP4/MKV/MOV/WebM)"}</label>
          <input class="input" type="file" name="file" accept="video/*" required>
        </div>
        <div class="field">
          <label>Title</label>
          <input class="input" name="title" maxlength="160" placeholder="Catchy title…" required>
        </div>
        <div class="field">
          <label>Description</label>
          <textarea class="textarea" name="description" placeholder="Tell viewers about this video…"></textarea>
        </div>
        <div class="row" style="gap:14px;">
          <div class="field" style="flex:1;min-width:180px;">
            <label>Category</label>
            <select class="select" name="category">
              <option value="general">General</option>
              ${categories.map((c) => `<option value="${esc(c.id)}">${esc(c.name || c.id)}</option>`).join("")}
            </select>
          </div>
          <div class="field" style="flex:1;min-width:180px;">
            <label>Visibility</label>
            <select class="select" name="visibility">
              <option value="public">Public</option>
              <option value="unlisted">Unlisted</option>
              <option value="private">Private</option>
            </select>
          </div>
          <div class="field" style="flex:1;min-width:180px;">
            <label>AI Auto-Dubbing</label>
            <select class="select" name="dub_enabled">
              <option value="true" selected>Enable (Bengali / Hindi / English)</option>
              <option value="false">Original Audio Only</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label>Tags (comma separated)</label>
          <input class="input" name="tags" placeholder="anime, bangla, action, 2k">
        </div>
        <div class="field">
          <label>Narrator Voice Bank (Play Demo &amp; Select)</label>
          <div id="voicePickerArea">${renderVoiceCards()}</div>
        </div>
        <div id="uploadStatus" class="desc-box hidden"></div>
        <div class="row-between">
          <small class="muted">Server creates 360p, 720p, 1080p &amp; 2K (1440p) during idle time up to source resolution.</small>
          <button type="submit" class="btn btn-primary btn-lg" id="uploadSubmitBtn">🚀 Upload &amp; Process</button>
        </div>
      </form>
    `}
  `;

  main.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.onclick = () => { activeTab = btn.getAttribute("data-tab"); stopDemo(); render(); };
  });

  const bindVoiceHandlers = () => {
    const area = document.getElementById("voicePickerArea");
    if (!area) return;
    area.querySelectorAll("[data-demo-url]").forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const url = btn.getAttribute("data-demo-url");
        if (!url) return toast("Demo audio unavailable", "info");
        stopDemo();
        demoAudio = new Audio(url);
        demoAudio.play().catch(() => toast("Could not play demo audio", "error"));
      };
    });
    area.querySelectorAll("[data-demo-stop]").forEach((btn) => {
      btn.onclick = (e) => { e.stopPropagation(); stopDemo(); };
    });
    area.querySelectorAll("[data-voice-pick]").forEach((card) => {
      card.onclick = () => {
        if (card.getAttribute("data-locked") === "1") {
          toast("PRO Narrator voice requires an active Premium membership", "error");
          return;
        }
        selectedVoiceId = card.getAttribute("data-voice-pick") || "";
        area.innerHTML = renderVoiceCards();
        bindVoiceHandlers();
      };
    });
  };
  bindVoiceHandlers();

  const statusForm = document.getElementById("statusForm");
  if (statusForm) {
    statusForm.onsubmit = async (e) => {
      e.preventDefault();
      if (!state.user) return toast("Please sign in with Google first", "error");
      const fd = new FormData(e.target);
      const pollOptions = String(fd.get("poll") || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      try {
        await createCommunityPostDoc({ user: state.user, text: fd.get("text"), imageUrl: fd.get("imageUrl"), pollOptions });
        toast("Status published!", "success");
        window.location.href = "/status.html";
      } catch (err) { toast(err.message, "error"); }
    };
  }

  const uploadForm = document.getElementById("uploadForm");
  if (uploadForm) {
    uploadForm.onsubmit = async (e) => {
      e.preventDefault();
      if (!state.user) return toast("Sign in with Google to upload", "error");
      const btn = document.getElementById("uploadSubmitBtn");
      const statusBox = document.getElementById("uploadStatus");
      btn.disabled = true;
      btn.textContent = "Verifying & Uploading…";
      statusBox.classList.remove("hidden");
      statusBox.textContent = "Checking Google reCAPTCHA v3 and uploading to ZeeFlix Cloud Server…";
      try {
        const recaptchaToken = await getRecaptchaToken("upload_video");
        const idToken = await getFreshIdToken();
        const fd = new FormData(e.target);
        fd.set("is_short", activeTab === "short" ? "true" : "false");
        fd.set("selected_voice_id", selectedVoiceId);
        fd.set("source", "web_hybrid_v45");

        const resp = await fetch("/api/upload", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${idToken}`,
            "X-Recaptcha-Token": recaptchaToken,
          },
          body: fd,
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(data.error || data.detail || `Upload failed (${resp.status})`);
        statusBox.innerHTML = `<strong class="text-success">✓ Uploaded!</strong> Job ID: <span class="mono">${esc(data.job_id || data.id || "queued")}</span><br>Processing started on the server. Check your video soon in <a href="/analytics.html" class="text-primary" style="text-decoration:underline;">Creator Analytics</a>.`;
        toast("Upload queued successfully!", "success");
        e.target.reset();
      } catch (err) {
        statusBox.textContent = `Error: ${err.message}`;
        toast(err.message, "error");
      } finally {
        btn.disabled = false;
        btn.textContent = "🚀 Upload & Process";
      }
    };
  }
}

onAuthUpdate(() => render());

Promise.all([
  apiGet("/api/catalog?action=voices").catch(() => ({ items: [] })),
  apiGet("/api/catalog?action=meta").catch(() => ({ categories: [] })),
]).then(([vData, mData]) => {
  voices = vData.items || [];
  categories = mData.categories || [];
  if (!selectedVoiceId && voices.length) {
    const def = voices.find((v) => v.is_default) || voices.find((v) => !(v.is_premium || v.requires_premium)) || voices[0];
    selectedVoiceId = def?.id || "";
  }
  render();
});

render();
