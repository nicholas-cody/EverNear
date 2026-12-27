@echo off
setlocal
echo Close EverNear Player before uninstalling.
echo This removes the app, local device credential and cached media from your Windows account.
choice /M "Continue"
if errorlevel 2 exit /b 0
powershell -NoProfile -Command "foreach($f in @([Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('Startup'))){Remove-Item -LiteralPath (Join-Path $f 'EverNear Player.lnk') -ErrorAction SilentlyContinue}; Remove-Item -LiteralPath (Join-Path $env:LOCALAPPDATA 'EverNearStandalone') -Recurse -Force -ErrorAction Stop"
pause
