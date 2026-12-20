# ZeeFlix Web Hybrid v45.0

Full multi-page hybrid streaming web app connected to **Firebase Auth + Firestore** and **ZeeFlix Cloud Converter Server v45.0** via secure **Vercel Serverless API Proxies** (`/api/*`).

## Pages (18 Dedicated Routes)
- `index.html` / `home.html` — Home feed (3-video lazy load + infinite scroll, categories, Continue Watching, Shorts & Series shelves)
- `watch.html` (`/video/:code`) — Adaptive 360p–2K (1440p) player with reCAPTCHA v3 play/download tickets, chapters, speed, PiP, theater, reactions, subscribe, Watch Party, AI modal, related videos & comments preview
- `shorts.html` — Vertical Shorts reel with keyboard arrows, play, like, share, comments & full-video link
- `comment.html` — Full Comments & Replies hub (Top/Newest sort, nested replies, timestamps, pin, creator heart, delete, report)
- `upload.html` — 3-tab Upload Studio (Video, Short, Status/Poll) with Narrator Voice Bank picker, demo play/stop, PRO lock & reCAPTCHA v3 upload gating
- `status.html` — Creator Status feed, interactive community polls & live server pulse
- `search.html` — Typo-tolerant fuzzy search across videos, shorts, channels & playlists with voice search
- `trending.html` — Trending videos, Shorts & live platform KPIs
- `channel.html` (`/c/:id`) — Channel banner, subscribe, Videos/Shorts/Playlists/Status/About tabs
- `playlists.html` (`/p/:id`) — Library, custom playlists, Watch Queue, Watch Later, Liked count & Downloads log
- `history.html` — Watch history with resume timestamps, search, pause toggle & clear
- `notifications.html` — Notifications inbox with unread badge & mark-all-read
- `watch-party.html` — Synced Watch Party lobby, host controls & Firestore live chat
- `ai.html` — AI Assistant & Dubbing Companion (Groq AI summary/chat/recommendations + TTS Listen/Stop)
- `analytics.html` — Creator Analytics bar chart, edit/delete uploads & share URLs
- `profile.html` — Google Sign-In, Premium status & channel profile editor
- `settings.html` — Appearance (4 themes), Playback quality, AI narration defaults, Privacy (Kids/Incognito/Pause History), Local Data & About (**NO 4-digit App Lock PIN on web**)

## Architecture
- `assets/css/` — `base.css`, `layout.css`, `components.css`, `pages.css`
- `assets/js/` — `core.js`, `firebase-client.js`, `nav.js`, `cards.js`, `pages/*.js`
- `api/` — `_util.js`, `config.js`, `catalog.js`, `media.js`, `upload.js`, `ai.js`

## Environment Variables (Vercel Project Settings)
Copy `.env.example` into Vercel Environment Variables (never commit real secrets):
- `CONVERTER_API_URL`
- `CONVERTER_API_KEY`
- `WEB_APP_BASE_URL` (default `https://web.zeeflix.vercel.app`)
- `RECAPTCHA_SITE_KEY`
- `RECAPTCHA_SECRET_KEY`
- `RECAPTCHA_MIN_SCORE` (default `0.5`)
- `COOKIE_SECRET` (random 32+ char secret)
- `ALLOWED_ORIGINS` (default `https://web.zeeflix.vercel.app`)
- `FIREBASE_WEB_API_KEY`
- `FIREBASE_WEB_AUTH_DOMAIN`
- `FIREBASE_WEB_PROJECT_ID`
- `FIREBASE_WEB_STORAGE_BUCKET`
- `FIREBASE_WEB_APP_ID`
- `FIREBASE_DATABASE_ID`
