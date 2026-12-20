// Dedicated Channel Profile Page (Banner, Subscribe, Videos / Shorts / Playlists / Status / About tabs)
import { apiGet, esc, fmtCount, fmtTimeAgo, getParam, safeUrl, state, toast } from "../core.js";
import { bindCardMenus, FALLBACK_AV, FALLBACK_THUMB, renderShortCard, renderVideoCard } from "../cards.js";
import { isSubscribedToChannel, toggleSubscribeDoc } from "../firebase-client.js";
import { mountShell } from "../nav.js";

const main = mountShell("home");
bindCardMenus();

const channelId = getParam("id") || window.location.pathname.split("/c/")[1]?.split("/")[0] || "";
let data = null;
let tab = "videos";
let subscribed = false;

function render() {
  if (!data?.channel) {
    main.innerHTML = `<div class="empty-state"><div class="big-ico">📺</div><strong>Channel not found</strong><p><a href="/home.html" class="btn btn-primary">Go Home</a></p></div>`;
    return;
  }
  const ch = data.channel;
  const videos = data.videos || [];
  const shorts = data.shorts || [];
  const playlists = data.playlists || [];
  const posts = data.communityPosts || [];

  let bodyHtml = "";
  if (tab === "videos") {
    bodyHtml = videos.length ? `<div class="video-grid">${videos.map((v) => renderVideoCard(v)).join("")}</div>` : `<div class="empty-state"><strong>No videos uploaded yet</strong></div>`;
  } else if (tab === "shorts") {
    bodyHtml = shorts.length ? `<div class="shorts-grid">${shorts.map(renderShortCard).join("")}</div>` : `<div class="empty-state"><strong>No Shorts yet</strong></div>`;
  } else if (tab === "playlists") {
    bodyHtml = playlists.length ? `<div class="video-grid compact">${playlists.map((p) => `
      <a href="/playlists.html?id=${encodeURIComponent(p.id)}" class="vcard">
        <div class="vthumb"><img src="${esc(safeUrl(p.thumbnailUrl, FALLBACK_THUMB))}" alt=""><span class="vduration">${fmtCount(p.videoCount)} videos</span></div>
        <div class="vinfo"><h3 class="vtitle">${esc(p.title)}</h3></div>
      </a>`).join("")}</div>` : `<div class="empty-state"><strong>No public playlists</strong></div>`;
  } else if (tab === "status") {
    bodyHtml = posts.length ? `<div class="col">${posts.map((p) => `
      <div class="status-card">
        <div class="text-muted" style="font-size:12px;">${fmtTimeAgo(p.createdAt)}</div>
        <p style="margin:0;white-space:pre-wrap;">${esc(p.text)}</p>
        ${p.imageUrl ? `<img src="${esc(safeUrl(p.imageUrl))}" alt="" style="border-radius:10px;max-height:360px;object-fit:cover;">` : ""}
      </div>`).join("")}</div>` : `<div class="empty-state"><strong>No status posts yet</strong></div>`;
  } else {
    bodyHtml = `
      <div class="panel">
        <h3 class="panel-title">About ${esc(ch.name)}</h3>
        <p class="muted" style="white-space:pre-wrap;">${esc(ch.description || "No channel description yet.")}</p>
        <div class="row" style="margin-top:12px;">
          <span class="badge">${fmtCount(ch.subscriberCount)} subscribers</span>
          <span class="badge">${videos.length} videos</span>
          <span class="badge">${shorts.length} shorts</span>
          ${ch.isVerified ? `<span class="badge badge-ok">✓ Verified</span>` : ""}
        </div>
      </div>`;
  }

  main.innerHTML = `
    <div class="channel-banner">
      ${ch.bannerUrl ? `<img src="${esc(safeUrl(ch.bannerUrl))}" alt="">` : ""}
    </div>
    <div class="channel-head">
      <img class="channel-logo" src="${esc(safeUrl(ch.logoUrl, FALLBACK_AV))}" alt="">
      <div style="flex:1;min-width:180px;">
        <h1 style="margin:0;font-size:24px;font-weight:900;">${esc(ch.name)} ${ch.isVerified ? `<span class="badge badge-ok">✓</span>` : ""}</h1>
        <div class="muted" style="font-size:13.5px;">@${esc(ch.handle || "creator")} • ${fmtCount(ch.subscriberCount)} subscribers • ${videos.length + shorts.length} uploads</div>
      </div>
      <div class="row">
        <button type="button" class="btn ${subscribed ? "" : "btn-primary"}" id="chSubBtn">${subscribed ? "Subscribed ✓" : "Subscribe"}</button>
        ${state.user && state.user.uid === ch.id ? `<a href="/profile.html" class="btn">✏️ Edit Channel</a>` : ""}
      </div>
    </div>

    <div class="tabs" id="chTabs">
      <button class="tab-btn ${tab === "videos" ? "active" : ""}" data-t="videos">Videos (${videos.length})</button>
      <button class="tab-btn ${tab === "shorts" ? "active" : ""}" data-t="shorts">Shorts (${shorts.length})</button>
      <button class="tab-btn ${tab === "playlists" ? "active" : ""}" data-t="playlists">Playlists (${playlists.length})</button>
      <button class="tab-btn ${tab === "status" ? "active" : ""}" data-t="status">Status (${posts.length})</button>
      <button class="tab-btn ${tab === "about" ? "active" : ""}" data-t="about">About</button>
    </div>

    ${bodyHtml}
  `;

  document.getElementById("chTabs").onclick = (e) => {
    const b = e.target.closest("[data-t]");
    if (!b) return;
    tab = b.getAttribute("data-t");
    render();
  };
  document.getElementById("chSubBtn").onclick = async () => {
    if (!state.user) return toast("Sign in with Google to subscribe", "error");
    subscribed = !subscribed;
    try {
      await toggleSubscribeDoc(state.user.uid, ch.id, subscribed);
      toast(subscribed ? "Subscribed!" : "Unsubscribed", "success");
      render();
    } catch (err) { subscribed = !subscribed; toast(err.message, "error"); }
  };
}

(async () => {
  if (!channelId) {
    main.innerHTML = `<div class="empty-state"><div class="big-ico">📺</div><strong>No channel selected</strong></div>`;
    return;
  }
  try {
    data = await apiGet(`/api/catalog?action=channel&id=${encodeURIComponent(channelId)}`);
    if (state.user && data.channel) {
      subscribed = await isSubscribedToChannel(state.user.uid, data.channel.id);
    }
    document.title = `${data.channel?.name || "Channel"} — ZeeFlix`;
    render();
  } catch (err) {
    main.innerHTML = `<div class="empty-state"><strong>${esc(err.message)}</strong></div>`;
  }
})();
