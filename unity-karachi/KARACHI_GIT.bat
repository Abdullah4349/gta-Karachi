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
    echo ERROR: Git is not installed or not available in PATH.
    pause
    exit /b 1
)

git rev-parse --is-inside-work-tree >nul 2>&1

if errorlevel 1 (
    echo ERROR: This folder is not inside a Git repository.
    echo Place this file inside your repository folder.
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
set /p "choice=Select an option (1-4): "

if "%choice%"=="1" goto PULL
if "%choice%"=="2" goto PUSH
if "%choice%"=="3" goto STATUS
if "%choice%"=="4" goto END

echo.
echo Invalid option. Please select 1, 2, 3, or 4.
pause
goto MENU


:: ========================================
:: CHECK WORKING DIRECTORY
:: ========================================

:CHECK_WORKTREE

set "HAS_CHANGES="

for /f "delims=" %%A in ('git status --porcelain') do (
    set "HAS_CHANGES=1"
)

if defined HAS_CHANGES (
    exit /b 1
)

exit /b 0


:: ========================================
:: FETCH AND CHECK TARGET BRANCH
:: ========================================

:CHECK_BRANCH

echo.
echo Fetching latest information from GitHub...
echo.

git fetch origin

if errorlevel 1 (
    echo ERROR: Git fetch failed.
    echo Check your internet connection and GitHub access.
    exit /b 1
)

echo.
echo Checking remote branch...

git show-ref --verify --quiet "refs/remotes/origin/%BRANCH%"

if errorlevel 1 (
    echo ERROR: Remote branch was not found:
    echo origin/%BRANCH%
    exit /b 1
)

git show-ref --verify --quiet "refs/heads/%BRANCH%"

if errorlevel 1 (
    echo.
    echo Local branch does not exist.
    echo Creating a tracking branch...

    call :CHECK_WORKTREE

    if errorlevel 1 (
        echo.
        echo ERROR: Your working directory contains local changes.
        echo Save or commit them before switching branches.
        exit /b 1
    )

    git switch --track -c "%BRANCH%" "origin/%BRANCH%"

    if errorlevel 1 (
        echo ERROR: Could not create the local branch.
        exit /b 1
    )

) else (

    git branch --show-current | findstr /x /c:"%BRANCH%" >nul

    if errorlevel 1 (
        echo.
        echo Switching to target branch...

        call :CHECK_WORKTREE

        if errorlevel 1 (
            echo.
            echo ERROR: Your working directory contains local changes.
            echo Save or commit them before switching branches.
            exit /b 1
        )

        git switch "%BRANCH%"

        if errorlevel 1 (
            echo ERROR: Could not switch branches.
            exit /b 1
        )

    ) else (
        echo Already on target branch.
    )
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
echo.

call :CHECK_BRANCH

if errorlevel 1 (
    echo.
    echo PULL CANCELLED.
    pause
    goto MENU
)

:: Do not start another merge if one is already in progress.

git rev-parse -q --verify MERGE_HEAD >nul 2>&1

if not errorlevel 1 (
    echo.
    echo ERROR: A previous merge is still in progress.
    echo Resolve the conflicts or cancel that merge first.
    echo.
    echo To cancel the current merge:
    echo git merge --abort
    echo.
    pause
    goto MENU
)

:: Never merge over uncommitted changes.

call :CHECK_WORKTREE

if errorlevel 1 (
    echo.
    echo ========================================
    echo       LOCAL CHANGES DETECTED
    echo ========================================
    echo.
    echo Your working directory is not clean.
    echo Commit or safely stash your changes first.
    echo.
    git status --short
    echo.
    pause
    goto MENU
)

echo.
echo ========================================
echo       MERGING GITHUB CHANGES
echo ========================================
echo.
echo Your local commits will be preserved.
echo GitHub commits will be merged into your branch.
echo.

git merge --no-edit "origin/%BRANCH%"

if errorlevel 1 (
    echo.
    echo ========================================
    echo          MERGE NEEDS ATTENTION
    echo ========================================
    echo.
    echo Git could not complete the merge.
    echo There may be conflicting files.
    echo.
    echo Current repository status:
    echo.
    git status
    echo.
    echo Resolve the conflicts, then commit the merge.
    echo.
    echo To cancel this merge completely:
    echo git merge --abort
    echo.
) else (
    echo.
    echo ========================================
    echo           PULL SUCCESSFUL
    echo ========================================
    echo.
    echo Local and GitHub changes have been merged.
    echo Your local commits have been preserved.
    echo.
    echo Current repository status:
    echo.
    git status -sb
    echo.
    echo Use PUSH to upload the merged result to GitHub.
)

echo.
pause
goto MENU


:: ========================================
:: PUSH TO GITHUB
:: ========================================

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

:: Do not push while a merge is unresolved.

git rev-parse -q --verify MERGE_HEAD >nul 2>&1

if not errorlevel 1 (
    echo.
    echo ERROR: A merge is still in progress.
    echo Resolve the conflicts or run git merge --abort.
    echo PUSH CANCELLED.
    echo.
    pause
    goto MENU
)

echo.
echo ========================================
echo          LOCAL CHANGES
echo ========================================
echo.

git status

echo.
set "confirm="
set /p "confirm=Do you want to stage all repository changes? (Y/N): "

if /i not "%confirm%"=="Y" (
    echo.
    echo PUSH CANCELLED.
    pause
    goto MENU
)

:: Stage all changes in the repository.

echo.
echo Staging repository changes...
echo.

git add -A

if errorlevel 1 (
    echo.
    echo ERROR: Could not stage changes.
    pause
    goto MENU
)

:: Check whether there are staged changes.

git diff --cached --quiet

if errorlevel 2 (
    echo.
    echo ERROR: Could not inspect staged changes.
    pause
    goto MENU
)

if errorlevel 1 (
    echo.
    set "message="
    set /p "message=Enter commit message: "

    if not defined message set "message=Update Unity project"

    echo.
    echo Creating commit...
    echo.

    git commit -m "%message%"

    if errorlevel 1 (
        echo.
        echo ========================================
        echo             COMMIT FAILED
        echo ========================================
        echo.
        echo Your changes have not been pushed.
        echo Check the error above.
        pause
        goto MENU
    )

) else (
    echo.
    echo No new changes to commit.
)

:: Check whether GitHub contains commits we do not have.

echo.
echo Checking local and remote commit history...
echo.

set "BEHIND="
set "AHEAD="

for /f "tokens=1,2" %%A in ('git rev-list --left-right --count "origin/%BRANCH%...HEAD"') do (
    set "BEHIND=%%A"
    set "AHEAD=%%B"
)

if not defined BEHIND (
    echo ERROR: Could not compare local and remote history.
    pause
    goto MENU
)

if not "%BEHIND%"=="0" (
    echo.
    echo ========================================
    echo       REMOTE CHANGES DETECTED
    echo ========================================
    echo.
    echo GitHub has %BEHIND% commit(s) not in your local branch.
    echo Your local branch has %AHEAD% commit(s) not on GitHub.
    echo.
    echo PUSH CANCELLED to prevent overwriting remote history.
    echo.
    echo Select PULL first to merge the GitHub changes.
    echo Then select PUSH again.
    echo.
    pause
    goto MENU
)

:: Push local commits.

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
    echo Your local commit is still saved.
    echo Check your internet connection or GitHub response.
    echo Run STATUS and try again after resolving the issue.
) else (
    echo.
    echo ========================================
    echo            PUSH SUCCESSFUL
    echo ========================================
    echo.
    echo Your changes have been uploaded to GitHub.
    echo.
    echo Latest commit:
    git log -1 --oneline
)

echo.
pause
goto MENU


:: ========================================
:: REPOSITORY STATUS
:: ========================================

:STATUS

cls

echo ========================================
echo          REPOSITORY STATUS
echo ========================================
echo.

echo Updating remote information...
echo.

git fetch origin

if errorlevel 1 (
    echo WARNING: Could not fetch from GitHub.
    echo Showing the last locally available information.
    echo.
)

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
    echo Local target branch does not exist.
) else (
    git log -1 --oneline "refs/heads/%BRANCH%"
)

echo.
echo ========================================
echo TARGET GITHUB BRANCH
echo ========================================
echo.

git show-ref --verify --quiet "refs/remotes/origin/%BRANCH%"

if errorlevel 1 (
    echo Remote target branch is unavailable.
) else (
    git log -1 --oneline "refs/remotes/origin/%BRANCH%"
)

echo.
echo ========================================
echo LOCAL / REMOTE COMPARISON
echo ========================================
echo.

git show-ref --verify --quiet "refs/heads/%BRANCH%"

if errorlevel 1 (
    echo Cannot compare: local target branch is missing.
    goto STATUS_END
)

git show-ref --verify --quiet "refs/remotes/origin/%BRANCH%"

if errorlevel 1 (
    echo Cannot compare: remote target branch is missing.
    goto STATUS_END
)

set "BEHIND="
set "AHEAD="

for /f "tokens=1,2" %%A in ('git rev-list --left-right --count "origin/%BRANCH%...%BRANCH%"') do (
    set "BEHIND=%%A"
    set "AHEAD=%%B"
)

if not defined BEHIND (
    echo Could not calculate branch differences.
    goto STATUS_END
)

echo Commits available on GitHub only: %BEHIND%
echo Commits available locally only:   %AHEAD%

echo.

if "%BEHIND%"=="0" if "%AHEAD%"=="0" (
    echo Branches are synchronized.
)

if not "%BEHIND%"=="0" if not "%AHEAD%"=="0" (
    echo WARNING: Local and remote branches have diverged.
    echo Use PULL to merge both histories.
)

if not "%BEHIND%"=="0" if "%AHEAD%"=="0" (
    echo GitHub has newer commits. Use PULL.
)

if "%BEHIND%"=="0" if not "%AHEAD%"=="0" (
    echo Local commits are ready to PUSH.
)

:STATUS_END

echo.
echo ========================================
echo RECENT COMMITS
echo ========================================
echo.

git log -5 --oneline --decorate

echo.
pause
goto MENU


:: ========================================
:: EXIT
:: ========================================

:END

echo.
echo Karachi Unity Git Manager closed.
echo.

endlocal
exit /b 0