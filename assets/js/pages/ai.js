// Dedicated AI Assistant & Dubbing Companion Page (connected to Converter Server Groq AI + TTS Voice Engine)
import { apiGet, apiPost, esc, getParam, getPrefs, playTts, stopTts, toast } from "../core.js";
import { mountShell } from "../nav.js";

const main = mountShell("ai");
const preVideoCode = getParam("v");

let videoCtx = null;
let languages = [
  { code: "bn", name: "Bangla", native: "বাংলা" },
  { code: "hi", name: "Hindi", native: "हिन्दी" },
  { code: "en", name: "English", native: "English" },
];
let voices = [];
let selectedLang = getPrefs().dubLang || "bn";
let selectedVoice = "";
let messages = [
  { role: "ai", text: "স্বাগতম! আমি ZeeFlix AI Companion। যেকোনো ভিডিওর সারসংক্ষেপ, প্রশ্নোত্তর, সাদৃশ্যপূর্ণ রিকমেন্ডেশন বা বাংলা/হিন্দি/ইংরেজি অডিও ন্যারেশন চাইলে নিচে লিখুন।" },
];

function renderMessages() {
  const box = document.getElementById("aiMsgs");
  if (!box) return;
  box.innerHTML = messages.map((m, i) => `
    <div class="chat-bubble ${m.role}">
      <div>${esc(m.text)}</div>
      ${m.role === "ai" ? `
        <div class="row" style="margin-top:8px;gap:6px;">
          <button type="button" class="btn btn-sm btn-ghost" data-tts="${i}">🔊 Listen</button>
          <button type="button" class="btn btn-sm btn-ghost" data-tts-stop="1">⏹ Stop</button>
        </div>` : ""}
    </div>`).join("");
  box.scrollTop = box.scrollHeight;
  box.querySelectorAll("[data-tts]").forEach((b) => {
    b.onclick = () => {
      const m = messages[Number(b.getAttribute("data-tts"))];
      if (m) playTts(m.text, selectedLang, selectedVoice);
    };
  });
  box.querySelectorAll("[data-tts-stop]").forEach((b) => { b.onclick = stopTts; });
}

function render() {
  main.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">✨ ZeeFlix AI Assistant &amp; Voice Narrator</h1>
        <p class="page-subtitle">Powered by your Converter Server's Groq AI Key Vault &amp; TTS Voice Bank.</p>
      </div>
      ${videoCtx ? `<a href="/watch.html?v=${encodeURIComponent(videoCtx.shareCode || videoCtx.id)}" class="btn btn-sm">← Back to Video</a>` : ""}
    </div>

    <div class="ai-shell">
      <aside class="panel col" style="gap:14px;">
        <div class="field">
          <label>Video Context (optional ID / Share Code)</label>
          <form id="ctxForm" class="row" style="flex-wrap:nowrap;">
            <input class="input" name="vid" value="${esc(videoCtx?.shareCode || preVideoCode)}" placeholder="Video code">
            <button type="submit" class="btn btn-sm">Load</button>
          </form>
          ${videoCtx ? `<span class="badge badge-ok" style="margin-top:6px;">Loaded: ${esc(videoCtx.title)}</span>` : ""}
        </div>

        <div class="field">
          <label>TTS Narration Language</label>
          <select class="select" id="aiLang">
            ${languages.map((l) => `<option value="${esc(l.code)}" ${l.code === selectedLang ? "selected" : ""}>${esc(l.name)} (${esc(l.native || l.code)})</option>`).join("")}
          </select>
        </div>

        <div class="field">
          <label>Narrator Voice</label>
          <select class="select" id="aiVoice">
            <option value="">Default Narrator</option>
            ${voices.map((v) => `<option value="${esc(v.id)}" ${v.id === selectedVoice ? "selected" : ""}>${esc(v.name || v.id)}</option>`).join("")}
          </select>
        </div>

        <div class="col" style="gap:8px;">
          <strong style="font-size:12.5px;color:var(--text-dim);">Quick Actions</strong>
          <button type="button" class="btn btn-sm" data-quick="summarize">📄 Summarize Video</button>
          <button type="button" class="btn btn-sm" data-quick="recommend">🎯 Smart Recommendations</button>
          <button type="button" class="btn btn-sm" data-quick="chapters">⏱ Suggest Chapters</button>
          <button type="button" class="btn btn-sm" data-quick="bangla">🇧🇩 Explain in Bangla</button>
          <button type="button" class="btn btn-sm btn-danger" id="stopAllTts">⏹ Stop Audio</button>
        </div>
      </aside>

      <section class="chat-box">
        <div class="chat-messages" id="aiMsgs"></div>
        <form id="aiForm" class="chat-input-bar">
          <input class="input" name="msg" placeholder="Ask about a video, plot, translation, or recommendation…" required>
          <button type="submit" class="btn btn-primary" id="aiSendBtn">Send</button>
        </form>
      </section>
    </div>`;

  renderMessages();

  document.getElementById("aiLang").onchange = (e) => { selectedLang = e.target.value; };
  document.getElementById("aiVoice").onchange = (e) => { selectedVoice = e.target.value; };
  document.getElementById("stopAllTts").onclick = stopTts;

  document.getElementById("ctxForm").onsubmit = async (e) => {
    e.preventDefault();
    const vid = String(new FormData(e.target).get("vid") || "").trim();
    if (!vid) { videoCtx = null; render(); return; }
    try {
      const det = await apiGet(`/api/catalog?action=video&id=${encodeURIComponent(vid)}`);
      videoCtx = det.video || null;
      toast(videoCtx ? `Loaded: ${videoCtx.title}` : "Video not found", videoCtx ? "success" : "error");
      render();
    } catch (err) { toast(err.message, "error"); }
  };

  async function ask(mode, promptText) {
    messages.push({ role: "user", text: promptText });
    messages.push({ role: "ai", text: "Thinking…" });
    renderMessages();
    const sendBtn = document.getElementById("aiSendBtn");
    if (sendBtn) sendBtn.disabled = true;
    try {
      const res = await apiPost("/api/ai?action=chat", {
        video_id: videoCtx?.id || "",
        mode,
        message: promptText,
        title: videoCtx?.title || "ZeeFlix",
        description: videoCtx?.description || "",
        history: messages.slice(-10, -2),
      });
      const reply = res.reply || res.answer || res.message || "No response received from AI server.";
      messages[messages.length - 1] = { role: "ai", text: reply };
    } catch (err) {
      messages[messages.length - 1] = { role: "ai", text: `AI Server Error: ${err.message}` };
    } finally {
      if (sendBtn) sendBtn.disabled = false;
      renderMessages();
    }
  }

  document.getElementById("aiForm").onsubmit = (e) => {
    e.preventDefault();
    const txt = String(new FormData(e.target).get("msg") || "").trim();
    if (!txt) return;
    e.target.reset();
    ask("chat", txt);
  };

  main.querySelectorAll("[data-quick]").forEach((btn) => {
    btn.onclick = () => {
      const q = btn.getAttribute("data-quick");
      if (q === "summarize") ask("summarize", `Summarize ${videoCtx ? `"${videoCtx.title}"` : "the selected video"} cleanly.`);
      if (q === "recommend") ask("recommend", `Recommend similar anime/videos to ${videoCtx ? `"${videoCtx.title}"` : "popular ZeeFlix genres"}.`);
      if (q === "chapters") ask("chat", `Suggest helpful timestamp chapters for ${videoCtx ? `"${videoCtx.title}"` : "a typical episode"}.`);
      if (q === "bangla") ask("chat", `বাংলায় সহজ করে বুঝিয়ে বলো: ${videoCtx ? videoCtx.title : "ZeeFlix AI Dubbing কীভাবে কাজ করে?"}`);
    };
  });
}

Promise.all([
  apiGet("/api/ai?action=languages").catch(() => ({ languages: [] })),
  apiGet("/api/catalog?action=voices").catch(() => ({ items: [] })),
  preVideoCode ? apiGet(`/api/catalog?action=video&id=${encodeURIComponent(preVideoCode)}`).catch(() => null) : Promise.resolve(null),
]).then(([lData, vData, det]) => {
  if (Array.isArray(lData.languages) && lData.languages.length) languages = lData.languages;
  voices = vData.items || [];
  if (det?.video) videoCtx = det.video;
  render();
});

render();
