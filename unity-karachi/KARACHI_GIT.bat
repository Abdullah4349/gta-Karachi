@echo off
setlocal EnableExtensions DisableDelayedExpansion

title Karachi Unity - Git Manager

cd /d "%~dp0"

set "BRANCH=feature/greater-karachi-osm-expansion"

:: ========================================
:: INITIAL CHECKS
:: ========================================

where git >nul 2>&1

if errorlevel 1 (
    echo ERROR: Git is not installed or not in PATH.
    pause
    exit /b 1
)

git rev-parse --is-inside-work-tree >nul 2>&1

if errorlevel 1 (
    echo ERROR: This is not a Git repository.
    pause
    exit /b 1
)


:: ========================================
:: MAIN MENU
:: ========================================

:MENU

cls

echo ========================================
echo       KARACHI UNITY - GIT MANAGER
echo ========================================
echo.
echo Repository: %CD%
echo Branch:     %BRANCH%
echo.
echo 1 / pull   - Pull from GitHub
echo 2 / push   - Commit and push to GitHub
echo 3 / status - Check repository status
echo 4 / exit   - Quit
echo.
echo ========================================
echo.

set "cmd="
set /p "cmd=Select option: "

if /i "%cmd%"=="1" goto PULL
if /i "%cmd%"=="pull" goto PULL

if /i "%cmd%"=="2" goto PUSH
if /i "%cmd%"=="push" goto PUSH

if /i "%cmd%"=="3" goto STATUS
if /i "%cmd%"=="status" goto STATUS

if /i "%cmd%"=="4" goto EXIT
if /i "%cmd%"=="exit" goto EXIT

echo.
echo Invalid command.
pause
goto MENU


:: ========================================
:: CHECK WORKING DIRECTORY
:: ========================================

:CHECK_DIRTY

set "DIRTY="

for /f "delims=" %%A in ('git status --porcelain') do (
    set "DIRTY=1"
)

if defined DIRTY exit /b 1

exit /b 0


:: ========================================
:: FETCH GITHUB
:: ========================================

:FETCH

echo.
echo Fetching latest GitHub changes...
echo.

git fetch origin

if errorlevel 1 (
    echo ERROR: Git fetch failed.
    exit /b 1
)

exit /b 0


:: ========================================
:: CHECK AND SWITCH BRANCH
:: ========================================

:ENSURE_BRANCH

echo.
echo Checking target branch...
echo.

git show-ref --verify --quiet "refs/remotes/origin/%BRANCH%"

if errorlevel 1 (
    echo ERROR: Remote branch does not exist.
    exit /b 1
)

set "CURRENT="

for /f "delims=" %%B in ('git branch --show-current') do (
    set "CURRENT=%%B"
)

if /i "%CURRENT%"=="%BRANCH%" (
    echo Already on target branch.
    exit /b 0
)

call :CHECK_DIRTY

if errorlevel 1 (
    echo.
    echo ERROR: Local changes detected.
    echo Save or commit your changes before switching branches.
    exit /b 1
)

git show-ref --verify --quiet "refs/heads/%BRANCH%"

if errorlevel 1 (
    echo Creating tracking branch...

    git switch --track -c "%BRANCH%" "origin/%BRANCH%"

) else (
    echo Switching to target branch...

    git switch "%BRANCH%"
)

if errorlevel 1 (
    echo ERROR: Could not switch branches.
    exit /b 1
)

exit /b 0


:: ========================================
:: PULL FROM GITHUB
:: ========================================

:PULL

cls

echo ========================================
echo          PULL FROM GITHUB
echo ========================================

call :FETCH

if errorlevel 1 goto OPERATION_FAILED

call :ENSURE_BRANCH

if errorlevel 1 goto OPERATION_FAILED

:: Prevent another merge while one is unfinished.

git rev-parse -q --verify MERGE_HEAD >nul 2>&1

if not errorlevel 1 (
    echo.
    echo ERROR: A previous merge is unfinished.
    echo Resolve conflicts or run:
    echo git merge --abort
    goto OPERATION_FAILED
)

:: Protect all local modifications.

call :CHECK_DIRTY

if errorlevel 1 (
    echo.
    echo ========================================
    echo       LOCAL CHANGES DETECTED
    echo ========================================
    echo.
    git status --short
    echo.
    echo Commit or safely stash these changes first.
    goto OPERATION_FAILED
)

echo.
echo ========================================
echo       MERGING GITHUB CHANGES
echo ========================================
echo.

git merge --no-edit "origin/%BRANCH%"

if errorlevel 1 (
    echo.
    echo ========================================
    echo          MERGE NEEDS ATTENTION
    echo ========================================
    echo.
    git status
    echo.
    echo Resolve the conflicts manually.
    echo To cancel the merge:
    echo git merge --abort
    goto OPERATION_FAILED
)

echo.
echo ========================================
echo           PULL SUCCESSFUL
echo ========================================
echo.
echo Your local and GitHub changes are merged.
echo.
git status -sb

goto OPERATION_DONE


:: ========================================
:: PUSH TO GITHUB
:: ========================================

:PUSH

cls

echo ========================================
echo          PUSH TO GITHUB
echo ========================================

call :FETCH

if errorlevel 1 goto OPERATION_FAILED

call :ENSURE_BRANCH

if errorlevel 1 goto OPERATION_FAILED

:: Prevent pushing during an unfinished merge.

git rev-parse -q --verify MERGE_HEAD >nul 2>&1

if not errorlevel 1 (
    echo.
    echo ERROR: An unfinished merge exists.
    echo Resolve it before pushing.
    goto OPERATION_FAILED
)

echo.
echo ========================================
echo          LOCAL CHANGES
echo ========================================
echo.

git status

echo.
set "confirm="
set /p "confirm=Stage all repository changes? (Y/N): "

if /i not "%confirm%"=="Y" (
    echo.
    echo PUSH CANCELLED.
    goto OPERATION_DONE
)

echo.
echo Staging changes...
echo.

git add -A

if errorlevel 1 (
    echo ERROR: Could not stage changes.
    goto OPERATION_FAILED
)

:: Check whether there are staged changes.

git diff --cached --quiet

if errorlevel 2 (
    echo ERROR: Could not inspect staged changes.
    goto OPERATION_FAILED
)

if errorlevel 1 (

    echo.
    set "msg="
    set /p "msg=Enter commit message: "

    if not defined msg set "msg=Update Unity project"

    echo.
    echo Creating commit...
    echo.

    git commit -m "%msg%"

    if errorlevel 1 (
        echo.
        echo COMMIT FAILED.
        echo Your changes have not been pushed.
        goto OPERATION_FAILED
    )

) else (
    echo.
    echo No new changes to commit.
)

:: Fetch again because GitHub may have changed during the commit.

echo.
echo Checking latest remote history...
echo.

git fetch origin

if errorlevel 1 (
    echo ERROR: Could not refresh GitHub history.
    goto OPERATION_FAILED
)

:: Compare local and remote history.

set "REMOTE_ONLY="
set "LOCAL_ONLY="

for /f "tokens=1,2" %%A in ('git rev-list --left-right --count "origin/%BRANCH%...HEAD"') do (
    set "REMOTE_ONLY=%%A"
    set "LOCAL_ONLY=%%B"
)

if not defined REMOTE_ONLY (
    echo ERROR: Could not compare branch histories.
    goto OPERATION_FAILED
)

if not "%REMOTE_ONLY%"=="0" (
    echo.
    echo ========================================
    echo       REMOTE CHANGES DETECTED
    echo ========================================
    echo.
    echo GitHub-only commits: %REMOTE_ONLY%
    echo Local-only commits:  %LOCAL_ONLY%
    echo.
    echo PUSH CANCELLED.
    echo Select PULL first to integrate GitHub changes.
    goto OPERATION_FAILED
)

echo.
echo Pushing to GitHub...
echo.

git push -u origin "%BRANCH%"

if errorlevel 1 (
    echo.
    echo PUSH FAILED.
    echo Your local commits are still saved.
    goto OPERATION_FAILED
)

echo.
echo ========================================
echo           PUSH SUCCESSFUL
echo ========================================
echo.
echo Your changes have been uploaded to GitHub.
echo.
git log -1 --oneline

goto OPERATION_DONE


:: ========================================
:: REPOSITORY STATUS
:: ========================================

:STATUS

cls

echo ========================================
echo          REPOSITORY STATUS
echo ========================================
echo.

call :FETCH

if errorlevel 1 (
    echo WARNING: Using previously fetched remote information.
)

echo.
echo ========================================
echo CURRENT BRANCH
echo ========================================
echo.

git branch --show-current

echo.
echo ========================================
echo WORKING DIRECTORY
echo ========================================
echo.

git status

echo.
echo ========================================
echo TARGET LOCAL BRANCH
echo ========================================
echo.

git show-ref --verify --quiet "refs/heads/%BRANCH%"

if errorlevel 1 (
    echo Target local branch does not exist.
    goto STATUS_END
)

git log -1 --oneline "%BRANCH%"

echo.
echo ========================================
echo TARGET GITHUB BRANCH
echo ========================================
echo.

git show-ref --verify --quiet "refs/remotes/origin/%BRANCH%"

if errorlevel 1 (
    echo Target remote branch unavailable.
    goto STATUS_END
)

git log -1 --oneline "origin/%BRANCH%"

echo.
echo ========================================
echo LOCAL / REMOTE COMPARISON
echo ========================================
echo.

set "REMOTE_ONLY="
set "LOCAL_ONLY="

for /f "tokens=1,2" %%A in ('git rev-list --left-right --count "origin/%BRANCH%...%BRANCH%"') do (
    set "REMOTE_ONLY=%%A"
    set "LOCAL_ONLY=%%B"
)

if not defined REMOTE_ONLY (
    echo Could not compare branch histories.
    goto STATUS_END
)

echo GitHub-only commits: %REMOTE_ONLY%
echo Local-only commits:  %LOCAL_ONLY%

echo.

if "%REMOTE_ONLY%"=="0" if "%LOCAL_ONLY%"=="0" (
    echo STATUS: Branches are synchronized.
)

if not "%REMOTE_ONLY%"=="0" if not "%LOCAL_ONLY%"=="0" (
    echo STATUS: Local and remote branches have diverged.
)

if not "%REMOTE_ONLY%"=="0" if "%LOCAL_ONLY%"=="0" (
    echo STATUS: GitHub has newer commits. Use PULL.
)

if "%REMOTE_ONLY%"=="0" if not "%LOCAL_ONLY%"=="0" (
    echo STATUS: Local commits are ready to PUSH.
)

:STATUS_END

echo.
echo ========================================
echo RECENT COMMITS
echo ========================================
echo.

git log -5 --oneline --decorate

goto OPERATION_DONE


:: ========================================
:: OPERATION RESULTS
:: ========================================

:OPERATION_FAILED

echo.
echo ========================================
echo          OPERATION STOPPED
echo ========================================

goto PAUSE_MENU


:OPERATION_DONE

echo.
pause
goto MENU


:PAUSE_MENU

echo.
pause
goto MENU


:: ========================================
:: EXIT
:: ========================================

:EXIT

echo.
echo Karachi Unity Git Manager closed.
echo.

endlocal
exit /b 0