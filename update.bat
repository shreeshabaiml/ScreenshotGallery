@echo off
setlocal
cd /d "%~dp0"
python build.py --sync
if %errorlevel% neq 0 (
    echo.
    echo [ERROR] build.py failed. Make sure Python is installed.
    pause
    exit /b 1
)
echo.
echo Gallery updated! You can now git add, commit, and push.
pause
