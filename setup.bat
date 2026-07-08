@echo off
title Sophos VPN — Setup
echo.

:: Check if Python is available
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo  [ERROR] Python is not installed or not in PATH.
    pause
    exit /b 1
)

:: Create venv if needed
if not exist "venv" (
    echo  Creating virtual environment...
    python -m venv venv
    call venv\Scripts\activate.bat
    pip install -r requirements.txt
    echo.
) else (
    call venv\Scripts\activate.bat
)

:: Run setup
python main.py --setup

pause
