// Shared Video & Shorts Card Renderers with 3-Dot Action Menus
import { esc, fmtCount, fmtDuration, fmtTimeAgo, openModal, queueStore, safeUrl, shareVideo, state, toast } from "./core.js";
import { submitReportDoc, toggleWatchLaterDoc } from "./firebase-client.js";
import { svgIcon } from "./icons.js";

export const FALLBACK_THUMB = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='640' height='360' viewBox='0 0 640 360'%3E%3Crect fill='%23f1f5f9' width='640' height='360'/%3E%3Ctext x='50%25' y='50%25' fill='%2394a3b8' font-family='sans-serif' font-size='28' font-weight='bold' text-anchor='middle' dominant-baseline='middle'%3EZeeFlix%3C/text%3E%3C/svg%3E";
export const FALLBACK_AV = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80'%3E%3Crect fill='%23ff0033' width='80' height='80'/%3E%3Ctext x='50%25' y='54%25' fill='white' font-family='sans-serif' font-size='32' font-weight='bold' text-anchor='middle' dominant-baseline='middle'%3EZ%3C/text%3E%3C/svg%3E";

const cardMap = new Map();

export function renderVideoCard(v, opts = {}) {
  if (!v || !v.id) return "";
  cardMap.set(v.id, v);
  const href = `/watch.html?v=${encodeURIComponent(v.shareCode || v.id)}`;
  const thumb = safeUrl(v.thumbnailUrl, FALLBACK_THUMB);
  const av = safeUrl(v.channelLogoUrl, FALLBACK_AV);
  const dur = fmtDuration(v.durationSec || v.durationMs);
  const qBadge = (v.availableQualities || []).includes("1440p") ? `<span class="badge badge-2k">2K</span>` : "";
  const pct = opts.progressPct ? Math.min(100, Math.max(4, opts.progressPct)) : 0;

  return `
    <article class="vcard fade-in" data-vcard-id="${esc(v.id)}">
      <a href="${href}" class="vthumb">
        <img src="${esc(thumb)}" alt="${esc(v.title || "Video")}" loading="lazy">
        <div class="vthumb-badges">${qBadge}${v.isDubbed ? `<span class="badge badge-ok">AI Dub</span>` : ""}</div>
        ${dur ? `<span class="vduration">${esc(dur)}</span>` : ""}
        ${pct > 0 ? `<div class="vprogress"><span style="width:${pct}%"></span></div>` : ""}
      </a>
      <div class="vmeta">
        <a href="/channel.html?id=${encodeURIComponent(v.channelId || "")}">
          <img class="vavatar" src="${esc(av)}" alt="${esc(v.channelName || "")}" loading="lazy">
        </a>
        <div class="vinfo">
          <a href="${href}"><h3 class="vtitle">${esc(v.title || "Untitled Video")}</h3></a>
          <div class="vsub">
            <a href="/channel.html?id=${encodeURIComponent(v.channelId || "")}">${esc(v.channelName || "ZeeFlix Creator")}</a>
            <span>•</span>
            <span>${fmtCount(v.viewCount)} views</span>
            <span>•</span>
            <span>${fmtTimeAgo(v.createdAt)}</span>
          </div>
        </div>
        <div class="vmenu-wrap">
          <button type="button" class="icon-btn" data-menu-toggle="${esc(v.id)}" aria-label="More options">⋮</button>
          <div class="vmenu hidden" id="vmenu-${esc(v.id)}">
            <button type="button" data-act="queue" data-vid="${esc(v.id)}">${svgIcon("playlists", 16)} Add to Queue</button>
            <button type="button" data-act="watchlater" data-vid="${esc(v.id)}">${svgIcon("history", 16)} Watch Later</button>
            <a href="/comment.html?v=${encodeURIComponent(v.shareCode || v.id)}">${svgIcon("status", 16)} Open Comments</a>
            <a href="/watch-party.html?v=${encodeURIComponent(v.shareCode || v.id)}">${svgIcon("party", 16)} Start Watch Party</a>
            <a href="/ai.html?v=${encodeURIComponent(v.shareCode || v.id)}">${svgIcon("ai", 16)} Ask AI about Video</a>
            <button type="button" data-act="share" data-vid="${esc(v.id)}">${svgIcon("share", 16)} Copy Share URL</button>
            <button type="button" data-act="report" data-vid="${esc(v.id)}">🚩 Report</button>
          </div>
        </div>
      </div>
    </article>`;
}

export function renderShortCard(v) {
  if (!v || !v.id) return "";
  cardMap.set(v.id, v);
  const thumb = safeUrl(v.thumbnailUrl, FALLBACK_THUMB);
  return `
    <a href="/shorts.html?v=${encodeURIComponent(v.shareCode || v.id)}" class="scard fade-in">
      <div class="sthumb">
        <img src="${esc(thumb)}" alt="${esc(v.title || "Short")}" loading="lazy">
        <div class="sthumb-overlay">
          <strong>${esc(v.title || "Short")}</strong>
          <small>${fmtCount(v.viewCount)} views</small>
        </div>
      </div>
    </a>`;
}

export function renderSkeletonCards(count = 3) {
  return Array.from({ length: count })
    .map(() => `
      <div class="vcard">
        <div class="skeleton" style="aspect-ratio:16/9;"></div>
        <div class="row" style="gap:10px;align-items:flex-start;">
          <div class="skeleton" style="width:36px;height:36px;border-radius:50%;"></div>
          <div style="flex:1;display:grid;gap:7px;">
            <div class="skeleton" style="height:14px;width:90%;"></div>
            <div class="skeleton" style="height:12px;width:62%;"></div>
          </div>
        </div>
      </div>`)
    .join("");
}

export function openReportModal(targetType, targetId) {
  if (!state.user) {
    toast("Please sign in with Google to submit a report", "error");
    return;
  }
  openModal(
    "Report Content",
    `<form id="zfReportForm" class="form-grid">
      <div class="field">
        <label>Reason</label>
        <select class="select" name="reason">
          <option>Spam or misleading</option>
          <option>Harassment or hate speech</option>
          <option>Copyright infringement</option>
          <option>Inappropriate content</option>
          <option>Broken video / audio issue</option>
        </select>
      </div>
      <div class="field">
        <label>Details (optional)</label>
        <textarea class="textarea" name="details" placeholder="Explain what is wrong..."></textarea>
      </div>
      <div class="row" style="justify-content:flex-end;">
        <button type="submit" class="btn btn-primary">Submit Report</button>
      </div>
    </form>`,
    (body, close) => {
      body.querySelector("#zfReportForm").onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await submitReportDoc({ user: state.user, targetType, targetId, reason: fd.get("reason"), details: fd.get("details") });
          toast("Report submitted to moderators", "success");
          close();
        } catch (err) {
          toast(err.message || "Report failed", "error");
        }
      };
    }
  );
}

let menuBound = false;
export function bindCardMenus() {
  if (menuBound) return;
  menuBound = true;
  document.addEventListener("click", async (e) => {
    const toggle = e.target.closest("[data-menu-toggle]");
    if (toggle) {
      e.preventDefault();
      e.stopPropagation();
      const id = toggle.getAttribute("data-menu-toggle");
      document.querySelectorAll(".vmenu").forEach((m) => { if (m.id !== `vmenu-${id}`) m.classList.add("hidden"); });
      document.getElementById(`vmenu-${id}`)?.classList.toggle("hidden");
      return;
    }

    const actBtn = e.target.closest("[data-act]");
    if (actBtn) {
      const act = actBtn.getAttribute("data-act");
      const vid = actBtn.getAttribute("data-vid");
      const video = cardMap.get(vid);
      document.querySelectorAll(".vmenu").forEach((m) => m.classList.add("hidden"));
      if (!video) return;
      if (act === "queue") {
        queueStore.add(video);
        toast("Added to Watch Queue", "success");
      } else if (act === "watchlater") {
        if (!state.user) { toast("Sign in to save to Watch Later", "error"); return; }
        const added = !state.collections.watchLaterIds.includes(vid);
        try {
          await toggleWatchLaterDoc(state.user.uid, vid, added);
          if (added) state.collections.watchLaterIds.push(vid);
          else state.collections.watchLaterIds = state.collections.watchLaterIds.filter((x) => x !== vid);
          toast(added ? "Saved to Watch Later" : "Removed from Watch Later", "success");
        } catch (err) {
          toast(err.message || "Update failed", "error");
        }
      } else if (act === "share") {
        await shareVideo(video);
      } else if (act === "report") {
        openReportModal("video", vid);
      }
      return;
    }

    if (!e.target.closest(".vmenu-wrap")) {
      document.querySelectorAll(".vmenu").forEach((m) => m.classList.add("hidden"));
    }
  });
}
