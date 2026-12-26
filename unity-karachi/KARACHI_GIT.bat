
@echo off
setlocal
title Karachi Unity - Git Manager
cd /d "%~dp0"

set "BRANCH=feature/greater-karachi-osm-expansion"

:MENU
cls
echo ========================================
echo       KARACHI UNITY - GIT MANAGER
echo ========================================
echo.
echo   Active branch: %BRANCH%
echo.
echo   1. PULL  - Get latest GitHub changes
echo   2. PUSH  - Upload local Unity changes
echo   3. STATUS - Check repository changes
echo   4. EXIT
echo.
echo ========================================
set /p choice="Select an option (1-4): "

if "%choice%"=="1" goto PULL
if "%choice%"=="2" goto PUSH
if "%choice%"=="3" goto STATUS
if "%choice%"=="4" exit
goto MENU

:CHECK_BRANCH
git fetch origin
if errorlevel 1 (
    echo Git fetch failed. Check your internet connection.
    exit /b 1
)

git show-ref --verify --quiet refs/heads/%BRANCH%
if errorlevel 1 (
    git switch -c %BRANCH% --track origin/%BRANCH%
) else (
    git switch %BRANCH%
)
if errorlevel 1 exit /b 1
exit /b 0

:PULL
cls
echo Switching to Greater Karachi branch...
call :CHECK_BRANCH
if errorlevel 1 (
    echo.
    echo Could not switch branches. Check the error above.
    pause
    goto MENU
)

echo.
echo Pulling latest Greater Karachi changes...
git pull --ff-only origin %BRANCH%
echo.
pause
goto MENU

:PUSH
cls
echo Switching to Greater Karachi branch...
call :CHECK_BRANCH
if errorlevel 1 (
    echo.
    echo Could not switch branches.
    pause
    goto MENU
)

echo.
echo Preparing changes...
git add .

git diff --cached --quiet
if not errorlevel 1 (
    echo.
    echo No new changes to commit.
    pause
    goto MENU
)

echo.
set /p message="Enter commit message: "
if "%message%"=="" set "message=Update Unity project"

git commit -m "%message%"
if errorlevel 1 (
    echo Commit failed. Check the error above.
    pause
    goto MENU
)

echo.
echo Uploading changes to Greater Karachi branch...
git push origin %BRANCH%
echo.
pause
goto MENU

:STATUS
cls
echo Current Git status:
git status
echo.
echo Current branch:
git branch --show-current
echo.
pause
goto MENU
