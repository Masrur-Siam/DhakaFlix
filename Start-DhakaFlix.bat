@echo off
title DhakaFlix Stream & MKV Proxy
cd /d "%~dp0"
echo ======================================================
echo   DhakaFlix Media Proxy + Local Server Starting...
echo   - PC URL: http://localhost:5173
echo   - Vercel HTTPS Auto-Bridge: http://127.0.0.1:8787
echo   Keep this window open while watching movies.
echo ======================================================
start "" node scripts\media-proxy.mjs
timeout /t 2 /nobreak >nul
start "" "http://localhost:5173"
call npm run dev
pause
