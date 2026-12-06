# DhakaFlix — Netflix-Style Stream & Download Platform

A fast, lightweight, Netflix-style React + TypeScript + Tailwind web app and Node/FFmpeg streaming engine for DhakaFlix ISP media servers (`172.16.50.7`, `172.16.50.10`, `172.16.50.12`, `172.16.50.14`), indexing **39,554+ titles** (**33,864 movies** and **5,690 series** across **17 categories**).

---

## Key Features

- **Sharded Fast Loading (Zero Database):** Initial load fetches only the lightweight `home.json` index, lazy-loading category shards (`cat-*.json`) and episode buckets (`episodes-0..15.json`) on demand. Watch history, resume timestamps, My List bookmarks, and watched markers live purely in browser `localStorage`, with a one-click **Clear All Cache & Browser Data** option in Settings.
- **Universal MKV & Dual-Audio Browser Playback:** Live `ffprobe` track detection and on-the-fly fragmented MP4 (`/api/remux`) streaming convert MKV containers and `AC3 / EAC3 / DTS / TrueHD` audio into browser-compatible AAC, letting you switch audio tracks (`Hindi`, `English`, `Bengali`, etc.) inside any browser.
- **Mobile & HEVC 10-bit Black-Video Fix:** Automatically detects `HEVC (Main 10 / yuv420p10le)` or unsupported video codecs (as well as runtime zero-dimension black frames) and transcodes on-the-fly to universal 8-bit H.264 (`libx264 -profile:v main -pix_fmt yuv420p`), plus a manual **Fix Black Video (Mobile H.264)** toggle in Quality settings.
- **Live Embedded, Online & External Subtitles:** Streams embedded MKV subtitle tracks progressively as WebVTT (`/api/subtitle-stream`), automatically discovers `.srt` / `.vtt` files in the FTP folder (`/api/subtitles`), and fetches **zero-server online subtitles** (Bengali, English, Hindi via CORS-enabled OpenSubtitles + Cinemeta) even when no PC proxy server is running—plus local `.srt`/`.vtt` upload, borderless transparent rendering, size presets (`SM / MD / LG`), and sync adjustment (`±0.5s`).
- **Netflix-Style Mobile & Desktop Player:**
  - Edge-to-edge full viewport (`100dvw × 100dvh`) with background scroll lock and Fullscreen toggle.
  - **Mobile Rotate Screen** button (native Orientation Lock with automatic 90° CSS landscape fallback for iOS/mobile browsers).
  - Clean centered `-10s | Play/Pause | +10s` controls, non-blocking YouTube-style buffered/played seekbar, adaptive quality presets (`Auto`, `720p`, `480p`, `360p`), speed control (`0.5x–2x`), Stretch/Fit toggle, `+85s` Skip Intro, Screen Lock, and Auto-Play Next Episode.
  - **Touch Gestures:** Double-tap left/right to seek `±10s`, horizontal swipe to scrub, vertical swipe on left/right halves to adjust Brightness and Volume.
  - **Desktop Shortcuts:** `Space` / `K` play-pause, `F` fullscreen, `M` mute, `←` / `→` seek ±10s, `↑` / `↓` volume, `/` search.

---

## Why HTTP / Mixed-Content Blocking Happens on Vercel (and How to Bypass It)

DhakaFlix servers (`172.16.50.7 / .10 / .12 / .14`) run on **private RFC 1918 IP addresses** over plain **HTTP** inside your ISP network:

1. **Cloud hosts cannot reach private IPs:** Public serverless platforms like **Vercel, Netlify, or Cloudflare Pages** run on external cloud servers, so their backend cannot connect to `172.16.50.x`.
2. **HTTPS Mixed Content blocking:** Because Vercel/Netlify serve pages over `https://`, browsers block or auto-upgrade `http://172.16.50.x` requests unless routed through a local or HTTPS tunnel proxy.
3. **Browser MKV codec limits:** Even without HTTPS blocking, browsers cannot natively decode `HEVC Main 10` or `AC3/DTS` inside `.mkv` files without the local FFmpeg proxy.

Below are the zero-browser-settings ways to run smoothly on **PC** and **Mobile**.

---

## Running on PC (With or Without a Server)

### Option A: Zero-Server Mode on PC (`Start-PC-Direct.bat`)
No Node.js proxy or FFmpeg server needed at runtime. Double-click **`Start-PC-Direct.bat`** (uses Windows' built-in PowerShell HTTP server on `http://localhost:8080/`).
- Because it serves over plain `http://`, browsers do **not** block `172.16.50.x` posters or direct H.264/MP4 streams.
- The frontend auto-detects that no Node `/health` proxy is active and connects directly to `172.16.50.x` (use **Open in VLC** / **Direct Tab** for unsupported HEVC/AC3 MKV codecs).

### Option B: Vercel 24/7 Even When Your Server PC is OFF
All **39,554+ movies & series**, Search, My List, and Watch History run 100% from static CDN JSON files on Vercel even when your PC is completely turned off:
- **On PC Browser (No Server Needed):** Click the address-bar icon → **Site settings → Insecure content → Allow** once, then reload to load posters and browser-compatible streams straight from `172.16.50.x`. Use **Play in Direct Tab** or **Open in VLC Player** for HEVC/AC3 MKVs.
- **On Android / iOS (PC Off):** Tap **MX Player** or **Open in VLC Player** inside any movie/series detail card to stream MKV & dual-audio tracks directly over ISP Wi-Fi.
- Look for the in-app **Setup Guide** button (header & footer) and embedded **GitHub Repository** links (`https://github.com/Masrur-Siam/DhakaFlix`) for interactive instructions right inside the website.

### Option C: Full FFmpeg Engine (`Start-DhakaFlix.bat` / `npm run dev`)
Double-click **`Start-DhakaFlix.bat`** (or run `npm run dev`).
- Opens `http://localhost:5173/` automatically with full FFmpeg MKV Dual Audio switching, progressive WebVTT subtitle extraction, and mobile/PC H.264 transcoding.
- Also enables the **Auto Loopback Bridge** on port `8787`/`5173` (`Access-Control-Allow-Private-Network: true`), so visiting your Vercel HTTPS site on the same PC auto-connects with zero browser settings *(click Allow if Chrome prompts for Local Network Access the first time)*.

---

## Running on Mobile (Android & iOS)

Choose whichever setup fits your situation best:

### Method 1: Same Home Wi-Fi (Full In-Browser Player with FFmpeg)
1. Start the server on your PC using **`Start-DhakaFlix.bat`** or `npm run dev`.
2. Check the PC LAN URL (shown in the terminal as `Network: http://<YOUR-PC-IP>:5173/`, or open **Settings** on PC to copy the **Mobile Same Wi-Fi Link**).
3. Open `http://<YOUR-PC-IP>:5173/` on your phone browser.
4. Everything plays inside the mobile browser over HTTP—zero mixed-content blocking, full MKV Dual Audio, embedded subtitles, automatic mobile H.264 transcoding, and Rotate Screen button.

### Method 2: Use the Vercel Site on Mobile Anywhere (Wi-Fi or Mobile Data)
Use a free **Cloudflare Quick Tunnel** on your home PC so your Vercel `https://` site talks to an `https://` tunnel:
1. Install `cloudflared` once on Windows PC:
   ```powershell
   winget install Cloudflare.cloudflared
   ```
2. Double-click **`Start-DhakaFlix-Mobile.bat`** (or run `npm run proxy` + `cloudflared tunnel --url http://localhost:8787`).
3. Copy the generated `https://xxxx.trycloudflare.com` URL and either:
   - Paste it in **Settings → Remote / HTTPS Tunnel Proxy**, and tap **Copy** on the **1-Tap Mobile Share Link**, or
   - Open your Vercel URL directly with `?proxy=`:
     ```text
     https://your-vercel-app.vercel.app/?proxy=https://xxxx.trycloudflare.com
     ```
   Opening that `?proxy=` link automatically saves the proxy URL on your phone with zero typing.

### Method 3: On Home Wi-Fi Without Running a PC
If your PC is turned off and your phone is connected directly to your DhakaFlix ISP Wi-Fi:
- Open any movie or series detail modal on Vercel and tap **MX Player** (Android) or **Open in VLC Player** (Android/iOS). External native players connect directly to `http://172.16.50.x` over your ISP LAN with hardware MKV, Dual Audio, and subtitle support.

---

## Prerequisites & Commands

- **Node.js** 18+
- **FFmpeg & FFprobe** installed in system `PATH` (for MKV Dual Audio, live WebVTT subtitles, and H.264 mobile transcoding)

```bash
# Install dependencies
npm install

# Run full app + integrated local media/FFmpeg proxy (ports 5173)
npm run dev

# Run standalone media/FFmpeg proxy only (port 8787, for Vercel bridge / Cloudflare Tunnel)
npm run proxy

# Production build (TypeScript check + Vite bundle -> dist/)
npm run build

# Re-crawl DhakaFlix HTTP servers to update public/data/ catalog JSONs
npm run sync
```

---

## Proxy & API Endpoints (`scripts/media-proxy.mjs` & `vite.config.ts`)

| Endpoint | Description |
| :--- | :--- |
| `GET /health` | Health check used by the frontend Auto Loopback Bridge (`{ ok: true, servers }`). |
| `GET /api/network-info` | Returns non-internal IPv4 LAN addresses for easy mobile Wi-Fi access. |
| `GET /api/probe?server=&path=` | Runs `ffprobe` (cached) to detect duration, video codec/profile/pixel-format, audio tracks, and embedded subtitle tracks. |
| `GET /api/remux?...` | Live fragmented MP4 stream (`video/mp4`) with track selection, quality scaling (`720p/480p/360p`), and optional H.264 8-bit transcoding (`vtranscode=1`). |
| `GET /api/subtitle-stream?...` | Streams embedded text subtitles (`subrip/ass/webvtt`) progressively in real time as WebVTT. |
| `GET /api/subtitles?server=&dir=` | Discovers external `.srt` / `.vtt` subtitle files in the media directory. |
| `GET /proxy/{7\|10\|12\|14}/...` | Range-capable HTTP streaming proxy with CORS & Private Network Access headers. |

---

## Deploying to Vercel

1. Push this repository to GitHub.
2. Import the project in **Vercel** (`Framework Preset: Vite`, Build Command: `npm run build`, Output Directory: `dist`).
3. SPA routing is pre-configured via `vercel.json`.
4. To stream MKVs and private HTTP assets cleanly on Vercel, connect via the PC Auto-Bridge (`Start-DhakaFlix.bat`), a Cloudflare Tunnel (`Start-DhakaFlix-Mobile.bat`), or external VLC/MX Player links.

## Deploying to GitHub Pages (`masrur-siam.github.io/DhakaFlix`)

1. This repo includes `.github/workflows/deploy-pages.yml` and relative asset paths (`base: './'` + `import.meta.env.BASE_URL`).
2. On GitHub, open **Repository Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. Every push to `main` automatically builds and publishes to `https://masrur-siam.github.io/DhakaFlix/`.
