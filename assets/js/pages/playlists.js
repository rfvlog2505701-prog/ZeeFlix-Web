// Library, Playlists, Watch Queue, Watch Later & Downloads Log Page Module
import { apiGet, downloadLogStore, esc, fmtCount, fmtTimeAgo, getParam, onAuthUpdate, openModal, queueStore, safeUrl, state, toast } from "../core.js";
import { bindCardMenus, FALLBACK_THUMB, renderVideoCard } from "../cards.js";
import { createPlaylistDoc, deletePlaylistDoc } from "../firebase-client.js";
import { mountShell } from "../nav.js";

const main = mountShell("playlists");
bindCardMenus();

const playlistId = getParam("id") || window.location.pathname.split("/p/")[1]?.split("/")[0] || "";
let tab = "playlists";
let publicPlaylists = [];

async function renderPlaylistDetail(id) {
  main.innerHTML = `<div class="empty-state"><span class="spinner"></span><p>Loading playlist…</p></div>`;
  try {
    const data = await apiGet(`/api/catalog?action=playlist&id=${encodeURIComponent(id)}`);
    const pl = data.playlist;
    const vids = data.videos || [];
    main.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">🎬 ${esc(pl.title || "Playlist")}</h1>
          <p class="page-subtitle">${esc(pl.description || "")} • ${vids.length} episodes/videos</p>
        </div>
        <div class="row">
          <a href="/playlists.html" class="btn btn-sm">← All Library</a>
          ${state.user && state.user.uid === pl.channelId ? `<button type="button" class="btn btn-sm btn-danger" id="delPlBtn">🗑 Delete</button>` : ""}
        </div>
      </div>
      ${vids.length ? `<div class="video-grid">${vids.map((v) => renderVideoCard(v)).join("")}</div>` : `<div class="empty-state"><strong>No public videos in this playlist yet</strong></div>`}`;
    document.getElementById("delPlBtn")?.addEventListener("click", async () => {
      if (!confirm("Delete this playlist?")) return;
      await deletePlaylistDoc(pl.id);
      toast("Playlist deleted", "success");
      window.location.href = "/playlists.html";
    });
  } catch (err) {
    main.innerHTML = `<div class="empty-state"><strong>${esc(err.message)}</strong></div>`;
  }
}

function renderLibrary() {
  const queue = queueStore.list();
  const downloads = downloadLogStore.list();
  const myPls = state.collections.myPlaylists || [];
  const allPls = [...myPls, ...publicPlaylists.filter((p) => !myPls.some((m) => m.id === p.id))];

  let body = "";
  if (tab === "playlists") {
    body = allPls.length ? `<div class="video-grid compact">${allPls.map((p) => `
      <a href="/playlists.html?id=${encodeURIComponent(p.id)}" class="vcard">
        <div class="vthumb"><img src="${esc(safeUrl(p.thumbnailUrl, FALLBACK_THUMB))}" alt=""><span class="vduration">${fmtCount(p.videoCount)} items</span></div>
        <div class="vinfo"><h3 class="vtitle">${esc(p.title || "Untitled Playlist")}</h3><div class="vsub">${esc(p.channelName || "")}</div></div>
      </a>`).join("")}</div>` : `<div class="empty-state"><div class="big-ico">📚</div><strong>No playlists yet</strong><p>Create your first playlist to organize videos or series.</p></div>`;
  } else if (tab === "queue") {
    body = queue.length ? `
      <div class="row-between" style="margin-bottom:12px;">
        <span class="muted">${queue.length} queued items</span>
        <button type="button" class="btn btn-sm btn-danger" id="clearQueueBtn">Clear Queue</button>
      </div>
      <div class="col">${queue.map((q) => `
        <div class="panel row-between">
          <a href="/watch.html?v=${encodeURIComponent(q.shareCode || q.id)}" class="row" style="flex:1;min-width:180px;">
            <img src="${esc(safeUrl(q.thumbnailUrl, FALLBACK_THUMB))}" alt="" style="width:96px;aspect-ratio:16/9;object-fit:cover;border-radius:8px;">
            <div><strong>${esc(q.title)}</strong><div class="text-muted" style="font-size:12px;">${esc(q.channelName)}</div></div>
          </a>
          <button type="button" class="btn btn-sm btn-ghost text-danger" data-qrm="${esc(q.id)}">Remove</button>
        </div>`).join("")}</div>` : `<div class="empty-state"><div class="big-ico">▶️</div><strong>Watch Queue is empty</strong><p>Use any video card's ⋮ menu to add items here.</p></div>`;
  } else if (tab === "saved") {
    const wl = state.collections.watchLaterIds || [];
    const liked = state.collections.likedIds || [];
    body = !state.user
      ? `<div class="empty-state"><div class="big-ico">🔑</div><strong>Sign in with Google</strong><p>Sync your Watch Later and Liked videos across Android &amp; Web.</p></div>`
      : `<div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-label">Watch Later</div><div class="kpi-value">${wl.length}</div><div class="kpi-sub">Synced with Firestore</div></div>
          <div class="kpi-card"><div class="kpi-label">Liked Videos</div><div class="kpi-value">${liked.length}</div><div class="kpi-sub">Synced with Firestore</div></div>
        </div>
        <div class="col" style="margin-top:14px;">
          ${wl.map((id) => `<a href="/watch.html?v=${encodeURIComponent(id)}" class="panel row-between"><span>🕒 Watch Later ID: <span class="mono">${esc(id)}</span></span><span class="btn btn-sm">Open →</span></a>`).join("")}
        </div>`;
  } else {
    body = downloads.length ? `
      <div class="row-between" style="margin-bottom:12px;">
        <span class="muted">${downloads.length} recorded downloads</span>
        <button type="button" class="btn btn-sm btn-danger" id="clearDlBtn">Clear Log</button>
      </div>
      <div class="col">${downloads.map((d) => `
        <div class="panel row-between">
          <div>
            <strong>${esc(d.title || "Video")}</strong>
            <div class="text-muted" style="font-size:12px;">${esc(d.quality || "HD")} • ${esc(d.filename || "")} • ${fmtTimeAgo(d.downloadedAt)}</div>
          </div>
          <a href="/watch.html?v=${encodeURIComponent(d.shareCode || d.id)}" class="btn btn-sm">Watch</a>
        </div>`).join("")}</div>` : `<div class="empty-state"><div class="big-ico">⬇️</div><strong>No downloads logged yet</strong><p>Downloads started from the Watch page appear here.</p></div>`;
  }

  main.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">📚 Library &amp; Playlists</h1>
        <p class="page-subtitle">Your playlists, Watch Later, Watch Queue, and Download history.</p>
      </div>
      <button type="button" class="btn btn-primary" id="newPlBtn">➕ New Playlist</button>
    </div>

    <div class="tabs" id="libTabs">
      <button class="tab-btn ${tab === "playlists" ? "active" : ""}" data-t="playlists">Playlists (${allPls.length})</button>
      <button class="tab-btn ${tab === "queue" ? "active" : ""}" data-t="queue">Queue (${queue.length})</button>
      <button class="tab-btn ${tab === "saved" ? "active" : ""}" data-t="saved">Watch Later / Likes</button>
      <button class="tab-btn ${tab === "downloads" ? "active" : ""}" data-t="downloads">Downloads (${downloads.length})</button>
    </div>

    ${body}
  `;

  document.getElementById("libTabs").onclick = (e) => {
    const b = e.target.closest("[data-t]");
    if (!b) return;
    tab = b.getAttribute("data-t");
    renderLibrary();
  };
  document.getElementById("clearQueueBtn")?.addEventListener("click", () => { queueStore.clear(); renderLibrary(); });
  document.getElementById("clearDlBtn")?.addEventListener("click", () => { downloadLogStore.clear(); renderLibrary(); });
  main.querySelectorAll("[data-qrm]").forEach((b) => { b.onclick = () => { queueStore.remove(b.getAttribute("data-qrm")); renderLibrary(); }; });
  document.getElementById("newPlBtn").onclick = () => {
    if (!state.user) return toast("Sign in with Google to create playlists", "error");
    openModal(
      "Create Playlist",
      `<form id="plForm" class="form-grid">
        <div class="field"><label>Title</label><input class="input" name="title" required></div>
        <div class="field"><label>Description</label><textarea class="textarea" name="description"></textarea></div>
        <div class="field"><label>Cover Thumbnail URL (optional)</label><input class="input" type="url" name="thumbnailUrl"></div>
        <button type="submit" class="btn btn-primary">Create</button>
      </form>`,
      (mBody, close) => {
        mBody.querySelector("#plForm").onsubmit = async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            const newId = await createPlaylistDoc({ user: state.user, title: fd.get("title"), description: fd.get("description"), thumbnailUrl: fd.get("thumbnailUrl") });
            toast("Playlist created!", "success");
            close();
            window.location.href = `/playlists.html?id=${encodeURIComponent(newId)}`;
          } catch (err) { toast(err.message, "error"); }
        };
      }
    );
  };
}

if (playlistId) {
  renderPlaylistDetail(playlistId);
} else {
  onAuthUpdate(() => renderLibrary());
  apiGet("/api/catalog?action=meta")
    .then((m) => { publicPlaylists = m.playlists || []; renderLibrary(); })
    .catch(() => renderLibrary());
}
