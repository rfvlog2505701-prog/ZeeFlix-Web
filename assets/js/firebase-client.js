// Real Firebase Auth & Firestore Web Client for ZeeFlix Web Hybrid v45.0
// Configured strictly via runtime config from /api/config (zero hardcoded keys).
let appInst = null;
let authInst = null;
let dbInst = null;
let authMod = null;
let fsMod = null;

let initPromise = null;
let authListenerBound = false;
let activeOnUserChange = null;

function formatFirebaseAuthError(err) {
  const code = String(err?.code || "");
  const host = typeof window !== "undefined" ? window.location.hostname : "your-domain";
  if (code === "auth/unauthorized-domain") {
    return `Domain not authorized (${host}). Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains. (${code})`;
  }
  if (code === "auth/operation-not-allowed") {
    return `Google Sign-In is disabled in Firebase Console. Enable Google under Authentication → Sign-in method. (${code})`;
  }
  if (code === "auth/invalid-api-key" || code === "auth/api-key-not-valid.-please-pass-a-valid-api-key.") {
    return `Invalid FIREBASE_WEB_API_KEY in Vercel env vars. Copy the Web App API key from Firebase Project Settings and redeploy. (${code})`;
  }
  if (code === "auth/popup-closed-by-user") {
    return "Sign-in window was closed before completing login.";
  }
  if (code === "auth/cancelled-popup-request") {
    return "Previous sign-in window was cancelled. Please try again.";
  }
  if (code === "auth/network-request-failed") {
    return `Network error during Google Sign-In. Check connection or ad-blockers. (${code})`;
  }
  if (code === "auth/internal-error") {
    return `Firebase Auth internal error. Verify Authorized domains (${host}) and Google OAuth consent screen in Firebase Console. (${code})`;
  }
  if (code) {
    return `${err?.message || "Google Sign-In failed"} (${code})`;
  }
  return err?.message || "Google Sign-In failed";
}

function shouldFallbackToRedirect(err) {
  const code = String(err?.code || "");
  return (
    code === "auth/popup-blocked" ||
    code === "auth/operation-not-supported-in-this-environment" ||
    code === "auth/web-storage-unsupported"
  );
}

export async function initFirebaseClient(firebaseConfig, onUserChange) {
  if (typeof onUserChange === "function") {
    activeOnUserChange = onUserChange;
  }
  if (authInst && dbInst && authMod && fsMod) {
    if (activeOnUserChange && authInst.currentUser !== undefined) {
      const token = authInst.currentUser
        ? await authInst.currentUser.getIdToken().catch(() => "")
        : "";
      activeOnUserChange(authInst.currentUser || null, token);
    }
    return true;
  }
  if (initPromise) return initPromise;
  if (!firebaseConfig || !firebaseConfig.apiKey || !firebaseConfig.projectId) {
    return false;
  }

  initPromise = (async () => {
    try {
      const [fbApp, fbAuth, fbFs] = await Promise.all([
        import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js"),
        import("https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js"),
      ]);
      authMod = fbAuth;
      fsMod = fbFs;

      const resolvedConfig = {
        ...firebaseConfig,
        authDomain: firebaseConfig.authDomain || `${firebaseConfig.projectId}.firebaseapp.com`,
      };
      appInst = fbApp.getApps().length ? fbApp.getApps()[0] : fbApp.initializeApp(resolvedConfig);
      authInst = fbAuth.getAuth(appInst);
      await fbAuth.setPersistence(authInst, fbAuth.browserLocalPersistence).catch(() => {});

      const dbId =
        resolvedConfig.databaseId && resolvedConfig.databaseId !== "(default)"
          ? resolvedConfig.databaseId
          : undefined;
      dbInst = dbId ? fbFs.getFirestore(appInst, dbId) : fbFs.getFirestore(appInst);

      if (!authListenerBound) {
        authListenerBound = true;
        fbAuth.onAuthStateChanged(authInst, async (user) => {
          const token = user ? await user.getIdToken().catch(() => "") : "";
          if (activeOnUserChange) activeOnUserChange(user || null, token);
        });
      }

      // Complete signInWithRedirect flow if returning from Google OAuth
      fbAuth.getRedirectResult(authInst).then(async (res) => {
        if (res?.user && activeOnUserChange) {
          const token = await res.user.getIdToken().catch(() => "");
          activeOnUserChange(res.user, token);
        }
      }).catch((err) => {
        if (typeof window !== "undefined" && err?.code) {
          window.dispatchEvent(new CustomEvent("zf-auth-error", { detail: formatFirebaseAuthError(err) }));
        }
      });

      return true;
    } catch (err) {
      initPromise = null;
      console.error("[ZeeFlix Firebase Init]", err);
      return false;
    }
  })();

  return initPromise;
}

export function isReady() {
  return Boolean(authInst && dbInst && fsMod);
}

export function getCurrentUser() {
  return authInst ? authInst.currentUser : null;
}

export async function getFreshIdToken() {
  const u = getCurrentUser();
  return u ? u.getIdToken().catch(() => "") : "";
}

export async function googleSignIn(firebaseConfig = null, missingVars = []) {
  if (!authInst || !authMod) {
    if (firebaseConfig) {
      await initFirebaseClient(firebaseConfig, activeOnUserChange);
    } else if (initPromise) {
      await initPromise;
    }
  }
  if (!authInst || !authMod) {
    const hint = Array.isArray(missingVars) && missingVars.length
      ? ` Missing Vercel env vars: ${missingVars.join(", ")}.`
      : " Check FIREBASE_WEB_API_KEY and FIREBASE_WEB_PROJECT_ID in Vercel and redeploy.";
    throw new Error(`Google Sign-In is not initialized.${hint}`);
  }

  const provider = new authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  try {
    const res = await authMod.signInWithPopup(authInst, provider);
    const token = await res.user.getIdToken();
    return { user: res.user, token, redirecting: false };
  } catch (err) {
    if (shouldFallbackToRedirect(err)) {
      await authMod.signInWithRedirect(authInst, provider);
      return { user: null, token: "", redirecting: true };
    }
    throw new Error(formatFirebaseAuthError(err));
  }
}

export async function googleSignOut() {
  if (authInst && authMod) await authMod.signOut(authInst);
}

export async function checkPremiumEntitlement(uid) {
  if (!dbInst || !uid) return false;
  try {
    const snap = await fsMod.getDoc(fsMod.doc(dbInst, "premium_entitlements", uid));
    if (!snap.exists()) return false;
    const d = snap.data() || {};
    const exp = Number(d.expiresAtMs || 0);
    return Boolean(d.isActive) && (exp === 0 || exp > Date.now());
  } catch {
    return false;
  }
}

export async function fetchUserCollections(uid) {
  const empty = { likedIds: [], watchLaterIds: [], channel: null, notifications: [], myVideos: [], myPlaylists: [] };
  if (!dbInst || !uid) return empty;
  const out = { ...empty };
  try {
    const [likedSnap, wlSnap, chSnap, notifSnap, unotifSnap, myVidSnap, myPlSnap] = await Promise.all([
      fsMod.getDocs(fsMod.collection(dbInst, "users", uid, "liked_videos")).catch(() => null),
      fsMod.getDocs(fsMod.collection(dbInst, "users", uid, "watch_later")).catch(() => null),
      fsMod.getDoc(fsMod.doc(dbInst, "channels", uid)).catch(() => null),
      fsMod.getDocs(fsMod.query(fsMod.collection(dbInst, "notifications"), fsMod.limit(30))).catch(() => null),
      fsMod.getDocs(fsMod.query(fsMod.collection(dbInst, "user_notifications"), fsMod.where("userId", "==", uid), fsMod.limit(40))).catch(() => null),
      fsMod.getDocs(fsMod.query(fsMod.collection(dbInst, "videos"), fsMod.where("ownerUid", "==", uid), fsMod.limit(120))).catch(() => null),
      fsMod.getDocs(fsMod.query(fsMod.collection(dbInst, "playlists"), fsMod.where("ownerUid", "==", uid), fsMod.limit(60))).catch(() => null),
    ]);
    if (likedSnap) out.likedIds = likedSnap.docs.map((d) => d.id);
    if (wlSnap) out.watchLaterIds = wlSnap.docs.map((d) => d.id);
    if (chSnap && chSnap.exists()) out.channel = { id: chSnap.id, ...chSnap.data() };
    const notifs = [];
    if (unotifSnap) unotifSnap.docs.forEach((d) => notifs.push({ id: d.id, personal: true, ...d.data() }));
    if (notifSnap) notifSnap.docs.forEach((d) => notifs.push({ id: d.id, personal: false, ...d.data() }));
    notifs.sort((a, b) => Number(b.createdAt?.seconds || b.createdAt || 0) - Number(a.createdAt?.seconds || a.createdAt || 0));
    out.notifications = notifs.slice(0, 50);
    if (myVidSnap) out.myVideos = myVidSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (myPlSnap) out.myPlaylists = myPlSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch {
    // partial graceful fallback
  }
  return out;
}

export async function isSubscribedToChannel(uid, channelId) {
  if (!dbInst || !uid || !channelId) return false;
  try {
    const snap = await fsMod.getDoc(fsMod.doc(dbInst, "channels", channelId, "subscribers", uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function setVideoReaction(uid, videoId, reactionType) {
  if (!dbInst || !uid) return;
  const reactRef = fsMod.doc(dbInst, "videos", videoId, "reactions", uid);
  const likeRef = fsMod.doc(dbInst, "users", uid, "liked_videos", videoId);
  await fsMod.setDoc(reactRef, { uid, type: reactionType, updatedAt: fsMod.serverTimestamp() });
  if (reactionType === "LIKE") {
    await fsMod.setDoc(likeRef, { videoId, createdAt: fsMod.serverTimestamp() });
  } else {
    await fsMod.deleteDoc(likeRef).catch(() => {});
  }
}

export async function toggleWatchLaterDoc(uid, videoId, add) {
  if (!dbInst || !uid) return;
  const ref = fsMod.doc(dbInst, "users", uid, "watch_later", videoId);
  if (add) {
    await fsMod.setDoc(ref, { videoId, createdAt: fsMod.serverTimestamp() });
  } else {
    await fsMod.deleteDoc(ref).catch(() => {});
  }
}

export async function toggleSubscribeDoc(uid, channelId, subscribe) {
  if (!dbInst || !uid || !channelId) return;
  const ref = fsMod.doc(dbInst, "channels", channelId, "subscribers", uid);
  if (subscribe) {
    await fsMod.setDoc(ref, { uid, createdAt: fsMod.serverTimestamp() });
  } else {
    await fsMod.deleteDoc(ref).catch(() => {});
  }
}

export async function addCommentDoc({ user, videoId, text, parentCommentId = "", timestampSec = 0, isPremium = false }) {
  if (!dbInst || !user) throw new Error("Sign in required");
  const ref = await fsMod.addDoc(fsMod.collection(dbInst, "videos", videoId, "comments"), {
    videoId,
    userId: user.uid,
    userName: user.displayName || "Viewer",
    userHandle: (user.email || "").split("@")[0] || "viewer",
    userAvatarUrl: user.photoURL || "",
    userIsPremium: Boolean(isPremium),
    parentCommentId: parentCommentId || "",
    timestampSec: Math.max(0, Math.floor(Number(timestampSec) || 0)),
    isPinned: false,
    isCreatorHearted: false,
    text: String(text || "").slice(0, 2000),
    likeCount: 0,
    createdAt: fsMod.serverTimestamp(),
  });
  return ref.id;
}

export async function updateCommentModeration(videoId, commentId, patch) {
  if (!dbInst) return;
  await fsMod.updateDoc(fsMod.doc(dbInst, "videos", videoId, "comments", commentId), patch);
}

export async function deleteCommentDoc(videoId, commentId) {
  if (!dbInst) return;
  await fsMod.deleteDoc(fsMod.doc(dbInst, "videos", videoId, "comments", commentId));
}

export async function createPlaylistDoc({ user, title, description, thumbnailUrl = "" }) {
  if (!dbInst || !user) throw new Error("Sign in required");
  const ref = await fsMod.addDoc(fsMod.collection(dbInst, "playlists"), {
    ownerUid: user.uid,
    channelId: user.uid,
    channelName: user.displayName || "Creator",
    channelHandle: (user.email || "").split("@")[0] || "creator",
    title: String(title || "").slice(0, 200),
    description: String(description || "").slice(0, 2000),
    thumbnailUrl: String(thumbnailUrl || ""),
    videoCount: 0,
    createdAt: fsMod.serverTimestamp(),
    updatedAt: fsMod.serverTimestamp(),
  });
  return ref.id;
}

export async function deletePlaylistDoc(playlistId) {
  if (!dbInst) return;
  await fsMod.deleteDoc(fsMod.doc(dbInst, "playlists", playlistId));
}

export async function upsertMyChannelDoc({ user, name, handle, description, logoUrl = "", bannerUrl = "" }) {
  if (!dbInst || !user) throw new Error("Sign in required");
  const ref = fsMod.doc(dbInst, "channels", user.uid);
  const existing = await fsMod.getDoc(ref);
  if (existing.exists()) {
    await fsMod.updateDoc(ref, {
      name: String(name || "").slice(0, 100),
      handle: String(handle || "").slice(0, 60),
      description: String(description || "").slice(0, 1000),
      logoUrl: String(logoUrl || ""),
      bannerUrl: String(bannerUrl || ""),
      updatedAt: fsMod.serverTimestamp(),
    });
  } else {
    await fsMod.setDoc(ref, {
      ownerUid: user.uid,
      name: String(name || user.displayName || "Creator").slice(0, 100),
      handle: String(handle || "creator").slice(0, 60),
      description: String(description || "").slice(0, 1000),
      logoUrl: String(logoUrl || user.photoURL || ""),
      bannerUrl: String(bannerUrl || ""),
      subscriberCount: 0,
      isVerified: false,
      createdAt: fsMod.serverTimestamp(),
      updatedAt: fsMod.serverTimestamp(),
    });
  }
}

export async function updateVideoOwnerDoc(videoId, patch) {
  if (!dbInst) throw new Error("Firestore not ready");
  const safePatch = { ...patch, updatedAt: fsMod.serverTimestamp() };
  if (safePatch.visibility === "private") safePatch.isPublished = false;
  if (safePatch.visibility === "public") safePatch.isPublished = true;
  await fsMod.updateDoc(fsMod.doc(dbInst, "videos", videoId), safePatch);
}

export async function deleteVideoOwnerDoc(videoId) {
  if (!dbInst) throw new Error("Firestore not ready");
  await fsMod.deleteDoc(fsMod.doc(dbInst, "videos", videoId));
}

export async function createCommunityPostDoc({ user, text, imageUrl = "", pollOptions = [] }) {
  if (!dbInst || !user) throw new Error("Sign in required");
  const opts = pollOptions.map((o) => String(o || "").trim()).filter(Boolean).slice(0, 6);
  const votes = {};
  opts.forEach((o) => { votes[o] = 0; });
  const ref = await fsMod.addDoc(fsMod.collection(dbInst, "community_posts"), {
    ownerUid: user.uid,
    channelId: user.uid,
    channelName: user.displayName || "Creator",
    channelLogoUrl: user.photoURL || "",
    text: String(text || "").slice(0, 2000),
    imageUrl: String(imageUrl || ""),
    pollOptions: opts,
    pollVotes: votes,
    likeCount: 0,
    createdAt: fsMod.serverTimestamp(),
  });
  return ref.id;
}

export async function submitReportDoc({ user, targetType, targetId, reason, details }) {
  if (!dbInst || !user) throw new Error("Sign in required");
  await fsMod.addDoc(fsMod.collection(dbInst, "reports"), {
    reporterUid: user.uid,
    targetType: String(targetType || "video"),
    targetId: String(targetId || ""),
    reason: String(reason || "Inappropriate content"),
    details: String(details || "").slice(0, 1000),
    status: "open",
    createdAt: fsMod.serverTimestamp(),
  });
}

export async function createOrJoinWatchParty({ user, roomCode, videoId = "", videoTitle = "", currentTimeSec = 0, isPlaying = true }) {
  if (!dbInst || !user) throw new Error("Sign in required");
  const ref = fsMod.doc(dbInst, "watch_parties", roomCode);
  const snap = await fsMod.getDoc(ref);
  if (snap.exists()) {
    return { roomCode, ...snap.data(), joined: true };
  }
  const payload = {
    hostUid: user.uid,
    hostName: user.displayName || "Host",
    videoId,
    videoTitle,
    positionMs: Math.floor(currentTimeSec * 1000),
    isPlaying: Boolean(isPlaying),
    updatedAt: fsMod.serverTimestamp(),
  };
  await fsMod.setDoc(ref, payload);
  return { roomCode, ...payload, joined: false };
}

export async function syncWatchPartyState(roomCode, positionSec, isPlaying, videoId, videoTitle) {
  if (!dbInst || !roomCode) return;
  const patch = {
    positionMs: Math.floor(positionSec * 1000),
    isPlaying: Boolean(isPlaying),
    updatedAt: fsMod.serverTimestamp(),
  };
  if (videoId) patch.videoId = videoId;
  if (videoTitle) patch.videoTitle = videoTitle;
  await fsMod.updateDoc(fsMod.doc(dbInst, "watch_parties", roomCode), patch).catch(() => {});
}

export function subscribeWatchParty(roomCode, cb) {
  if (!dbInst || !roomCode) return () => {};
  return fsMod.onSnapshot(fsMod.doc(dbInst, "watch_parties", roomCode), (snap) => {
    if (snap.exists()) cb({ roomCode, ...snap.data() });
  }, () => {});
}

export async function sendWatchPartyChat(roomCode, user, text) {
  if (!dbInst || !user || !roomCode) return;
  await fsMod.addDoc(fsMod.collection(dbInst, "live_chat", roomCode, "messages"), {
    userId: user.uid,
    userName: user.displayName || "Viewer",
    text: String(text || "").slice(0, 500),
    createdAt: fsMod.serverTimestamp(),
  });
}

export function subscribeWatchPartyChat(roomCode, cb) {
  if (!dbInst || !roomCode) return () => {};
  const q = fsMod.query(fsMod.collection(dbInst, "live_chat", roomCode, "messages"), fsMod.limit(60));
  return fsMod.onSnapshot(q, (snap) => {
    const msgs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    msgs.sort((a, b) => Number(a.createdAt?.seconds || 0) - Number(b.createdAt?.seconds || 0));
    cb(msgs);
  }, () => {});
}

export async function fetchFirestoreShorts(limitCount = 30) {
  if (!dbInst) {
    const [fbApp, fbFs] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js"),
    ]);
    fsMod = fbFs;
    if (!appInst) {
      appInst = fbApp.getApps().length
        ? fbApp.getApps()[0]
        : fbApp.initializeApp({ projectId: "zeeflix-ba347" });
    }
    dbInst = fbFs.getFirestore(appInst, "ai-studio-android-submit-1c116a00-2c7c-4e7e-a1d2-42206f60d5a1");
  }
  try {
    const q = fsMod.query(
      fsMod.collection(dbInst, "videos"),
      fsMod.where("isPublished", "==", true),
      fsMod.limit(limitCount * 2)
    );
    const snap = await fsMod.getDocs(q);
    const items = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((v) => Boolean(v.isShort) && v.visibility !== "private");
    return items.slice(0, limitCount);
  } catch {
    return [];
  }
}

export async function fetchFirestoreVideoByCodeOrId(codeOrId) {
  const clean = String(codeOrId || "").trim();
  if (!clean) return null;
  if (!dbInst) {
    const [fbApp, fbFs] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js"),
    ]);
    fsMod = fbFs;
    if (!appInst) {
      appInst = fbApp.getApps().length
        ? fbApp.getApps()[0]
        : fbApp.initializeApp({ projectId: "zeeflix-ba347" });
    }
    dbInst = fbFs.getFirestore(appInst, "ai-studio-android-submit-1c116a00-2c7c-4e7e-a1d2-42206f60d5a1");
  }
  try {
    // 1. Try shareCode lookup
    const q = fsMod.query(
      fsMod.collection(dbInst, "videos"),
      fsMod.where("shareCode", "==", clean),
      fsMod.limit(1)
    );
    const snap = await fsMod.getDocs(q);
    if (!snap.empty) {
      const doc = snap.docs[0];
      return { id: doc.id, ...doc.data() };
    }
    // 2. Direct document ID lookup
    const directSnap = await fsMod.getDoc(fsMod.doc(dbInst, "videos", clean));
    if (directSnap.exists()) {
      return { id: directSnap.id, ...directSnap.data() };
    }
  } catch (err) {
    console.warn("[Firestore Video Fetch]", err);
  }
  return null;
}

