@echo off
title Sophos VPN Auto-Connect
echo.
echo  ====================================
echo   Sophos VPN Auto-Connect Launcher
echo  ====================================
echo.

:: Check if Python is available
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo  [ERROR] Python is not installed or not in PATH.
    echo  Please install Python from https://python.org
    pause
    exit /b 1
)

:: Check if venv exists, create if not
if not exist "venv" (
    echo  Creating virtual environment...
    python -m venv venv
    echo  Installing dependencies...
    call venv\Scripts\activate.bat
    pip install -r requirements.txt
    echo.
    echo  Setup complete!
    echo.
) else (
    call venv\Scripts\activate.bat
)

:: Launch the GUI
python gui_launcher.py

pause
