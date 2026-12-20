// Dedicated Full Comments & Replies Hub (Sort Top/Newest, nested replies, timestamps, pin, creator heart, delete, report)
import { apiGet, esc, fmtDuration, fmtTimeAgo, getParam, safeUrl, state, toast } from "../core.js";
import { FALLBACK_AV, FALLBACK_THUMB, openReportModal } from "../cards.js";
import { addCommentDoc, deleteCommentDoc, updateCommentModeration } from "../firebase-client.js";
import { mountShell } from "../nav.js";

const main = mountShell("home");
const videoCode = getParam("v") || getParam("id") || "";

let video = null;
let comments = [];
let sortMode = "top";
let replyToId = "";
let replyToName = "";

async function loadComments() {
  if (!videoCode) {
    main.innerHTML = `<div class="empty-state"><div class="big-ico">💬</div><strong>No video selected for comments</strong><p><a href="/home.html" class="btn btn-primary">Browse Videos</a></p></div>`;
    return;
  }
  try {
    const data = await apiGet(`/api/catalog?action=comments&id=${encodeURIComponent(videoCode)}&sort=${sortMode}&limit=100`);
    video = data.video;
    comments = data.comments || [];
    document.title = `Comments — ${video?.title || "ZeeFlix"}`;
    render();
  } catch (err) {
    main.innerHTML = `<div class="empty-state"><div class="big-ico">⚠️</div><strong>${esc(err.message)}</strong></div>`;
  }
}

function renderOne(c, isReply = false) {
  const isOwner = state.user && c.userId && state.user.uid === c.userId;
  const isCreator = state.user && video?.ownerUid && state.user.uid === video.ownerUid;
  const replies = isReply ? [] : comments.filter((x) => x.parentCommentId === c.id);
  const tsBtn = Number(c.timestampSec) > 0
    ? `<a href="/watch.html?v=${encodeURIComponent(video.shareCode || video.id)}&t=${Number(c.timestampSec)}" class="badge text-primary">⏱ ${esc(fmtDuration(c.timestampSec))}</a>`
    : "";

  return `
    <div class="comment-item fade-in">
      <img class="vavatar" src="${esc(safeUrl(c.userAvatarUrl, FALLBACK_AV))}" alt="">
      <div class="comment-body">
        <div class="comment-head">
          <strong>${esc(c.userName || "Viewer")}</strong>
          ${c.userHandle ? `<span class="text-muted">@${esc(c.userHandle)}</span>` : ""}
          ${c.userIsPremium ? `<span class="badge badge-pro">PRO</span>` : ""}
          ${c.isPinned ? `<span class="badge badge-ok">📌 Pinned</span>` : ""}
          ${c.isCreatorHearted ? `<span class="badge">❤️ Creator</span>` : ""}
          ${tsBtn}
          <span class="text-muted">${fmtTimeAgo(c.createdAt)}</span>
        </div>
        <p class="comment-text">${esc(c.text || "")}</p>
        <div class="comment-actions">
          ${!isReply ? `<button type="button" class="btn btn-sm btn-ghost" data-reply="${esc(c.id)}" data-rname="${esc(c.userName || "Viewer")}">↩ Reply</button>` : ""}
          ${isCreator && !isReply ? `<button type="button" class="btn btn-sm btn-ghost" data-pin="${esc(c.id)}" data-val="${c.isPinned ? "0" : "1"}">${c.isPinned ? "Unpin" : "📌 Pin"}</button>` : ""}
          ${isCreator ? `<button type="button" class="btn btn-sm btn-ghost" data-heart="${esc(c.id)}" data-val="${c.isCreatorHearted ? "0" : "1"}">${c.isCreatorHearted ? "💔 Unheart" : "❤️ Heart"}</button>` : ""}
          ${isOwner || isCreator ? `<button type="button" class="btn btn-sm btn-ghost text-danger" data-del="${esc(c.id)}">🗑 Delete</button>` : ""}
          <button type="button" class="btn btn-sm btn-ghost" data-report-c="${esc(c.id)}">🚩 Report</button>
        </div>
        ${replies.length ? `<div class="comment-replies">${replies.map((r) => renderOne(r, true)).join("")}</div>` : ""}
      </div>
    </div>`;
}

function render() {
  const roots = comments.filter((c) => !c.parentCommentId);
  main.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">💬 Comments Hub</h1>
        <p class="page-subtitle">${esc(video?.title || "")} • ${comments.length} total comments</p>
      </div>
      <div class="row">
        <a href="/watch.html?v=${encodeURIComponent(video.shareCode || video.id)}" class="btn btn-sm">← Back to Video</a>
        <select class="select" id="cSort" style="width:auto;padding:6px 10px;">
          <option value="top" ${sortMode === "top" ? "selected" : ""}>Top comments</option>
          <option value="newest" ${sortMode === "newest" ? "selected" : ""}>Newest first</option>
        </select>
      </div>
    </div>

    <div class="panel row" style="margin-bottom:18px;gap:14px;">
      <a href="/watch.html?v=${encodeURIComponent(video.shareCode || video.id)}" style="width:140px;flex-shrink:0;">
        <img src="${esc(safeUrl(video.thumbnailUrl, FALLBACK_THUMB))}" alt="" style="width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:10px;">
      </a>
      <div style="flex:1;min-width:180px;">
        <strong style="font-size:15.5px;">${esc(video.title || "Video")}</strong>
        <div class="muted" style="font-size:13px;margin-top:4px;">${esc(video.channelName || "")}</div>
      </div>
    </div>

    <div class="panel" style="margin-bottom:18px;">
      ${replyToId ? `<div class="row-between" style="margin-bottom:8px;"><span class="badge badge-ok">Replying to ${esc(replyToName)}</span><button type="button" class="btn btn-sm btn-ghost" id="cancelReply">Cancel</button></div>` : ""}
      <form id="commentForm" class="form-grid">
        <textarea class="textarea" name="text" placeholder="${replyToId ? `Write a reply to ${esc(replyToName)}…` : "Share your thoughts…"}" required></textarea>
        <div class="row-between">
          <div class="row">
            <label class="muted" style="font-size:12.5px;">Timestamp (sec, optional):</label>
            <input type="number" class="input" name="ts" min="0" placeholder="0" style="width:100px;padding:6px 10px;">
          </div>
          <button type="submit" class="btn btn-primary">Post ${replyToId ? "Reply" : "Comment"}</button>
        </div>
      </form>
    </div>

    <div class="panel">
      ${roots.length ? roots.map((c) => renderOne(c)).join("") : `<div class="empty-state"><div class="big-ico">💭</div><strong>No comments yet</strong><p>Start the conversation above.</p></div>`}
    </div>`;

  document.getElementById("cSort").onchange = (e) => { sortMode = e.target.value; loadComments(); };
  document.getElementById("cancelReply")?.addEventListener("click", () => { replyToId = ""; replyToName = ""; render(); });

  document.getElementById("commentForm").onsubmit = async (e) => {
    e.preventDefault();
    if (!state.user) return toast("Sign in with Google to comment", "error");
    const fd = new FormData(e.target);
    const text = String(fd.get("text") || "").trim();
    const ts = Number(fd.get("ts") || 0);
    if (!text) return;
    try {
      await addCommentDoc({ user: state.user, videoId: video.id, text, parentCommentId: replyToId, timestampSec: ts, isPremium: state.isPremium });
      replyToId = "";
      replyToName = "";
      toast("Comment posted!", "success");
      loadComments();
    } catch (err) { toast(err.message, "error"); }
  };

  main.querySelectorAll("[data-reply]").forEach((b) => {
    b.onclick = () => { replyToId = b.getAttribute("data-reply"); replyToName = b.getAttribute("data-rname"); render(); window.scrollTo({ top: 0, behavior: "smooth" }); };
  });
  main.querySelectorAll("[data-pin]").forEach((b) => {
    b.onclick = async () => {
      try {
        await updateCommentModeration(video.id, b.getAttribute("data-pin"), { isPinned: b.getAttribute("data-val") === "1" });
        toast("Pin updated", "success"); loadComments();
      } catch (err) { toast(err.message, "error"); }
    };
  });
  main.querySelectorAll("[data-heart]").forEach((b) => {
    b.onclick = async () => {
      try {
        await updateCommentModeration(video.id, b.getAttribute("data-heart"), { isCreatorHearted: b.getAttribute("data-val") === "1" });
        toast("Creator heart updated", "success"); loadComments();
      } catch (err) { toast(err.message, "error"); }
    };
  });
  main.querySelectorAll("[data-del]").forEach((b) => {
    b.onclick = async () => {
      if (!confirm("Delete this comment?")) return;
      try {
        await deleteCommentDoc(video.id, b.getAttribute("data-del"));
        toast("Comment deleted", "success"); loadComments();
      } catch (err) { toast(err.message, "error"); }
    };
  });
  main.querySelectorAll("[data-report-c]").forEach((b) => {
    b.onclick = () => openReportModal("comment", `${video.id}:${b.getAttribute("data-report-c")}`);
  });
}

loadComments();
