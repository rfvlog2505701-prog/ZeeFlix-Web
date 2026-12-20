// Dedicated Status, Community Posts & Polls Feed Module (with live platform stats)
import { apiGet, esc, fmtCount, fmtTimeAgo, pollVoteStore, safeUrl, state, toast } from "../core.js";
import { FALLBACK_AV } from "../cards.js";
import { createCommunityPostDoc } from "../firebase-client.js";
import { mountShell } from "../nav.js";

const main = mountShell("status");
let posts = [];
let stats = null;

function renderPosts() {
  const wrap = document.getElementById("statusFeed");
  if (!wrap) return;
  if (!posts.length) {
    wrap.innerHTML = `<div class="empty-state"><div class="big-ico">📝</div><strong>No status updates yet</strong><p>Be the first creator to post an update or poll!</p></div>`;
    return;
  }
  wrap.innerHTML = posts.map((p) => {
    const opts = Array.isArray(p.pollOptions) ? p.pollOptions : [];
    const votes = p.pollVotes && typeof p.pollVotes === "object" ? { ...p.pollVotes } : {};
    const myVote = pollVoteStore.get(p.id);
    if (myVote && opts.includes(myVote)) votes[myVote] = Number(votes[myVote] || 0) + 1;
    const totalVotes = opts.reduce((acc, o) => acc + Number(votes[o] || 0), 0);

    return `
      <article class="status-card fade-in">
        <div class="row-between">
          <a href="/channel.html?id=${encodeURIComponent(p.channelId || "")}" class="row">
            <img class="vavatar" src="${esc(safeUrl(p.channelLogoUrl, FALLBACK_AV))}" alt="">
            <div>
              <strong>${esc(p.channelName || "Creator")}</strong>
              <div class="text-muted" style="font-size:12px;">${fmtTimeAgo(p.createdAt)}</div>
            </div>
          </a>
          <span class="badge">${opts.length ? "Poll" : "Status"}</span>
        </div>
        <p style="margin:0;white-space:pre-wrap;">${esc(p.text || "")}</p>
        ${p.imageUrl ? `<img src="${esc(safeUrl(p.imageUrl))}" alt="" style="border-radius:12px;max-height:420px;object-fit:cover;border:1px solid var(--border);">` : ""}
        ${opts.length ? `
          <div class="col" style="gap:8px;">
            ${opts.map((opt) => {
              const cnt = Number(votes[opt] || 0);
              const pct = totalVotes > 0 ? Math.round((cnt / totalVotes) * 100) : 0;
              return `
                <button type="button" class="poll-opt ${myVote === opt ? "voted" : ""}" data-post="${esc(p.id)}" data-opt="${esc(opt)}">
                  <span class="poll-bar" style="width:${myVote ? pct : 0}%;"></span>
                  <span>${esc(opt)} ${myVote === opt ? "✓" : ""}</span>
                  <span class="text-muted">${myVote ? `${pct}% (${cnt})` : ""}</span>
                </button>`;
            }).join("")}
            <small class="text-muted">${totalVotes} vote${totalVotes === 1 ? "" : "s"}${myVote ? " • Your vote is saved locally on this browser" : ""}</small>
          </div>` : ""}
        <div class="row">
          <span class="badge">👍 ${fmtCount(p.likeCount)}</span>
          <a href="/channel.html?id=${encodeURIComponent(p.channelId || "")}" class="btn btn-sm btn-ghost">Visit Channel →</a>
        </div>
      </article>`;
  }).join("");

  wrap.querySelectorAll("[data-post]").forEach((btn) => {
    btn.onclick = () => {
      pollVoteStore.set(btn.getAttribute("data-post"), btn.getAttribute("data-opt"));
      toast("Poll vote recorded!", "success");
      renderPosts();
    };
  });
}

function render() {
  main.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">📝 Status &amp; Community Polls</h1>
        <p class="page-subtitle">Creator announcements, image statuses, interactive polls, and live ZeeFlix server pulse.</p>
      </div>
      <a href="/upload.html?tab=status" class="btn btn-primary">➕ New Poll / Status</a>
    </div>

    ${stats ? `
      <div class="kpi-grid" style="margin-bottom:18px;">
        <div class="kpi-card"><div class="kpi-label">Public Videos</div><div class="kpi-value">${fmtCount(stats.totalVideos)}</div><div class="kpi-sub">360p–2K ready</div></div>
        <div class="kpi-card"><div class="kpi-label">Shorts</div><div class="kpi-value">${fmtCount(stats.totalShorts)}</div><div class="kpi-sub">Vertical reels</div></div>
        <div class="kpi-card"><div class="kpi-label">Creators</div><div class="kpi-value">${fmtCount(stats.totalChannels)}</div><div class="kpi-sub">Active channels</div></div>
        <div class="kpi-card"><div class="kpi-label">Server Status</div><div class="kpi-value text-success" style="font-size:20px;">● Online</div><div class="kpi-sub">API v${esc(stats.version || "45.0")}</div></div>
      </div>` : ""}

    <div class="panel" style="margin-bottom:18px;">
      <form id="quickStatusForm" class="form-grid">
        <textarea class="textarea" name="text" placeholder="Share a quick status update with ZeeFlix viewers…" style="min-height:70px;" required></textarea>
        <div class="row-between">
          <input class="input" type="url" name="imageUrl" placeholder="Optional image URL (https://...)" style="flex:1;min-width:200px;">
          <button type="submit" class="btn btn-primary">Post Status</button>
        </div>
      </form>
    </div>

    <div id="statusFeed" class="col" style="gap:14px;">
      <div class="empty-state"><span class="spinner"></span><p>Loading status feed…</p></div>
    </div>`;

  document.getElementById("quickStatusForm").onsubmit = async (e) => {
    e.preventDefault();
    if (!state.user) return toast("Sign in with Google to post status updates", "error");
    const fd = new FormData(e.target);
    try {
      await createCommunityPostDoc({ user: state.user, text: fd.get("text"), imageUrl: fd.get("imageUrl"), pollOptions: [] });
      toast("Status posted!", "success");
      e.target.reset();
      loadAll();
    } catch (err) { toast(err.message, "error"); }
  };

  renderPosts();
}

async function loadAll() {
  const [pData, sData] = await Promise.all([
    apiGet("/api/catalog?action=community").catch(() => ({ items: [] })),
    apiGet("/api/catalog?action=stats").catch(() => null),
  ]);
  posts = pData.items || [];
  stats = sData;
  render();
}

loadAll();
