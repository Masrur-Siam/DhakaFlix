@echo off
cd /d "%~dp0\.."
call npm run sync
git diff --quiet public/data/
if errorlevel 1 (
  git add public/data/
  git commit -m "Auto-sync latest DhakaFlix FTP uploads"
  git push origin main
)
