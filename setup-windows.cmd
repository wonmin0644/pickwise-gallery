@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto neednode
where npm.cmd >nul 2>nul
if errorlevel 1 goto neednode
if not exist package.json (
  echo Extract the ZIP first. Run this file beside package.json.
  pause
  exit /b 1
)
echo [1/3] Installing the project packages. This may take a few minutes.
call npm ci
if errorlevel 1 goto failed
echo [2/3] Sign in with the same Expo account as Expo Go on your iPhone.
echo Enter your password only in the official Expo prompt, not in AI chat.
call npx expo login
if errorlevel 1 goto failed
echo [3/3] Starting Pickwise 1.4.1. Complete ChatGPT sign-in on the PC page, then scan the Expo QR.
call start-windows.cmd
exit /b %errorlevel%
:neednode
echo Install Node.js LTS, then reopen this setup file.
start "" "https://nodejs.org/en/download"
pause
exit /b 1
:failed
echo Setup did not finish. Check the error above. No phone photos were changed.
pause
exit /b 1
