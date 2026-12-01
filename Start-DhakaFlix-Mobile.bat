@echo off
title DhakaFlix Mobile Cloudflare Tunnel
cd /d "%~dp0"
where cloudflared >nul 2>&1
if errorlevel 1 (
  echo ====================================================================
  echo   cloudflared is not installed yet.
  echo   Install it once by running:
  echo     winget install Cloudflare.cloudflared
  echo   Then double-click this file again!
  echo ====================================================================
  pause
  exit /b 1
)
echo ====================================================================
echo   Starting DhakaFlix Media Proxy (8787) + Cloudflare HTTPS Tunnel...
echo   1. Copy the https://....trycloudflare.com URL printed below.
echo   2. Open your Vercel site and paste it in Settings -> Tunnel Proxy
echo      OR open:
echo      https://YOUR-VERCEL-APP.vercel.app/?proxy=https://YOUR-TUNNEL.trycloudflare.com
echo   Keep this window open to stream MKV, Dual Audio & Subtitles on Mobile!
echo ====================================================================
start "DhakaFlix Proxy" node scripts\media-proxy.mjs
timeout /t 2 /nobreak >nul
cloudflared tunnel --url http://localhost:8787
pause
