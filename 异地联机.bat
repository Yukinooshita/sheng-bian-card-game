@echo off
chcp 65001 >nul
cd /d "%~dp0"
title ShengBian Card Game - Remote Play (free tunnel)

set "NODE_EXE="
if exist "runtime\node.exe" set "NODE_EXE=runtime\node.exe"
if not defined NODE_EXE set "NODE_EXE=node"

where node >nul 2>nul
if errorlevel 1 if not exist "runtime\node.exe" (
  echo.
  echo  Node runtime not found. Run get-node.ps1 first, or install Node.js.
  pause
  exit /b 1
)

if not exist "tunnel\cloudflared.exe" (
  echo.
  echo  cloudflared not found, downloading once ^(free, no account needed^)...
  powershell -NoProfile -ExecutionPolicy Bypass -File ".\get-tunnel.ps1"
  if errorlevel 1 (
    echo.
    echo  Could not get cloudflared. See the steps above, then run this again.
    pause
    exit /b 1
  )
)

echo.
echo  Starting server + free tunnel. The public URL shows up in a few seconds.
echo.
"%NODE_EXE%" tunnel.js %1

echo.
echo  Tunnel closed.
pause
