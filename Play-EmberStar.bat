@echo off
rem EmberStar launcher - starts a local static server so saves work, then opens the browser.
title EmberStar Local Server - keep this window open while playing
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if not errorlevel 1 (
  py launcher.py
  goto :end
)
where python >nul 2>nul
if not errorlevel 1 (
  python launcher.py
  goto :end
)
where node >nul 2>nul
if not errorlevel 1 (
  node server.js
  goto :end
)
rem Fallback: open directly (game is playable; browser may not persist saves on file://)
start "" "%~dp0index.html"
:end
endlocal
