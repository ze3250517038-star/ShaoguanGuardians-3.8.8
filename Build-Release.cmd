@echo off
setlocal
chcp 65001 >nul
where node >nul 2>&1
if errorlevel 1 (
    echo Node.js 18 or later is required. Install it and run this file again.
    pause
    exit /b 1
)
node "%~dp0tools\build-release.cjs"
set "SG_RELEASE_EXIT=%ERRORLEVEL%"
echo(
pause
exit /b %SG_RELEASE_EXIT%
