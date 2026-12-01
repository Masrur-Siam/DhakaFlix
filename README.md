# DhakaFlix — Stream & Download

A Netflix-style web catalog, player, and downloader for DhakaFlix local FTP/HTTP media servers (`172.16.50.7`, `172.16.50.10`, `172.16.50.12`, `172.16.50.14`).

## Features

- **39,554+ Movies & Series** across 17 categories (English, English 1080p, Hindi, South Indian, South Hindi Dubbed, Kolkata Bangla, Animation, Foreign, IMDb Top 250, 3D, TV & Web Series, Korean Series, Anime & Cartoons, Documentaries, Awards & TV Shows, WWE & AEW).
- **FTP Poster Thumbnails** pulled directly from each folder (`a_AL_.jpg`, `a_VL_.jpg`, etc.).
- **Zero Database**: Watch history, resume timestamps, My List bookmarks, and watched checkmarks are stored purely in browser storage (`localStorage`).
- **Permanent Cache Clear**: Settings includes a one-click permanent cache & storage wipe for this browser.
- **Mobile & PC Friendly**: Responsive Netflix-style carousels, filterable grid, bottom mobile nav, keyboard shortcuts (`/` search, `Space` play/pause, `F` fullscreen, `←`/`→` seek), and VLC / MX Player / direct download support.

## Local Development

```bash
npm install
npm run dev
```

Open `http://localhost:5173` on your PC, or `http://<YOUR_PC_LAN_IP>:5173` on your phone (on the same Wi-Fi).

## Re-syncing the FTP Catalog

Whenever new movies or series are added to DhakaFlix, run:

```bash
npm run sync
```

## Deploying to Vercel

1. Push this repository to GitHub.
2. Import the repository in Vercel (Vite preset, `npm run build`, output `dist`).
3. Note: Because DhakaFlix media servers are `http://172.16.50.x` (HTTP on your ISP LAN), when visiting the `https://` Vercel site from your ISP network, allow **Insecure content** in your browser's Site Settings for thumbnails and in-browser playback—or use the built-in Download / VLC / MX Player buttons.
