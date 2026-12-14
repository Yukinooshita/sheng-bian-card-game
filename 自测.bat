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
echo  [1/10] rules unit test
"%NODE_EXE%" test\rules.js
if errorlevel 1 goto fail

echo.
echo  [2/10] new deck rules test
"%NODE_EXE%" test\rules_new.js
if errorlevel 1 goto fail

echo.
echo  [3/10] experimental deck mechanics
"%NODE_EXE%" test\mechanics.js
if errorlevel 1 goto fail

echo.
echo  [4/10] feedback fixes assert
"%NODE_EXE%" test\fixes.js
if errorlevel 1 goto fail

echo.
echo  [5/10] all command cards smoke
"%NODE_EXE%" test\commands_smoke.js
if errorlevel 1 goto fail

echo.
echo  [6/10] 100 auto-played games
"%NODE_EXE%" test\sim.js 100
if errorlevel 1 goto fail

echo.
echo  [7/10] online end-to-end test
"%NODE_EXE%" test\net.js
if errorlevel 1 goto fail

echo.
echo  [8/10] solo (self vs self) test
"%NODE_EXE%" test\solo.js
if errorlevel 1 goto fail

echo.
echo  [9/10] offline single-file build + protocol
"%NODE_EXE%" build_offline.js
if errorlevel 1 goto fail
"%NODE_EXE%" test\offline.js
if errorlevel 1 goto fail

echo.
echo  [10/10] one-click remote play (fake tunnel)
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


