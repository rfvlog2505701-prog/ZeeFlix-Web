import {
  checkOrigin,
  fetchUpstream,
  getWebBaseUrl,
  isSafeMediaUrl,
  parseCookies,
  readJsonBody,
  sendJson,
  setSignedSessionCookie,
  signTicket,
  verifyRecaptchaV3,
  verifyTicket,
} from "./_util.js";

function pickQualityUrl(video, requestedQuality) {
  const qs = video && typeof video.qualitySources === "object" && video.qualitySources ? video.qualitySources : {};
  const keys = Object.keys(qs);
  if (requestedQuality && qs[requestedQuality] && isSafeMediaUrl(qs[requestedQuality])) {
    return { quality: requestedQuality, url: qs[requestedQuality] };
  }
  const preferredOrder = ["1440p", "1080p", "720p", "360p", "Original"];
  for (const label of preferredOrder) {
    if (qs[label] && isSafeMediaUrl(qs[label])) {
      return { quality: label, url: qs[label] };
    }
  }
  for (const k of keys) {
    if (isSafeMediaUrl(qs[k])) return { quality: k, url: qs[k] };
  }
  if (video && isSafeMediaUrl(video.videoUrl)) {
    return { quality: "Original", url: video.videoUrl };
  }
  return null;
}

export default async function handler(req, res) {
  if (!checkOrigin(req)) {
    return sendJson(res, 403, { ok: false, error: "Forbidden origin" });
  }

  if (req.method === "POST") {
    let body = {};
    try {
      body = await readJsonBody(req);
    } catch {
      return sendJson(res, 400, { ok: false, error: "Invalid request body" });
    }

    const mode = body.mode === "download" ? "download" : "play";
    const expectedAction = mode === "download" ? "download_video" : "play_video";
    const recaptcha = await verifyRecaptchaV3(body.recaptchaToken, expectedAction);
    if (!recaptcha.ok) {
      return sendJson(res, 403, { ok: false, error: recaptcha.error || "Verification failed" });
    }

    const videoId = String(body.videoId || "").trim();
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(videoId)) {
      return sendJson(res, 400, { ok: false, error: "Invalid video id" });
    }
    const requestedQuality = String(body.quality || "").trim();

    try {
      const upstream = await fetchUpstream(`/api/v1/public/videos/${encodeURIComponent(videoId)}`);
      if (!upstream.ok) {
        return sendJson(res, upstream.status, { ok: false, error: "Video not available" });
      }
      const data = await upstream.json();
      const video = data.video;
      if (!video) {
        return sendJson(res, 404, { ok: false, error: "Video not found" });
      }

      const rawSources = video.qualitySources && typeof video.qualitySources === "object" ? video.qualitySources : {};
      const availableQualities = Object.keys(rawSources).filter((q) => isSafeMediaUrl(rawSources[q]));
      const chosen = pickQualityUrl(video, requestedQuality);
      if (!chosen) {
        return sendJson(res, 404, { ok: false, error: "No playable stream available yet" });
      }

      const ttl = mode === "download" ? 180 : 1800;
      const ticket = signTicket(
        {
          m: mode,
          v: video.id,
          q: chosen.quality,
          u: chosen.url,
          t: String(video.title || "zeeflix-video").slice(0, 80),
        },
        ttl
      );

      setSignedSessionCookie(res, "zf_media_sess", signTicket({ v: video.id, m: mode }, ttl), ttl);

      const safeFilename =
        String(video.title || "zeeflix-video")
          .replace(/[^a-zA-Z0-9_-]+/g, "_")
          .slice(0, 48) || "zeeflix_video";

      return sendJson(res, 200, {
        ok: true,
        mode,
        selectedQuality: chosen.quality,
        availableQualities: availableQualities.length ? availableQualities : [chosen.quality],
        streamUrl: `/api/media?ticket=${encodeURIComponent(ticket)}`,
        downloadFilename: `${safeFilename}_${chosen.quality}.mp4`,
      });
    } catch {
      return sendJson(res, 502, { ok: false, error: "Media gateway unavailable" });
    }
  }

  if (req.method === "GET") {
    const url = new URL(req.url, getWebBaseUrl());
    const ticketRaw = (url.searchParams.get("ticket") || "").trim();
    const ticket = verifyTicket(ticketRaw);
    if (!ticket || !isSafeMediaUrl(ticket.u)) {
      return sendJson(res, 403, { ok: false, error: "Invalid or expired media ticket" });
    }

    const cookies = parseCookies(req);
    const sess = verifyTicket(cookies.zf_media_sess || "");
    if (!sess || sess.v !== ticket.v) {
      return sendJson(res, 403, { ok: false, error: "Missing or expired media session" });
    }

    try {
      const forwardHeaders = {};
      if (req.headers.range) {
        forwardHeaders.Range = String(req.headers.range);
      }
      const upstream = await fetch(ticket.u, { headers: forwardHeaders });
      if (!upstream.ok && upstream.status !== 206) {
        return sendJson(res, upstream.status, { ok: false, error: "Upstream stream error" });
      }
      res.statusCode = upstream.status;
      res.setHeader("Content-Type", upstream.headers.get("content-type") || "video/mp4");
      const contentLen = upstream.headers.get("content-length");
      if (contentLen) res.setHeader("Content-Length", contentLen);
      const contentRange = upstream.headers.get("content-range");
      if (contentRange) res.setHeader("Content-Range", contentRange);
      res.setHeader("Accept-Ranges", upstream.headers.get("accept-ranges") || "bytes");
      res.setHeader("Cache-Control", "private, no-store");

      if (ticket.m === "download") {
        const cleanName = String(ticket.t || "zeeflix_video").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 48);
        res.setHeader("Content-Disposition", `attachment; filename="${cleanName}_${ticket.q || "hd"}.mp4"`);
      }

      if (!upstream.body) {
        return res.end();
      }
      const reader = upstream.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
      return res.end();
    } catch {
      if (!res.headersSent) {
        return sendJson(res, 502, { ok: false, error: "Stream proxy failed" });
      }
      return res.end();
    }
  }

  return sendJson(res, 405, { ok: false, error: "Method not allowed" });
}
