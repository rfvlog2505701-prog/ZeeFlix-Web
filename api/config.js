import { checkOrigin, getWebBaseUrl, sendJson } from "./_util.js";

export default function handler(req, res) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { ok: false, error: "Method not allowed" });
  }
  if (!checkOrigin(req)) {
    return sendJson(res, 403, { ok: false, error: "Forbidden origin" });
  }

  const firebaseApiKey = (process.env.FIREBASE_WEB_API_KEY || "").trim();
  const firebaseAuthDomain = (process.env.FIREBASE_WEB_AUTH_DOMAIN || "").trim();
  const firebaseProjectId = (process.env.FIREBASE_WEB_PROJECT_ID || "").trim();
  const firebaseStorageBucket = (process.env.FIREBASE_WEB_STORAGE_BUCKET || "").trim();
  const firebaseAppId = (process.env.FIREBASE_WEB_APP_ID || "").trim();
  const firebaseDatabaseId = (process.env.FIREBASE_DATABASE_ID || "(default)").trim();

  const firebaseEnabled = Boolean(firebaseApiKey && firebaseAuthDomain && firebaseProjectId && firebaseAppId);

  return sendJson(res, 200, {
    ok: true,
    webBaseUrl: getWebBaseUrl(),
    recaptchaSiteKey: (process.env.RECAPTCHA_SITE_KEY || "").trim(),
    recaptchaEnabled: Boolean((process.env.RECAPTCHA_SECRET_KEY || "").trim() && (process.env.RECAPTCHA_SITE_KEY || "").trim()),
    firebase: firebaseEnabled
      ? {
          apiKey: firebaseApiKey,
          authDomain: firebaseAuthDomain,
          projectId: firebaseProjectId,
          storageBucket: firebaseStorageBucket,
          appId: firebaseAppId,
          databaseId: firebaseDatabaseId,
        }
      : null,
  });
}
