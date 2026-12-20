import {
  assertSafeUpstreamUrl,
  checkOrigin,
  fetchUpstream,
  getConverterConfig,
  readJsonBody,
  sendJson,
  verifyRecaptchaV3,
} from "./_util.js";

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return sendJson(res, 405, { ok: false, error: "Method not allowed" });
  }
  if (!checkOrigin(req)) {
    return sendJson(res, 403, { ok: false, error: "Forbidden origin" });
  }

  const url = new URL(req.url, "https://web.zeeflix.vercel.app");
  const action = (url.searchParams.get("action") || "upload").trim().toLowerCase();

  try {
    // AI Video Chat proxy (uses server-side CONVERTER_API_KEY)
    if (action === "ai-chat") {
      const body = await readJsonBody(req);
      const upstream = await fetchUpstream("/api/v1/ai/video-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          video_id: String(body.video_id || "").slice(0, 80),
          mode: String(body.mode || "chat").slice(0, 24),
          message: String(body.message || "").slice(0, 1000),
          title: String(body.title || "Video").slice(0, 200),
          description: String(body.description || "").slice(0, 1200),
          recommended_titles: Array.isArray(body.recommended_titles) ? body.recommended_titles.slice(0, 8) : [],
          history: Array.isArray(body.history) ? body.history.slice(-10) : undefined,
        }),
      });
      const data = await upstream.json();
      return sendJson(res, upstream.status, data);
    }

    // TTS Narrator Synthesis proxy (Listen / Stop button on AI replies)
    if (action === "tts") {
      const body = await readJsonBody(req);
      const upstream = await fetchUpstream("/api/v1/tts/synthesize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: String(body.text || "").slice(0, 1500),
          language: String(body.language || "bn").slice(0, 8),
          speed: Number(body.speed || 1.0),
          emotion: String(body.emotion || "neutral").slice(0, 24),
          voice_id: String(body.voice_id || "").slice(0, 64),
        }),
      });
      if (!upstream.ok) {
        const txt = await upstream.text();
        return sendJson(res, upstream.status, { ok: false, error: txt.slice(0, 200) || "TTS failed" });
      }
      const audioBuf = Buffer.from(await upstream.arrayBuffer());
      res.statusCode = 200;
      res.setHeader("Content-Type", upstream.headers.get("content-type") || "audio/wav");
      res.setHeader("Cache-Control", "no-store");
      return res.end(audioBuf);
    }

    // Video Upload proxy (strictly gated by Google reCAPTCHA v3 "upload_video" + Firebase Bearer auth)
    const recaptchaToken = String(req.headers["x-recaptcha-token"] || "").trim();
    const recaptcha = await verifyRecaptchaV3(recaptchaToken, "upload_video");
    if (!recaptcha.ok) {
      return sendJson(res, 403, { ok: false, error: recaptcha.error || "Upload verification failed" });
    }

    const authHeader = String(req.headers.authorization || "").trim();
    if (!authHeader.startsWith("Bearer ") || authHeader.length < 24) {
      return sendJson(res, 401, { ok: false, error: "Please sign in with Google to upload videos" });
    }

    const { baseUrl, apiKey } = getConverterConfig();
    const safeBase = assertSafeUpstreamUrl(baseUrl);
    const contentType = String(req.headers["content-type"] || "");
    if (!contentType.includes("multipart/form-data")) {
      return sendJson(res, 400, { ok: false, error: "Expected multipart/form-data upload" });
    }

    const upstream = await fetch(`${safeBase}/api/v1/jobs`, {
      method: "POST",
      headers: {
        "Content-Type": contentType,
        "X-API-Key": apiKey,
        Authorization: authHeader,
      },
      body: req,
      duplex: "half",
    });
    const text = await upstream.text();
    res.statusCode = upstream.status;
    res.setHeader("Content-Type", upstream.headers.get("content-type") || "application/json");
    res.setHeader("Cache-Control", "no-store");
    return res.end(text);
  } catch {
    return sendJson(res, 502, { ok: false, error: "Upload/AI gateway unavailable" });
  }
}
