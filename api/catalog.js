import { checkOrigin, fetchUpstream, sendJson } from "./_util.js";

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { ok: false, error: "Method not allowed" });
  }
  if (!checkOrigin(req)) {
    return sendJson(res, 403, { ok: false, error: "Forbidden origin" });
  }

  const url = new URL(req.url, "https://web.zeeflix.vercel.app");
  const action = (url.searchParams.get("action") || "videos").trim().toLowerCase();

  try {
    if (action === "meta") {
      const upstream = await fetchUpstream("/api/v1/public/meta");
      return sendJson(res, upstream.status, await upstream.json());
    }

    if (action === "voices") {
      const upstream = await fetchUpstream("/api/v1/voices");
      const data = await upstream.json();
      if (Array.isArray(data.items)) {
        data.items = data.items.map((item) => ({
          ...item,
          demo_url: `/api/catalog?action=voice-audio&id=${encodeURIComponent(item.id || "")}`,
        }));
      }
      return sendJson(res, upstream.status, data);
    }

    if (action === "voice-audio") {
      const id = (url.searchParams.get("id") || "").trim();
      if (!SAFE_ID_RE.test(id)) return sendJson(res, 400, { ok: false, error: "Invalid voice id" });
      const upstream = await fetchUpstream(`/api/v1/voices/${encodeURIComponent(id)}/audio`);
      if (!upstream.ok) return sendJson(res, upstream.status, { ok: false, error: "Voice demo not found" });
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.statusCode = 200;
      res.setHeader("Content-Type", upstream.headers.get("content-type") || "audio/wav");
      res.setHeader("Cache-Control", "public, max-age=3600");
      return res.end(buf);
    }

    if (action === "languages") {
      const upstream = await fetchUpstream("/api/v1/tts/languages");
      return sendJson(res, upstream.status, await upstream.json());
    }

    if (action === "video") {
      const id = (url.searchParams.get("id") || "").trim();
      if (!SAFE_ID_RE.test(id)) return sendJson(res, 400, { ok: false, error: "Invalid video identifier" });
      // Strip API key so raw stream URLs stay hidden until reCAPTCHA v3 play ticket
      const upstream = await fetchUpstream(`/api/v1/public/videos/${encodeURIComponent(id)}`, {
        headers: { "X-API-Key": "" },
      });
      const data = await upstream.json();
      if (data && data.video) {
        delete data.video.videoUrl;
        delete data.video.qualitySources;
        delete data.video.videoPartUrls;
      }
      return sendJson(res, upstream.status, data);
    }

    if (action === "related") {
      const id = (url.searchParams.get("id") || "").trim();
      if (!SAFE_ID_RE.test(id)) return sendJson(res, 400, { ok: false, error: "Invalid video identifier" });
      const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || "8"), 1), 20);
      const upstream = await fetchUpstream(`/api/v1/public/videos/${encodeURIComponent(id)}/related?limit=${limit}`);
      return sendJson(res, upstream.status, await upstream.json());
    }

    if (action === "channel") {
      const id = (url.searchParams.get("id") || "").trim();
      if (!SAFE_ID_RE.test(id)) return sendJson(res, 400, { ok: false, error: "Invalid channel id" });
      const upstream = await fetchUpstream(`/api/v1/public/channels/${encodeURIComponent(id)}`);
      return sendJson(res, upstream.status, await upstream.json());
    }

    if (action === "playlist") {
      const id = (url.searchParams.get("id") || "").trim();
      if (!SAFE_ID_RE.test(id)) return sendJson(res, 400, { ok: false, error: "Invalid playlist id" });
      const upstream = await fetchUpstream(`/api/v1/public/playlists/${encodeURIComponent(id)}`);
      return sendJson(res, upstream.status, await upstream.json());
    }

    if (action === "community") {
      const channelId = (url.searchParams.get("channel_id") || "").trim();
      if (channelId && !SAFE_ID_RE.test(channelId)) return sendJson(res, 400, { ok: false, error: "Invalid channel id" });
      const qs = new URLSearchParams({ limit: "40" });
      if (channelId) qs.set("channel_id", channelId);
      const upstream = await fetchUpstream(`/api/v1/public/community?${qs.toString()}`);
      return sendJson(res, upstream.status, await upstream.json());
    }

    if (action === "search") {
      const q = (url.searchParams.get("q") || "").trim().slice(0, 120);
      const tag = (url.searchParams.get("tag") || "").trim().slice(0, 64);
      const qs = new URLSearchParams({ q, limit: "40" });
      if (tag) qs.set("tag", tag);
      const upstream = await fetchUpstream(`/api/v1/public/search?${qs.toString()}`);
      return sendJson(res, upstream.status, await upstream.json());
    }

    if (action === "comments") {
      const id = (url.searchParams.get("id") || "").trim();
      if (!SAFE_ID_RE.test(id)) return sendJson(res, 400, { ok: false, error: "Invalid video identifier" });
      const sort = url.searchParams.get("sort") === "newest" ? "newest" : "top";
      const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || "80"), 1), 100);
      const upstream = await fetchUpstream(`/api/v1/public/videos/${encodeURIComponent(id)}/comments?limit=${limit}&sort=${sort}`);
      return sendJson(res, upstream.status, await upstream.json());
    }

    if (action === "stats") {
      const upstream = await fetchUpstream("/api/v1/public/stats");
      return sendJson(res, upstream.status, await upstream.json());
    }

    if (action === "watch-parties") {
      const upstream = await fetchUpstream("/api/v1/public/watch-parties?limit=24");
      return sendJson(res, upstream.status, await upstream.json());
    }

    // Default: paginated public videos (default limit = 3 for fast YouTube-style feed)
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || "3"), 1), 24);
    const offset = Math.max(Number(url.searchParams.get("offset") || "0"), 0);
    const category = (url.searchParams.get("category") || "").trim().slice(0, 64);
    const isShort = (url.searchParams.get("is_short") || "").trim();
    const trending = url.searchParams.get("trending") === "true";
    const q = (url.searchParams.get("q") || "").trim().slice(0, 120);

    const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (category) qs.set("category", category);
    if (isShort === "true" || isShort === "false") qs.set("is_short", isShort);
    if (trending) qs.set("trending", "true");
    if (q) qs.set("q", q);

    const upstream = await fetchUpstream(`/api/v1/public/videos?${qs.toString()}`);
    return sendJson(res, upstream.status, await upstream.json());
  } catch {
    return sendJson(res, 502, { ok: false, error: "Catalog service unavailable" });
  }
}
