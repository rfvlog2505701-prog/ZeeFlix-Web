// Creator Analytics & Video Manager Page Module (with SVG/CSS bar chart, Edit/Delete, Copy Share URL)
import { copyText, esc, fmtCount, getShareUrl, onAuthUpdate, openModal, safeUrl, state, toast } from "../core.js";
import { FALLBACK_THUMB } from "../cards.js";
import { deleteVideoOwnerDoc, updateVideoOwnerDoc } from "../firebase-client.js";
import { mountShell } from "../nav.js";

const main = mountShell("analytics");

function render() {
  if (!state.user) {
    main.innerHTML = `
      <div class="empty-state">
        <div class="big-ico">📊</div>
        <strong>Sign in with Google to view Creator Analytics</strong>
        <p>Track views, likes, top uploads, edit visibility, and manage your videos &amp; Shorts.</p>
      </div>`;
    return;
  }

  const vids = [...(state.collections.myVideos || [])].sort((a, b) => Number(b.viewCount || 0) - Number(a.viewCount || 0));
  const totalViews = vids.reduce((s, v) => s + Number(v.viewCount || 0), 0);
  const totalLikes = vids.reduce((s, v) => s + Number(v.likeCount || 0), 0);
  const shortsCount = vids.filter((v) => v.isShort).length;
  const chartVids = vids.slice(0, 8);
  const maxViews = Math.max(1, ...chartVids.map((v) => Number(v.viewCount || 0)));

  main.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">📊 Creator Analytics &amp; Studio</h1>
        <p class="page-subtitle">Live stats and video management for ${esc(state.user.displayName || "your channel")}.</p>
      </div>
      <a href="/upload.html" class="btn btn-primary">⬆️ Upload New</a>
    </div>

    <div class="kpi-grid" style="margin-bottom:20px;">
      <div class="kpi-card"><div class="kpi-label">Total Uploads</div><div class="kpi-value">${vids.length}</div><div class="kpi-sub">${shortsCount} Shorts • ${vids.length - shortsCount} Videos</div></div>
      <div class="kpi-card"><div class="kpi-label">Total Views</div><div class="kpi-value">${fmtCount(totalViews)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Total Likes</div><div class="kpi-value">${fmtCount(totalLikes)}</div></div>
      <div class="kpi-card"><div class="kpi-label">Avg Views / Upload</div><div class="kpi-value">${fmtCount(vids.length ? Math.round(totalViews / vids.length) : 0)}</div></div>
    </div>

    ${chartVids.length ? `
      <div class="panel" style="margin-bottom:20px;">
        <h2 class="panel-title">Top Performing Uploads (Views)</h2>
        <div class="bar-chart">
          ${chartVids.map((v) => {
            const pct = Math.max(6, Math.round((Number(v.viewCount || 0) / maxViews) * 100));
            return `<div class="bar-col" title="${esc(v.title)}: ${fmtCount(v.viewCount)} views">
              <small class="text-muted" style="font-size:11px;">${fmtCount(v.viewCount)}</small>
              <div class="bar-fill" style="height:${pct}%;"></div>
              <small class="text-muted" style="font-size:10px;max-width:66px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(v.title || "Video")}</small>
            </div>`;
          }).join("")}
        </div>
      </div>` : ""}

    <div class="panel">
      <h2 class="panel-title" style="margin-bottom:14px;">Manage Your Uploads (${vids.length})</h2>
      ${vids.length ? `<div class="col">${vids.map((v) => `
        <div class="row-between" style="padding:10px 0;border-bottom:1px solid var(--border);gap:12px;">
          <a href="/watch.html?v=${encodeURIComponent(v.shareCode || v.id)}" class="row" style="flex:1;min-width:200px;">
            <img src="${esc(safeUrl(v.thumbnailUrl, FALLBACK_THUMB))}" alt="" style="width:110px;aspect-ratio:16/9;object-fit:cover;border-radius:8px;">
            <div style="min-width:0;">
              <strong>${esc(v.title || "Untitled")}</strong>
              <div class="text-muted" style="font-size:12px;">${fmtCount(v.viewCount)} views • ${fmtCount(v.likeCount)} likes • <span class="badge">${esc(v.visibility || (v.isPublished ? "public" : "private"))}</span></div>
            </div>
          </a>
          <div class="row">
            <button type="button" class="btn btn-sm" data-copy-v="${esc(v.id)}">🔗 Share</button>
            <button type="button" class="btn btn-sm" data-edit-v="${esc(v.id)}">✏️ Edit</button>
            <button type="button" class="btn btn-sm btn-danger" data-del-v="${esc(v.id)}">🗑 Delete</button>
          </div>
        </div>`).join("")}</div>` : `<div class="empty-state"><strong>No uploads yet</strong><p><a href="/upload.html" class="btn btn-primary">Upload your first video</a></p></div>`}
    </div>`;

  main.querySelectorAll("[data-copy-v]").forEach((b) => {
    b.onclick = () => {
      const v = vids.find((x) => x.id === b.getAttribute("data-copy-v"));
      if (v) copyText(getShareUrl(v), "Share URL copied!");
    };
  });

  main.querySelectorAll("[data-edit-v]").forEach((b) => {
    b.onclick = () => {
      const v = vids.find((x) => x.id === b.getAttribute("data-edit-v"));
      if (!v) return;
      openModal(
        "Edit Video",
        `<form id="editVForm" class="form-grid">
          <div class="field"><label>Title</label><input class="input" name="title" value="${esc(v.title || "")}" required></div>
          <div class="field"><label>Description</label><textarea class="textarea" name="description">${esc(v.description || "")}</textarea></div>
          <div class="field"><label>Visibility</label>
            <select class="select" name="visibility">
              <option value="public" ${(v.visibility || "public") === "public" ? "selected" : ""}>Public</option>
              <option value="unlisted" ${v.visibility === "unlisted" ? "selected" : ""}>Unlisted</option>
              <option value="private" ${v.visibility === "private" ? "selected" : ""}>Private</option>
            </select>
          </div>
          <button type="submit" class="btn btn-primary">Save Changes</button>
        </form>`,
        (mBody, close) => {
          mBody.querySelector("#editVForm").onsubmit = async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            try {
              const patch = { title: fd.get("title"), description: fd.get("description"), visibility: fd.get("visibility") };
              await updateVideoOwnerDoc(v.id, patch);
              Object.assign(v, patch);
              toast("Video updated!", "success");
              close();
              render();
            } catch (err) { toast(err.message, "error"); }
          };
        }
      );
    };
  });

  main.querySelectorAll("[data-del-v]").forEach((b) => {
    b.onclick = async () => {
      if (!confirm("Permanently delete this video?")) return;
      const vid = b.getAttribute("data-del-v");
      try {
        await deleteVideoOwnerDoc(vid);
        state.collections.myVideos = state.collections.myVideos.filter((x) => x.id !== vid);
        toast("Video deleted", "success");
        render();
      } catch (err) { toast(err.message, "error"); }
    };
  });
}

onAuthUpdate(() => render());
render();
