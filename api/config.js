import { checkOrigin, getWebBaseUrl, sendJson } from "./_util.js";

export default function handler(req, res) {
  if (req.method !== "GET") {
    return sendJson(res, 405, { ok: false, error: "Method not allowed" });
  }
  if (!checkOrigin(req)) {
    return sendJson(res, 403, { ok: false, error: "Forbidden origin" });
  }

  const clean = (v) => String(v || "").trim().replace(/^["']|["']$/g, "").trim();

  const firebaseApiKey = clean(process.env.FIREBASE_WEB_API_KEY);
  const firebaseProjectId = clean(process.env.FIREBASE_WEB_PROJECT_ID);
  const firebaseAuthDomain =
    clean(process.env.FIREBASE_WEB_AUTH_DOMAIN) ||
    (firebaseProjectId ? `${firebaseProjectId}.firebaseapp.com` : "");
  const firebaseStorageBucket = clean(process.env.FIREBASE_WEB_STORAGE_BUCKET);
  const firebaseAppId = clean(process.env.FIREBASE_WEB_APP_ID);
  const firebaseDatabaseId = clean(process.env.FIREBASE_DATABASE_ID) || "(default)";

  const missingFirebaseVars = [];
  if (!firebaseApiKey) missingFirebaseVars.push("FIREBASE_WEB_API_KEY");
  if (!firebaseProjectId) missingFirebaseVars.push("FIREBASE_WEB_PROJECT_ID");

  const firebaseEnabled = Boolean(firebaseApiKey && firebaseProjectId && firebaseAuthDomain);

  return sendJson(res, 200, {
    ok: true,
    webBaseUrl: getWebBaseUrl(),
    recaptchaSiteKey: clean(process.env.RECAPTCHA_SITE_KEY),
    recaptchaEnabled: Boolean(clean(process.env.RECAPTCHA_SECRET_KEY) && clean(process.env.RECAPTCHA_SITE_KEY)),
    firebaseMissingVars: missingFirebaseVars,
    firebase: firebaseEnabled
      ? {
          apiKey: firebaseApiKey,
          authDomain: firebaseAuthDomain,
          projectId: firebaseProjectId,
          ...(firebaseStorageBucket ? { storageBucket: firebaseStorageBucket } : {}),
          ...(firebaseAppId ? { appId: firebaseAppId } : {}),
          databaseId: firebaseDatabaseId,
        }
      : null,
  });
}
