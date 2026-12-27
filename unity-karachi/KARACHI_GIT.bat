@echo off
cd /d "%~dp0"
set "BRANCH=feature/greater-karachi-osm-expansion"

:MENU
echo.
echo 1 / pull   - Pull from GitHub
echo 2 / push   - Commit and push to GitHub
echo 3 / status - Check status
echo 4 / exit   - Quit
echo.
set "cmd="
set /p "cmd=> "

if /i "%cmd%"=="1" goto PULL
if /i "%cmd%"=="pull" goto PULL
if /i "%cmd%"=="2" goto PUSH
if /i "%cmd%"=="push" goto PUSH
if /i "%cmd%"=="3" goto STATUS
if /i "%cmd%"=="status" goto STATUS
if /i "%cmd%"=="4" goto EXIT
if /i "%cmd%"=="exit" goto EXIT

echo Invalid command.
goto MENU

:PULL
git fetch origin
git switch "%BRANCH%" 2>nul || git switch --track -c "%BRANCH%" "origin/%BRANCH%"
git merge --no-edit "origin/%BRANCH%"
pause
goto MENU

:PUSH
git switch "%BRANCH%" 2>nul || git switch --track -c "%BRANCH%" "origin/%BRANCH%"
git add -A
set "msg="
set /p "msg=Commit message: "
if "%msg%"=="" set "msg=Update"
set "tmpmsg=%TEMP%\gitmsg.txt"
> "%tmpmsg%" echo(%msg%
git commit -F "%tmpmsg%"
del /q "%tmpmsg%" 2>nul
git push -u origin "%BRANCH%"
pause
goto MENU

:STATUS
git status -sb
git log -5 --oneline
pause
goto MENU

:EXIT
exit /b 0