// Account Profile & Channel Editor Page Module
import { esc, onAuthUpdate, safeUrl, state, toast } from "../core.js";
import { FALLBACK_AV } from "../cards.js";
import { googleSignIn, upsertMyChannelDoc } from "../firebase-client.js";
import { mountShell, signOutAndNotify } from "../nav.js";

const main = mountShell("profile");

function render() {
  if (!state.user) {
    main.innerHTML = `
      <div class="empty-state" style="max-width:520px;margin:30px auto;">
        <div class="big-ico">👤</div>
        <h1 style="margin:0 0 8px;">Sign in to ZeeFlix</h1>
        <p>Use your Google account to sync Likes, Watch Later, Playlists, Watch Parties, Notifications, and manage your Creator Channel.</p>
        <button type="button" class="btn btn-primary btn-lg" id="profSignInBtn">🔑 Continue with Google</button>
      </div>`;
    document.getElementById("profSignInBtn").onclick = async () => {
      try { await googleSignIn(); toast("Signed in!", "success"); } catch (err) { toast(err.message, "error"); }
    };
    return;
  }

  const ch = state.collections.channel || {};
  main.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">👤 Profile &amp; Channel</h1>
        <p class="page-subtitle">Manage your Google session, Premium entitlement, and public creator channel.</p>
      </div>
      <div class="row">
        <a href="/channel.html?id=${encodeURIComponent(state.user.uid)}" class="btn btn-sm">View Public Channel →</a>
        <button type="button" class="btn btn-sm btn-danger" id="profSignOutBtn">Sign Out</button>
      </div>
    </div>

    <div class="panel row-between" style="margin-bottom:18px;">
      <div class="row" style="gap:14px;">
        <img class="vavatar" src="${esc(safeUrl(state.user.photoURL, FALLBACK_AV))}" alt="" style="width:64px;height:64px;">
        <div>
          <h2 style="margin:0;font-size:19px;">${esc(state.user.displayName || "Viewer")} ${state.isPremium ? `<span class="badge badge-pro">PRO</span>` : `<span class="badge">Free</span>`}</h2>
          <div class="muted" style="font-size:13px;">${esc(state.user.email || "")}</div>
          <div class="text-muted mono" style="font-size:11.5px;margin-top:2px;">UID: ${esc(state.user.uid)}</div>
        </div>
      </div>
      <div class="row">
        <a href="/analytics.html" class="btn btn-sm">📊 Analytics</a>
        <a href="/upload.html" class="btn btn-sm btn-primary">⬆️ Upload</a>
      </div>
    </div>

    <form id="channelForm" class="panel form-grid" style="max-width:740px;">
      <h2 class="panel-title">Edit Public Channel</h2>
      <div class="row" style="gap:14px;">
        <div class="field" style="flex:1;min-width:220px;">
          <label>Channel Name</label>
          <input class="input" name="name" value="${esc(ch.name || state.user.displayName || "")}" required>
        </div>
        <div class="field" style="flex:1;min-width:220px;">
          <label>Handle (@...)</label>
          <input class="input" name="handle" value="${esc(ch.handle || (state.user.email || "").split("@")[0] || "")}" required>
        </div>
      </div>
      <div class="field">
        <label>Bio / Description</label>
        <textarea class="textarea" name="description" placeholder="Tell viewers what your channel publishes…">${esc(ch.description || "")}</textarea>
      </div>
      <div class="row" style="gap:14px;">
        <div class="field" style="flex:1;min-width:220px;">
          <label>Logo Image URL</label>
          <input class="input" type="url" name="logoUrl" value="${esc(ch.logoUrl || state.user.photoURL || "")}">
        </div>
        <div class="field" style="flex:1;min-width:220px;">
          <label>Banner Image URL</label>
          <input class="input" type="url" name="bannerUrl" value="${esc(ch.bannerUrl || "")}">
        </div>
      </div>
      <div class="row" style="justify-content:flex-end;">
        <button type="submit" class="btn btn-primary">Save Channel Profile</button>
      </div>
    </form>`;

  document.getElementById("profSignOutBtn").onclick = () => signOutAndNotify();
  document.getElementById("channelForm").onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const payload = {
        name: fd.get("name"),
        handle: fd.get("handle"),
        description: fd.get("description"),
        logoUrl: fd.get("logoUrl"),
        bannerUrl: fd.get("bannerUrl"),
      };
      await upsertMyChannelDoc({ user: state.user, ...payload });
      state.collections.channel = { ...(state.collections.channel || {}), id: state.user.uid, ...payload };
      toast("Channel updated!", "success");
    } catch (err) { toast(err.message, "error"); }
  };
}

onAuthUpdate(() => render());
render();
