@echo off
setlocal
if not exist "%~dp0files\bridge\upstream.ts" (
  echo Open this installer from the extracted Pickwise patch ZIP.
  echo For a full source ZIP, run start-windows.cmd in its main folder instead.
  pause
  exit /b 1
)
echo Close the old Pickwise command window with Ctrl+C before continuing.
echo Select your existing Pickwise folder containing package.json.
set "PICKWISE_PATCH_TARGET="
for /f "usebackq delims=" %%P in (`powershell.exe -NoProfile -Command "$s=New-Object -ComObject Shell.Application; $f=$s.BrowseForFolder(0,'Select existing Pickwise folder containing package.json',0); if($f){$f.Self.Path}"`) do set "PICKWISE_PATCH_TARGET=%%P"
if not defined PICKWISE_PATCH_TARGET exit /b 1
node -e "const fs=require('fs'),path=require('path');try{const p=JSON.parse(fs.readFileSync(path.join(process.argv[1],'package.json'),'utf8'));if(p.name!=='pickwise-gallery-assistant'||!['1.4.0','1.4.1','1.5.0'].includes(p.version))process.exit(1);}catch{process.exit(1)}" "%PICKWISE_PATCH_TARGET%"
if errorlevel 1 (
  echo This is not a Pickwise 1.4, 1.4.1 or 1.5.0 project folder. No files were copied.
  pause
  exit /b 1
)
robocopy "%~dp0files" "%PICKWISE_PATCH_TARGET%" /E /R:1 /W:1 /COPY:DAT /NFL /NDL /NJH /NJS
if errorlevel 8 (
  echo Copy did not finish. Check folder permissions. No photo files were changed.
  pause
  exit /b 1
)
echo Patch copied. Packages and Expo Go do not need reinstalling.
echo Pickwise will start. In the iPhone app select the keep-only mode and check the keeping criteria.
call "%PICKWISE_PATCH_TARGET%\start-windows.cmd"
