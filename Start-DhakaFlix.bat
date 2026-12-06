@echo off
title DhakaFlix Stream & Built-in FFmpeg Engine
cd /d "%~dp0"
echo ======================================================
echo   DhakaFlix Media Engine + Local Server Starting...
echo   - PC URL: http://localhost:5173
echo   - GitHub Pages Auto-Bridge: http://127.0.0.1:8787
echo   - GitHub Pages Site: https://masrur-siam.github.io/DhakaFlix/
echo   Keep this window open while watching MKV Dual-Audio.
echo ======================================================
start "" node scripts\media-proxy.mjs
timeout /t 2 /nobreak >nul
start "" "http://localhost:5173"
call npm run dev
pause
