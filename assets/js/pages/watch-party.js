// Dedicated Live Watch Party Lobby & Synced Room Module
import { apiGet, copyText, esc, fmtTimeAgo, getParam, onAuthUpdate, requestMediaTicket, state, toast } from "../core.js";
import { createOrJoinWatchParty, sendWatchPartyChat, subscribeWatchParty, subscribeWatchPartyChat, syncWatchPartyState } from "../firebase-client.js";
import { mountShell } from "../nav.js";

const main = mountShell("watch-party");

let activeRoom = getParam("room").toUpperCase();
const preVideoCode = getParam("v");
let unsubRoom = null;
let unsubChat = null;
let currentVideo = null;
let isHost = false;
let lobbyRooms = [];

function cleanupSubs() {
  if (unsubRoom) { unsubRoom(); unsubRoom = null; }
  if (unsubChat) { unsubChat(); unsubChat = null; }
}

async function enterRoom(roomCode, videoOverride = null) {
  cleanupSubs();
  activeRoom = roomCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 16);
  if (!activeRoom) return;
  if (!state.user) return toast("Sign in with Google to host or join a Watch Party", "error");

  let vId = videoOverride?.id || "";
  let vTitle = videoOverride?.title || "";
  if (!vId && preVideoCode) {
    try {
      const det = await apiGet(`/api/catalog?action=video&id=${encodeURIComponent(preVideoCode)}`);
      vId = det.video?.id || "";
      vTitle = det.video?.title || "";
      currentVideo = det.video || null;
    } catch { /* optional */ }
  }

  try {
    const room = await createOrJoinWatchParty({ user: state.user, roomCode: activeRoom, videoId: vId, videoTitle: vTitle });
    isHost = room.hostUid === state.user.uid;
    if (room.videoId && (!currentVideo || currentVideo.id !== room.videoId)) {
      const det = await apiGet(`/api/catalog?action=video&id=${encodeURIComponent(room.videoId)}`).catch(() => null);
      if (det?.video) currentVideo = det.video;
    }
    renderRoom(room);

    unsubRoom = subscribeWatchParty(activeRoom, (r) => {
      const vid = document.getElementById("wpVideo");
      const meta = document.getElementById("wpRoomMeta");
      if (meta) meta.textContent = `Host: ${r.hostName || "Host"} • ${r.isPlaying ? "Playing" : "Paused"}`;
      if (vid && !isHost && vid.src) {
        const targetSec = Number(r.positionMs || 0) / 1000;
        if (Math.abs((vid.currentTime || 0) - targetSec) > 3.5) {
          vid.currentTime = targetSec;
        }
        if (r.isPlaying && vid.paused) vid.play().catch(() => {});
        if (!r.isPlaying && !vid.paused) vid.pause();
      }
    });

    unsubChat = subscribeWatchPartyChat(activeRoom, (msgs) => {
      const box = document.getElementById("wpChatMsgs");
      if (!box) return;
      box.innerHTML = msgs.length
        ? msgs.map((m) => `<div style="font-size:13.5px;"><strong>${esc(m.userName || "Viewer")}:</strong> ${esc(m.text || "")}</div>`).join("")
        : `<p class="muted" style="font-size:13px;">No chat messages yet. Say hi!</p>`;
      box.scrollTop = box.scrollHeight;
    });
  } catch (err) {
    toast(err.message || "Could not join Watch Party", "error");
  }
}

function renderRoom(room) {
  main.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">🎉 Watch Party: <span class="mono text-primary">${esc(activeRoom)}</span></h1>
        <p class="page-subtitle" id="wpRoomMeta">Host: ${esc(room.hostName || "Host")} ${isHost ? "(You)" : ""}</p>
      </div>
      <div class="row">
        <button type="button" class="btn btn-sm" id="wpCopyLink">🔗 Copy Invite</button>
        <button type="button" class="btn btn-sm btn-danger" id="wpLeave">Leave Room</button>
      </div>
    </div>

    <div class="party-layout">
      <div class="col">
        <div class="player-frame">
          <video id="wpVideo" class="hidden" controls playsinline></video>
          <div class="player-gate" id="wpGate">
            <h2 style="margin:0;">${esc(currentVideo?.title || room.videoTitle || "Synced Room Ready")}</h2>
            <p class="muted" style="font-size:13px;">${currentVideo ? "Unlock the synced stream to watch together." : "Pick a video URL or ID to start watching together."}</p>
            ${currentVideo ? `<button type="button" class="btn btn-primary btn-lg" id="wpPlayBtn">▶ Unlock &amp; Join Stream</button>` : `<a href="/home.html" class="btn btn-primary">Pick a Video</a>`}
          </div>
        </div>
        ${isHost ? `<div class="panel row-between">
          <span class="muted">You are the host — your play/pause/seek syncs to all viewers.</span>
          <button type="button" class="btn btn-sm btn-primary" id="wpForceSync">🔄 Sync Position Now</button>
        </div>` : ""}
      </div>

      <aside class="chat-box">
        <div class="panel-header" style="padding:12px 16px;margin:0;border-bottom:1px solid var(--border);">
          <strong class="panel-title">💬 Live Party Chat</strong>
        </div>
        <div class="chat-messages" id="wpChatMsgs"></div>
        <form id="wpChatForm" class="chat-input-bar">
          <input class="input" name="msg" placeholder="Type message…" required>
          <button class="btn btn-primary" type="submit">Send</button>
        </form>
      </aside>
    </div>`;

  document.getElementById("wpCopyLink").onclick = () => copyText(`${location.origin}/watch-party.html?room=${encodeURIComponent(activeRoom)}`, "Invite link copied!");
  document.getElementById("wpLeave").onclick = () => { cleanupSubs(); activeRoom = ""; renderLobby(); };

  document.getElementById("wpPlayBtn")?.addEventListener("click", async () => {
    try {
      const ticket = await requestMediaTicket(currentVideo.id, "play", "720p");
      const vid = document.getElementById("wpVideo");
      vid.src = ticket.streamUrl;
      vid.classList.remove("hidden");
      document.getElementById("wpGate")?.classList.add("hidden");
      await vid.play().catch(() => {});
      if (isHost) {
        vid.addEventListener("play", () => syncWatchPartyState(activeRoom, vid.currentTime, true));
        vid.addEventListener("pause", () => syncWatchPartyState(activeRoom, vid.currentTime, false));
        vid.addEventListener("seeked", () => syncWatchPartyState(activeRoom, vid.currentTime, !vid.paused));
      }
    } catch (err) { toast(err.message, "error"); }
  });

  document.getElementById("wpForceSync")?.addEventListener("click", () => {
    const vid = document.getElementById("wpVideo");
    syncWatchPartyState(activeRoom, vid?.currentTime || 0, vid ? !vid.paused : true, currentVideo?.id, currentVideo?.title);
    toast("Synced position with room!", "success");
  });

  document.getElementById("wpChatForm").onsubmit = async (e) => {
    e.preventDefault();
    const txt = new FormData(e.target).get("msg").trim();
    if (!txt) return;
    e.target.reset();
    try { await sendWatchPartyChat(activeRoom, state.user, txt); } catch (err) { toast(err.message, "error"); }
  };
}

function renderLobby() {
  const randCode = `ZF-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  main.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">🎉 Watch Party</h1>
        <p class="page-subtitle">Watch videos synced in real time with friends &amp; live chat via Firestore.</p>
      </div>
    </div>

    <div class="kpi-grid" style="grid-template-columns:repeat(auto-fit,minmax(280px,1fr));margin-bottom:22px;">
      <form id="createPartyForm" class="panel form-grid">
        <h2 class="panel-title">Create a Party Room</h2>
        <div class="field"><label>Room Code</label><input class="input mono" name="code" value="${randCode}" required></div>
        <div class="field"><label>Video ID / Share Code (optional)</label><input class="input" name="vid" value="${esc(preVideoCode)}" placeholder="e.g. abc123"></div>
        <button type="submit" class="btn btn-primary">Create &amp; Host</button>
      </form>
      <form id="joinPartyForm" class="panel form-grid">
        <h2 class="panel-title">Join Existing Room</h2>
        <div class="field"><label>Room Code</label><input class="input mono" name="code" placeholder="ZF-XXXX" required></div>
        <button type="submit" class="btn btn-primary">Join Room</button>
      </form>
    </div>

    <div class="panel">
      <h2 class="panel-title" style="margin-bottom:12px;">Active Public Rooms</h2>
      ${lobbyRooms.length ? `<div class="col">${lobbyRooms.map((r) => `
        <div class="row-between" style="padding:10px 0;border-bottom:1px solid var(--border);">
          <div>
            <strong>${esc(r.videoTitle || r.roomCode)}</strong>
            <div class="text-muted" style="font-size:12px;">Code: <span class="mono">${esc(r.roomCode)}</span> • Host: ${esc(r.hostName)} • ${fmtTimeAgo(r.updatedAt)}</div>
          </div>
          <button type="button" class="btn btn-sm btn-primary" data-join="${esc(r.roomCode)}">Join</button>
        </div>`).join("")}</div>` : `<p class="muted">No active rooms right now. Create the first one above!</p>`}
    </div>`;

  document.getElementById("createPartyForm").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const code = String(fd.get("code") || "").trim();
    const vid = String(fd.get("vid") || "").trim();
    let vObj = null;
    if (vid) {
      const det = await apiGet(`/api/catalog?action=video&id=${encodeURIComponent(vid)}`).catch(() => null);
      vObj = det?.video || null;
    }
    enterRoom(code, vObj);
  };
  document.getElementById("joinPartyForm").onsubmit = (e) => {
    e.preventDefault();
    enterRoom(String(new FormData(e.target).get("code") || ""));
  };
  main.querySelectorAll("[data-join]").forEach((b) => { b.onclick = () => enterRoom(b.getAttribute("data-join")); });
}

onAuthUpdate(() => {
  if (activeRoom && state.user && !unsubRoom) enterRoom(activeRoom);
});

apiGet("/api/catalog?action=watch-parties")
  .then((d) => { lobbyRooms = d.items || []; if (!activeRoom) renderLobby(); })
  .catch(() => { if (!activeRoom) renderLobby(); });

if (activeRoom && state.user) enterRoom(activeRoom);
else renderLobby();
