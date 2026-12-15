@echo off
chcp 65001 >nul
cd /d "%~dp0"
title ShengBian Card Game - Self Test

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

echo.
if exist ".git" (
  echo  [1/15] project self-check (encoding / syntax / refs / secrets)
  "%NODE_EXE%" tools\check.js
  if errorlevel 1 goto fail
) else (
  echo  [1/15] skip project self-check ^(not a git checkout^)
)

echo.
echo  [2/15] architecture guard
"%NODE_EXE%" test\arch.js
if errorlevel 1 goto fail

echo.
echo  [3/15] deterministic (same seed - same fingerprint)
"%NODE_EXE%" test\deterministic.js
if errorlevel 1 goto fail

echo.
echo  [4/15] record / replay
"%NODE_EXE%" test\replay.js
if errorlevel 1 goto fail

echo.
echo  [5/15] rules unit test
"%NODE_EXE%" test\rules.js
if errorlevel 1 goto fail

echo.
echo  [6/15] new deck rules test
"%NODE_EXE%" test\rules_new.js
if errorlevel 1 goto fail

echo.
echo  [7/15] deck mechanics
"%NODE_EXE%" test\mechanics.js
if errorlevel 1 goto fail

echo.
echo  [8/15] regression fixes
"%NODE_EXE%" test\fixes.js
if errorlevel 1 goto fail

echo.
echo  [9/15] every command card once
"%NODE_EXE%" test\commands_smoke.js
if errorlevel 1 goto fail

echo.
echo  [10/15] 100 auto-played games
"%NODE_EXE%" test\sim.js 100
if errorlevel 1 goto fail

echo.
echo  [11/15] online end-to-end test
"%NODE_EXE%" test\net.js
if errorlevel 1 goto fail

echo.
echo  [12/15] solo (self vs self) test
"%NODE_EXE%" test\solo.js
if errorlevel 1 goto fail

echo.
echo  [13/15] Cloudflare Worker protocol + routes + DO wrapper
"%NODE_EXE%" test\worker.js
if errorlevel 1 goto fail

echo.
echo  [14/15] offline single-file build + protocol
"%NODE_EXE%" build_offline.js
if errorlevel 1 goto fail
"%NODE_EXE%" test\offline.js
if errorlevel 1 goto fail

echo.
echo  [15/15] one-click remote play (fake tunnel)
"%NODE_EXE%" test\tunnel.js
if errorlevel 1 goto fail

echo.
echo  ALL PASSED.
pause
exit /b 0

:fail
echo.
echo  TEST FAILED - see the error above.
pause
exit /b 1