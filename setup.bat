@echo off
title Sophos VPN — Node.js Setup
echo.
echo  =========================================
echo   Sophos VPN Setup Wizard (Node.js/TS)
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

:: Install dependencies
echo  Installing NPM packages...
call npm install
if %errorlevel% neq 0 (
    echo  [ERROR] NPM installation failed.
    pause
    exit /b 1
)

:: Compile TypeScript
echo.
echo  Compiling TypeScript...
call npm run build
if %errorlevel% neq 0 (
    echo  [ERROR] TypeScript compilation failed.
    pause
    exit /b 1
)

echo.
echo  Setup complete! Running CLI setup interactive menu...
echo.
call npm run cli -- --setup

pause
