import crypto from "node:crypto";

let fallbackCookieSecret = null;

function getCookieSecret() {
  const envSecret = (process.env.COOKIE_SECRET || "").trim();
  if (envSecret.length >= 16) return envSecret;
  if (!fallbackCookieSecret) {
    fallbackCookieSecret = crypto.randomBytes(32).toString("hex");
  }
  return fallbackCookieSecret;
}

export function getWebBaseUrl() {
  return (process.env.WEB_APP_BASE_URL || "https://web.zeeflix.vercel.app").replace(/\/+$/, "");
}

export function getConverterConfig() {
  const rawBase = (process.env.CONVERTER_API_URL || "").trim().replace(/\/+$/, "");
  const apiKey = (process.env.CONVERTER_API_KEY || "").trim();
  return { baseUrl: rawBase, apiKey };
}

function isPrivateHost(hostname) {
  const h = (hostname || "").toLowerCase();
  if (!h) return true;
  if (h === "localhost" || h === "0.0.0.0" || h === "::1" || h.endsWith(".local") || h.endsWith(".internal")) {
    return true;
  }
  if (/^127\./.test(h) || /^10\./.test(h) || /^169\.254\./.test(h) || /^192\.168\./.test(h)) {
    return true;
  }
  const m172 = h.match(/^172\.(\d{1,3})\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function assertSafeUpstreamUrl(rawUrl) {
  if (!rawUrl) {
    throw new Error("CONVERTER_API_URL is not configured");
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid upstream URL");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Upstream URL must use HTTPS");
  }
  if (isPrivateHost(parsed.hostname)) {
    throw new Error("Blocked private upstream host");
  }
  return parsed.origin + parsed.pathname.replace(/\/+$/, "");
}

export function isSafeMediaUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    if (isPrivateHost(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

export function checkOrigin(req) {
  const origin = req.headers.origin || "";
  if (!origin) return true; // Same-origin navigations or direct requests without Origin header
  let originHost = "";
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  const reqHost = (req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim().toLowerCase();
  if (reqHost && originHost === reqHost) return true;

  const allowedRaw = (process.env.ALLOWED_ORIGINS || getWebBaseUrl())
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const item of allowedRaw) {
    try {
      if (new URL(item).host.toLowerCase() === originHost) return true;
    } catch {
      if (item.toLowerCase() === originHost) return true;
    }
  }
  return originHost.endsWith(".vercel.app");
}

export function signTicket(payload, ttlSeconds = 300) {
  const data = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    jti: crypto.randomBytes(12).toString("base64url"),
  };
  const body = Buffer.from(JSON.stringify(data), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getCookieSecret()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyTicket(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac("sha256", getCookieSecret()).update(body).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!parsed || typeof parsed.exp !== "number" || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(req) {
  const raw = req.headers.cookie || "";
  const out = {};
  for (const pair of raw.split(";")) {
    const idx = pair.indexOf("=");
    if (idx <= 0) continue;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

export function setSignedSessionCookie(res, name, value, maxAgeSeconds = 300) {
  const cookie = `${name}=${encodeURIComponent(value)}; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=${maxAgeSeconds}`;
  const prev = res.getHeader("Set-Cookie");
  if (!prev) {
    res.setHeader("Set-Cookie", [cookie]);
  } else if (Array.isArray(prev)) {
    res.setHeader("Set-Cookie", [...prev, cookie]);
  } else {
    res.setHeader("Set-Cookie", [String(prev), cookie]);
  }
}

export function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(data));
}

export async function readJsonBody(req, maxBytes = 64 * 1024) {
  if (req.body && typeof req.body === "object") return req.body;
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on("error", reject);
  });
}

export async function verifyRecaptchaV3(token, expectedAction) {
  const secret = (process.env.RECAPTCHA_SECRET_KEY || "").trim();
  if (!secret) {
    return { ok: true, skipped: true, score: 1 };
  }
  const cleanToken = String(token || "").trim();
  if (!cleanToken) {
    return { ok: false, error: "reCAPTCHA verification token is required" };
  }
  const minScore = Number(process.env.RECAPTCHA_MIN_SCORE || "0.5");
  const threshold = Number.isFinite(minScore) ? Math.min(Math.max(minScore, 0.1), 0.95) : 0.5;
  try {
    const body = new URLSearchParams({ secret, response: cleanToken });
    const resp = await fetch("https://www.google.com/recaptcha/api/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });
    const json = await resp.json();
    if (!json.success) {
      return { ok: false, error: "reCAPTCHA verification failed" };
    }
    if (expectedAction && json.action && json.action !== expectedAction) {
      return { ok: false, error: "reCAPTCHA action mismatch" };
    }
    const score = typeof json.score === "number" ? json.score : 0;
    if (score < threshold) {
      return { ok: false, error: "Suspicious activity detected. Please try again." };
    }
    return { ok: true, score };
  } catch {
    return { ok: false, error: "Could not verify reCAPTCHA" };
  }
}

export async function fetchUpstream(pathAndQuery, init = {}) {
  const { baseUrl, apiKey } = getConverterConfig();
  const safeBase = assertSafeUpstreamUrl(baseUrl);
  const safePath = String(pathAndQuery || "").startsWith("/") ? pathAndQuery : `/${pathAndQuery}`;
  const target = `${safeBase}${safePath}`;
  const headers = new Headers(init.headers || {});
  if (apiKey && !headers.has("X-API-Key")) {
    headers.set("X-API-Key", apiKey);
  }
  return fetch(target, { ...init, headers });
}
