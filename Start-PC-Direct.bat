@echo off
title DhakaFlix PC Direct Launcher (No Node Proxy Server)
cd /d "%~dp0"

if not exist "dist\index.html" (
  where npm >nul 2>&1
  if errorlevel 1 (
    echo ====================================================================
    echo   dist\index.html not found and npm is not installed.
    echo   Please run "npm run build" once on a PC with Node.js, or use
    echo   your Vercel deployment URL.
    echo ====================================================================
    pause
    exit /b 1
  )
  echo Building static bundle dist\ once...
  call npm run build
)

echo ====================================================================
echo   DhakaFlix Pure HTTP Mode (Zero Node Proxy Server)
echo   Opening http://localhost:8080/
echo   Note: Runs without Node/FFmpeg. Direct H.264/MP4 & posters play
echo   straight from 172.16.50.x; use VLC/Download for HEVC/AC3 MKVs.
echo ====================================================================

start "" "http://localhost:8080/"

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$root = (Resolve-Path 'dist').Path; " ^
  "$listener = New-Object System.Net.HttpListener; " ^
  "$listener.Prefixes.Add('http://localhost:8080/'); " ^
  "$listener.Start(); " ^
  "Write-Host 'Static server running at http://localhost:8080/ (Ctrl+C to stop)'; " ^
  "$mime = @{ '.html'='text/html; charset=utf-8'; '.js'='application/javascript; charset=utf-8'; '.css'='text/css; charset=utf-8'; '.json'='application/json; charset=utf-8'; '.svg'='image/svg+xml'; '.png'='image/png'; '.jpg'='image/jpeg'; '.ico'='image/x-icon' }; " ^
  "while ($listener.IsListening) { " ^
  "  $ctx = $listener.GetContext(); " ^
  "  $rel = $ctx.Request.Url.AbsolutePath.TrimStart('/'); " ^
  "  if ([string]::IsNullOrEmpty($rel)) { $rel = 'index.html' }; " ^
  "  $full = Join-Path $root ($rel -replace '/', '\'); " ^
  "  if (-not (Test-Path $full -PathType Leaf)) { $full = Join-Path $root 'index.html' }; " ^
  "  $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant(); " ^
  "  $ctx.Response.ContentType = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }; " ^
  "  $bytes = [System.IO.File]::ReadAllBytes($full); " ^
  "  $ctx.Response.ContentLength64 = $bytes.Length; " ^
  "  $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length); " ^
  "  $ctx.Response.Close(); " ^
  "}"
