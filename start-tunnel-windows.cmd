@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js LTS from https://nodejs.org/ first.
  pause
  exit /b 1
)
if not exist node_modules (
  call npm ci
  if errorlevel 1 goto failed
)
echo Expo may ask to install its tunnel helper. Keep the connection code private.
call node --import tsx scripts/start.ts --tunnel
goto end
:failed
echo Setup failed. Check the error above.
:end
pause

