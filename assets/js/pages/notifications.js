// Notifications Inbox Page Module
import { esc, fmtTimeAgo, onAuthUpdate, readNotifStore, state, toast } from "../core.js";
import { mountShell } from "../nav.js";

const main = mountShell("notifications");

function render() {
  const list = state.collections.notifications || [];
  const readSet = readNotifStore.set();

  main.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">🔔 Notifications</h1>
        <p class="page-subtitle">Broadcast announcements and personal updates from your ZeeFlix account.</p>
      </div>
      ${list.length ? `<button type="button" class="btn btn-sm" id="markAllBtn">✓ Mark all read</button>` : ""}
    </div>

    ${!state.user ? `<div class="empty-state"><div class="big-ico">🔑</div><strong>Sign in with Google to view notifications</strong></div>` :
      list.length ? `<div class="col">${list.map((n) => {
        const unread = !readSet.has(n.id);
        const href = n.targetVideoId ? `/watch.html?v=${encodeURIComponent(n.targetVideoId)}` : (n.targetChannelId ? `/channel.html?id=${encodeURIComponent(n.targetChannelId)}` : "/home.html");
        return `
          <a href="${href}" class="panel row-between" data-nid="${esc(n.id)}" style="${unread ? "border-left:4px solid var(--primary-2);" : ""}">
            <div style="flex:1;min-width:180px;">
              <div class="row" style="gap:8px;margin-bottom:4px;">
                <strong>${esc(n.title || "ZeeFlix Update")}</strong>
                ${unread ? `<span class="badge badge-ok">New</span>` : ""}
                ${n.personal ? `<span class="badge">Personal</span>` : `<span class="badge">Broadcast</span>`}
              </div>
              <div class="muted" style="font-size:13.5px;">${esc(n.body || n.message || "")}</div>
              <div class="text-muted" style="font-size:11.5px;margin-top:4px;">${fmtTimeAgo(n.createdAt)}</div>
            </div>
            <span class="btn btn-sm btn-ghost">Open →</span>
          </a>`;
      }).join("")}</div>` : `<div class="empty-state"><div class="big-ico">🎉</div><strong>You're all caught up!</strong><p>No notifications right now.</p></div>`}
  `;

  document.getElementById("markAllBtn")?.addEventListener("click", () => {
    readNotifStore.markAll(list.map((n) => n.id));
    toast("All notifications marked as read", "success");
    render();
  });
  main.querySelectorAll("[data-nid]").forEach((a) => {
    a.onclick = () => readNotifStore.mark(a.getAttribute("data-nid"));
  });
}

onAuthUpdate(() => render());
render();
