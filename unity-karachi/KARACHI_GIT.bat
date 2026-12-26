
@echo off
setlocal EnableExtensions
title Karachi Unity - Git Manager

cd /d "%~dp0"

set "BRANCH=feature/greater-karachi-osm-expansion"

:: Check whether Git is installed
where git >nul 2>&1
if errorlevel 1 (
    echo ERROR: Git is not installed or not available in PATH.
    pause
    exit /b 1
)

:: Check whether this is a Git repository
git rev-parse --is-inside-work-tree >nul 2>&1
if errorlevel 1 (
    echo ERROR: This folder is not inside a Git repository.
    echo Place this file inside your repository folder.
    pause
    exit /b 1
)

:MENU
cls
echo ========================================
echo       KARACHI UNITY - GIT MANAGER
echo ========================================
echo.
echo   Repository: %CD%
echo   Target branch: %BRANCH%
echo.
echo   1. PULL   - Get latest GitHub changes
echo   2. PUSH   - Upload local Unity changes
echo   3. STATUS - Check repository changes
echo   4. EXIT
echo.
echo ========================================

set "choice="
set /p choice="Select an option (1-4): "

if "%choice%"=="1" goto PULL
if "%choice%"=="2" goto PUSH
if "%choice%"=="3" goto STATUS
if "%choice%"=="4" goto END

echo.
echo Invalid option. Please select 1, 2, 3, or 4.
pause
goto MENU


:CHECK_BRANCH
echo.
echo Fetching latest information from GitHub...
git fetch origin

if errorlevel 1 (
    echo ERROR: Git fetch failed.
    echo Check your internet connection and GitHub access.
    exit /b 1
)

echo.
echo Checking target branch...

git show-ref --verify --quiet refs/heads/%BRANCH%

if errorlevel 1 (
    echo Local branch does not exist. Creating tracking branch...
    git switch -c "%BRANCH%" --track "origin/%BRANCH%"
) else (
    echo Switching to existing branch...
    git switch "%BRANCH%"
)

if errorlevel 1 (
    echo ERROR: Could not switch branches.
    exit /b 1
)

exit /b 0


:PULL
cls
echo ========================================
echo          PULL FROM GITHUB
echo ========================================
echo.

call :CHECK_BRANCH

if errorlevel 1 (
    echo.
    echo PULL CANCELLED.
    pause
    goto MENU
)

echo.
echo Pulling latest Greater Karachi changes...
echo.

git pull --ff-only origin "%BRANCH%"

if errorlevel 1 (
    echo.
    echo ========================================
    echo              PULL FAILED
    echo ========================================
    echo.
    echo Possible reasons:
    echo - Your local branch has diverged.
    echo - A local change is blocking the pull.
    echo - GitHub cannot be reached.
    echo.
    echo Your local files have not been forcibly overwritten.
) else (
    echo.
    echo ========================================
    echo            PULL SUCCESSFUL
    echo ========================================
    echo.
    echo Your project is now updated from GitHub.
)

echo.
pause
goto MENU


:PUSH
cls
echo ========================================
echo          PUSH TO GITHUB
echo ========================================
echo.

call :CHECK_BRANCH

if errorlevel 1 (
    echo.
    echo PUSH CANCELLED.
    pause
    goto MENU
)

echo.
echo Checking local changes...
echo.

git status

echo.
set "confirm="
set /p confirm="Do you want to stage all repository changes? (Y/N): "

if /i not "%confirm%"=="Y" (
    echo.
    echo Push cancelled.
    pause
    goto MENU
)

echo.
echo Staging changes...
git add -A

if errorlevel 1 (
    echo ERROR: Could not stage changes.
    pause
    goto MENU
)

git diff --cached --quiet

if not errorlevel 1 (
    echo.
    echo No new changes to commit.
    pause
    goto MENU
)

echo.
set "message="
set /p message="Enter commit message: "

if not defined message (
    set "message=Update Unity project"
)

echo.
echo Creating commit...
git commit -m "%message%"

if errorlevel 1 (
    echo.
    echo COMMIT FAILED.
    echo Check the error above.
    pause
    goto MENU
)

echo.
echo Pushing changes to GitHub...
echo.

git push origin "%BRANCH%"

if errorlevel 1 (
    echo.
    echo ========================================
    echo              PUSH FAILED
    echo ========================================
    echo.
    echo Your commit is still saved locally.
    echo Resolve the Git issue before pushing again.
) else (
    echo.
    echo ========================================
    echo            PUSH SUCCESSFUL
    echo ========================================
    echo.
    echo Your changes have been uploaded to GitHub.
)

echo.
pause
goto MENU


:STATUS
cls
echo ========================================
echo          REPOSITORY STATUS
echo ========================================
echo.

echo Current branch:
git branch --show-current

echo.
echo Repository status:
git status

echo.
echo Latest local commit:
git log -1 --oneline

echo.
echo Latest remote branch commit:
git log -1 --oneline "origin/%BRANCH%" 2>nul

echo.
pause
goto MENU


:END
echo.
echo Karachi Unity Git Manager closed.
endlocal
exit /b 0
