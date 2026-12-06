@echo off
title Install DhakaFlix Background Auto-Sync Task
cd /d "%~dp0"
set "TASK_SCRIPT=%~dp0scripts\auto-sync-once.bat"

echo ====================================================================
echo   Installing Windows Task Scheduler job: DhakaFlixAutoSync
echo   - Runs automatically at Windows logon and every 3 hours
echo   - Syncs new FTP uploads & updates https://masrur-siam.github.io/DhakaFlix/
echo ====================================================================

schtasks /Create /TN "DhakaFlixAutoSync" /TR "\"%TASK_SCRIPT%\"" /SC HOURLY /MO 3 /F
if errorlevel 1 (
  echo Failed to create scheduled task. Try running as Administrator or use Auto-Sync-Catalog.bat manually.
) else (
  echo Success! DhakaFlixAutoSync is installed and active.
)
pause
