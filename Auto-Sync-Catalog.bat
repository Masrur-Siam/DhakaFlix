@echo off
title DhakaFlix Auto-Sync to GitHub Pages
cd /d "%~dp0"
echo ====================================================================
echo   DhakaFlix Auto-Updater Running...
echo   Periodically scans FTP servers (172.16.50.7/.10/.12/.14) for
echo   newly uploaded movies & series and auto-pushes to GitHub Pages!
echo ====================================================================

:loop
echo [%date% %time%] Checking DhakaFlix FTP servers for new uploads...
call npm run sync
git diff --quiet public/data/
if errorlevel 1 (
  echo [%date% %time%] New uploads found! Publishing to GitHub Pages...
  git add public/data/
  git commit -m "Auto-sync latest DhakaFlix FTP uploads"
  git push origin main
) else (
  echo [%date% %time%] Catalog already up to date.
)
echo Waiting 4 hours before next check... (Close window to stop)
timeout /t 14400 /nobreak >nul
goto loop
