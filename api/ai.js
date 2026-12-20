import { checkOrigin, fetchUpstream, readJsonBody, sendJson } from "./_util.js";

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export default async function handler(req, res) {
  if (!checkOrigin(req)) {
    return sendJson(res, 403, { ok: false, error: "Forbidden origin" });
  }

  const url = new URL(req.url, "https://web.zeeflix.vercel.app");
  const action = (url.searchParams.get("action") || "chat").trim().toLowerCase();

  try {
    if (req.method === "GET" && action === "summary") {
      const videoId = (url.searchParams.get("video_id") || "").trim();
      if (!SAFE_ID_RE.test(videoId)) return sendJson(res, 400, { ok: false, error: "Invalid video id" });
      const upstream = await fetchUpstream(`/api/v1/ai/video-summary/${encodeURIComponent(videoId)}`);
      return sendJson(res, upstream.status, await upstream.json());
    }

    if (req.method === "GET" && action === "languages") {
      const upstream = await fetchUpstream("/api/v1/tts/languages");
      return sendJson(res, upstream.status, await upstream.json());
    }

    if (req.method === "POST" && action === "chat") {
      const body = await readJsonBody(req, 128 * 1024);
      const upstream = await fetchUpstream("/api/v1/ai/video-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          video_id: String(body.video_id || "").slice(0, 80),
          mode: String(body.mode || "chat").slice(0, 32),
          message: String(body.message || "").slice(0, 1500),
          title: String(body.title || "ZeeFlix").slice(0, 200),
          description: String(body.description || "").slice(0, 1500),
          recommended_titles: Array.isArray(body.recommended_titles) ? body.recommended_titles.slice(0, 10) : [],
          history: Array.isArray(body.history) ? body.history.slice(-12) : undefined,
        }),
      });
      return sendJson(res, upstream.status, await upstream.json());
    }

    if (req.method === "POST" && action === "tts") {
      const body = await readJsonBody(req, 64 * 1024);
      const upstream = await fetchUpstream("/api/v1/tts/synthesize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: String(body.text || "").slice(0, 1800),
          language: String(body.language || "bn").slice(0, 8),
          speed: Number(body.speed || 1.0),
          emotion: String(body.emotion || "neutral").slice(0, 24),
          voice_id: String(body.voice_id || "").slice(0, 64),
        }),
      });
      if (!upstream.ok) {
        const txt = await upstream.text();
        return sendJson(res, upstream.status, { ok: false, error: txt.slice(0, 200) || "TTS unavailable" });
      }
      const audioBuf = Buffer.from(await upstream.arrayBuffer());
      res.statusCode = 200;
      res.setHeader("Content-Type", upstream.headers.get("content-type") || "audio/wav");
      res.setHeader("Cache-Control", "no-store");
      return res.end(audioBuf);
    }

    return sendJson(res, 405, { ok: false, error: "Unsupported AI action or method" });
  } catch {
    return sendJson(res, 502, { ok: false, error: "AI gateway unavailable" });
  }
}
