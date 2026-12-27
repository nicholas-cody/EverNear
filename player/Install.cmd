@echo off
setlocal
title EverNear Player Installer
cd /d "%~dp0"
echo Installing EverNear native Windows player for your current account...
set "DEST=%LOCALAPPDATA%\EverNearStandalone\app"
set "FX=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319"
if not exist "%FX%\csc.exe" set "FX=%WINDIR%\Microsoft.NET\Framework\v4.0.30319"
if not exist "%FX%\csc.exe" (
 echo Microsoft .NET Framework 4.x compiler was not found.
 echo Enable or repair .NET Framework 4.8, then retry.
 pause
 exit /b 1
)
if not exist "%DEST%" mkdir "%DEST%"
"%FX%\csc.exe" /nologo /target:winexe /platform:anycpu /optimize+ /out:"%DEST%\EverNearPlayer.exe" /reference:"%FX%\WPF\PresentationCore.dll" /reference:"%FX%\WPF\PresentationFramework.dll" /reference:"%FX%\WPF\WindowsBase.dll" /reference:"%FX%\System.Xaml.dll" /reference:"%FX%\System.Net.Http.dll" /reference:"%FX%\System.Web.Extensions.dll" /reference:"%FX%\System.Security.dll" "%~dp0EverNearPlayer.cs"
if errorlevel 1 (
 echo Compilation failed. Please share the error shown above.
 pause
 exit /b 1
)
powershell -NoProfile -Command "$w=New-Object -ComObject WScript.Shell; $p=Join-Path $env:LOCALAPPDATA 'EverNearStandalone\app\EverNearPlayer.exe'; foreach($f in @([Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('Startup'))){$s=$w.CreateShortcut((Join-Path $f 'EverNear Player.lnk'));$s.TargetPath=$p;$s.WorkingDirectory=(Split-Path $p);$s.Save()}"
if errorlevel 1 echo Shortcut creation failed; player can still be launched manually.
echo Installed. Starting EverNear Player.
start "" "%DEST%\EverNearPlayer.exe"
exit /b 0
