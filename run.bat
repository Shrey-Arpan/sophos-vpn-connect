@echo off
title Sophos VPN Auto-Connect Launcher
echo.
echo  =========================================
echo   Sophos VPN Auto-Connect Web Dashboard
echo  =========================================
echo.

:: Check if Node.js is available
node -v >nul 2>&1
if %errorlevel% neq 0 (
    echo  [ERROR] Node.js is not installed or not in PATH.
    echo  Please install Node.js from https://nodejs.org
    pause
    exit /b 1
)

:: Check if dependencies are installed, install if missing
if not exist "node_modules" (
    echo  [Info] node_modules not found. Installing dependencies...
    call npm install
)

:: Check if code is built, build if missing
if not exist "dist" (
    echo  [Info] Compiled code not found. Building project...
    call npm run build
)

:: Launch the Web Dashboard
echo  Starting local web server and launching dashboard...
call npm run prod-gui

pause
