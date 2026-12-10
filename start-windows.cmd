@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js LTS from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)
if not exist node_modules (
  call npm ci
  if errorlevel 1 goto failed
)
echo Keep this window open. Open the QR code in Expo Go on your iPhone.
call node --import tsx scripts/start.ts
goto end
:failed
echo Setup failed. Check the error above and your Internet connection.
:end
pause

