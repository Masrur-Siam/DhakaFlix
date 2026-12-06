# DhakaFlix — Built-In Streaming & Download Platform

**Live Site:** https://masrur-siam.github.io/DhakaFlix/  
**GitHub Repository:** https://github.com/Masrur-Siam/DhakaFlix

A fast, lightweight Netflix-style web catalog and built-in FFmpeg media streaming engine for DhakaFlix ISP media servers (`172.16.50.7`, `172.16.50.10`, `172.16.50.12`, `172.16.50.14`), indexing **39,565+ titles** across **17 categories** with **Latest FTP Uploads** and **Famous & Blockbuster Hits** surfaced first.

---

## Key Features

- **Latest FTP Uploads & Famous Hits First:** Automatically ranks newest server uploads (`Latest FTP Uploads`) and top hits (`Famous & Blockbuster Hits`, IMDb Top 250, popular franchises & multi-season series) across the Hero Banner, home rows, and browse grid.
- **Automatic New Upload Discovery:**
  - **Live Proxy Scan (`/api/live-latest`):** Whenever the built-in Node/FFmpeg proxy is active, newly uploaded 2026 FTP movies are detected automatically on startup and prepended to **Latest FTP Uploads**.
  - **Auto-Sync to GitHub Pages (`Auto-Sync-Catalog.bat`):** Periodically runs `npm run sync` and pushes updated catalog JSONs so https://masrur-siam.github.io/DhakaFlix/ refreshes automatically.
- **Built-In FFmpeg Backend Streaming Engine (`scripts/media-proxy.mjs`):**
  - Implements resilient MKV/MP4 container demuxing (`-err_detect ignore_err`, `-fflags +genpts+discardcorrupt`), `ffprobe` track detection, and fragmented MP4 (`/api/remux`) live streaming.
  - Converts `AC3 / EAC3 / DTS / TrueHD` audio (`-af aresample=async=1:first_pts=0`) into synced stereo AAC and transcodes `HEVC (x265 10-bit)` into universal 8-bit `H.264 (yuv420p)` so Dual Audio & MKVs play right inside the browser.
- **Built-In Subtitles (No External App Needed):**
  - Streams embedded MKV subtitle tracks progressively as WebVTT (`/api/subtitle-stream`).
  - Discovers external `.srt` / `.vtt` files in the FTP folder (`/api/subtitles`).
  - **Zero-Server Online Subtitles:** Automatically fetches **Bengali, English & Hindi** subtitles directly from CORS-enabled OpenSubtitles/Cinemeta endpoints even when no PC proxy server is running.
  - Supports local `.srt`/`.vtt` upload, borderless transparent text styling, size presets (`SM / MD / LG`), and `±0.5s` sync offset.
- **Full-Screen Touch & Desktop Player:**
  - Edge-to-edge viewport (`100dvw × 100dvh`), Fullscreen (`F` / iOS `webkitEnterFullscreen`), and **Mobile Rotate Screen** (Orientation Lock + CSS 90° landscape fallback).
  - **4 Aspect Ratio / Zoom Modes (`Z` / `A`):** `Fit`, `Fill / Crop`, `16:9`, and `Stretch` plus **2-Finger Pinch-to-Zoom**.
  - **Sound, Brightness, Contrast & Night Eye Comfort**, Speed (`0.25x–2.5x`), `-10s | Play/Pause | +10s`, double-tap seek, swipe seek/volume/brightness, Screen Lock, and Auto-Play Next Episode.
  - Clear diagnostic **Buffering Reasons Notice** inside the buffering overlay so users immediately know if an issue is due to ISP Wi-Fi, HTTPS Mixed-Content settings, codec compatibility, or slow bandwidth.
- **Sharded Instant Loading & Zero Database:** Loads lightweight `home.json` first and lazy-loads category shards (`cat-*.json`) and episode buckets (`episodes-0..15.json`). Watch history, My List, and resume timestamps stay in `localStorage` with a 1-click **Clear All Cache** button.

---

## Easy Setup Guide: PC, Smart TV & Mobile

### 1. PC Setup (Windows / Mac / Linux)
- **Zero-Setup Online (PC Server Off):**
  1. Open **https://masrur-siam.github.io/DhakaFlix/** while connected to a DhakaFlix-supported ISP Wi-Fi.
  2. Click the Lock / Site Info icon in your browser address bar → **Site settings → Insecure content → Allow**, then reload once.
  3. Browse everything, enjoy automatic Bengali/English/Hindi online subtitles, and stream browser-compatible movies directly (or click **Play in Direct Tab** / **Download**).
- **Zero Chrome Settings (No Node Proxy Server):**
  - Clone/download this repository and double-click **`Start-PC-Direct.bat`** to open on `http://localhost:8080/`.
- **Full Built-In FFmpeg Mode (MKV Dual Audio + x265 10-bit Transcoding):**
  - Requires **Node.js 18+** and **FFmpeg / FFprobe** in `PATH`:
    ```bash
    git clone https://github.com/Masrur-Siam/DhakaFlix.git
    cd DhakaFlix
    npm install
    npm run dev
    ```
  - On Windows, simply double-click **`Start-DhakaFlix.bat`**. Visiting `https://masrur-siam.github.io/DhakaFlix/` on the same PC also auto-connects to the local bridge.

---

### 2. Smart TV Setup (Android TV / Google TV / Samsung / LG)
- **Option A — Same Wi-Fi via TV Browser (Best for MKV Dual Audio):**
  1. Start **`Start-DhakaFlix.bat`** on your PC.
  2. Open **Settings** on PC to copy the **Mobile/LAN URL** (e.g. `http://192.168.0.103:5173/`).
  3. Open that URL in your Smart TV browser (TV Bro, Chrome, Amazon Silk, Samsung Internet) and press Fullscreen (`F`).
- **Option B — Direct TV Browser or Cast (PC Off):**
  1. Open **`https://masrur-siam.github.io/DhakaFlix/`** in your TV browser (allow Mixed/Insecure content if prompted), or cast a Chrome tab from your PC directly to the TV.

---

### 3. Mobile Setup (Android & iPhone)
- **Same Wi-Fi (Full In-Browser Player):**
  1. Run **`Start-DhakaFlix.bat`** on your PC and copy your LAN URL from **Settings** (e.g. `http://192.168.0.103:5173/`).
  2. Open it on any mobile browser (Chrome, Safari, Firefox, Samsung Internet) for full MKV Dual Audio, subtitles, pinch-zoom, touch swipe controls, and Rotate Screen.
- **Anywhere Over Internet (Tunnel):**
  1. Install Cloudflare Tunnel once: `winget install Cloudflare.cloudflared`
  2. Run **`Start-DhakaFlix-Mobile.bat`** and open the 1-Tap link on your phone:
     ```text
     https://masrur-siam.github.io/DhakaFlix/?proxy=https://your-tunnel.trycloudflare.com
     ```
- **Online With Your Personal PC Completely OFF (All Browsers):**
  - Browse all 39,565+ titles, Latest FTP Uploads, Famous Hits & automatic Bengali/English/Hindi subtitles anytime at `https://masrur-siam.github.io/DhakaFlix/`.
  - **To make every HEVC / Dual-Audio MKV play inside mobile & PC browsers 24/7 while your own PC is OFF:** DhakaFlix servers (`172.16.50.x`) sit on private ISP IPs without CORS headers, so static GitHub Pages alone cannot intercept/transcode raw MKV streams in browser JS. Hosting `scripts/media-proxy.mjs` (+ `ffmpeg`) on an always-on **BDIX VPS** (that can reach `172.16.50.x`) or a low-power home device (Raspberry Pi / spare Android Termux + Cloudflare Tunnel) and setting **`VITE_DEFAULT_PROXY_URL`** in the GitHub Actions workflow/build makes every visitor stream every MKV directly in any browser with zero PC and zero setup.

---

## Automatic Catalog Sync (`Install-AutoSync-Task.bat` & `/api/live-latest`)

- **Real-time live discovery (`/api/live-latest` & `/api/live-episodes`):** While `media-proxy.mjs` or `npm run dev` runs, the app automatically scans the newest Movie, Korean, TV Series & Anime FTP folders on startup and every 3 minutes so newly uploaded titles appear and play immediately without rebuilding.
- **1-Click Windows Task Scheduler (`Install-AutoSync-Task.bat`):** Double-click once to register a background task (`DhakaFlixAutoSync`) that runs `npm run sync` every 3 hours and pushes new FTP uploads straight to **`https://masrur-siam.github.io/DhakaFlix/`** automatically.
- **Manual / Loop sync:** Run `npm run sync` or **`Auto-Sync-Catalog.bat`**.

---

## Backend Proxy & API Endpoints (`scripts/media-proxy.mjs` & `vite.config.ts`)

| Endpoint | Description |
| :--- | :--- |
| `GET /health` | Health check used by the frontend Auto Loopback Bridge (`{ ok: true, servers }`). |
| `GET /api/network-info` | Returns PC LAN IPv4 addresses for quick Smart TV & Mobile setup. |
| `GET /api/live-latest?since=` | Live-scans newest 2026 FTP upload folders for titles added after `home.json` build time. |
| `GET /api/probe?server=&path=` | Runs `ffprobe` (cached) for duration, video codec/bit-depth, audio tracks, and subtitle tracks. |
| `GET /api/remux?...` | Live fMP4 stream (`video/mp4`) with dual-audio track selection, quality presets, and H.264 8-bit transcoding. |
| `GET /api/subtitle-stream?...` | Progressive real-time WebVTT extraction for embedded MKV text subtitles. |
| `GET /api/subtitles?server=&dir=` | Discovers external `.srt` / `.vtt` subtitle files in the FTP folder. |
| `GET /proxy/{7\|10\|12\|14}/...` | Range-capable HTTP streaming proxy with CORS & Private Network Access headers. |

---

## GitHub Pages Deployment

`.github/workflows/deploy-pages.yml` automatically builds (`base: './'` + `import.meta.env.BASE_URL`) and publishes `./dist` to **`https://masrur-siam.github.io/DhakaFlix/`** on every push to `main`.
