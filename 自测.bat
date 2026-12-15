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
echo.
echo  [1/7] architecture guard
"%NODE_EXE%" test\arch.js
if errorlevel 1 goto fail

echo  [2/7] rules unit test
"%NODE_EXE%" test\rules.js
if errorlevel 1 goto fail

echo.
echo  [3/7] new deck rules test
"%NODE_EXE%" test\rules_new.js
if errorlevel 1 goto fail

echo.
echo  [4/7] experimental deck mechanics
"%NODE_EXE%" test\mechanics.js
if errorlevel 1 goto fail

echo.
echo  [5/7] 100 auto-played games
"%NODE_EXE%" test\sim.js 100
if errorlevel 1 goto fail

echo.
echo  [6/7] online end-to-end test
"%NODE_EXE%" test\net.js
if errorlevel 1 goto fail

echo.
echo  [7/7] solo (self vs self) test
"%NODE_EXE%" test\solo.js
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


