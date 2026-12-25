@echo off
title Twiggy
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 goto nonode
docker info >nul 2>&1
if errorlevel 1 goto nodocker
netstat -ano | findstr /r /c:":3000 .*LISTENING" >nul
if not errorlevel 1 goto busy
netstat -ano | findstr /r /c:":4000 .*LISTENING" >nul
if not errorlevel 1 goto busy
node scripts\make-env.mjs
echo Starting the database...
docker compose -p twiggy up -d --wait db
if errorlevel 1 goto failed
echo Installing packages. The first time takes a few minutes...
call npm install
if errorlevel 1 goto failed
echo.
echo Your browser will open at http://localhost:3000
echo The first page can take up to a minute. Keep this window open.
echo.
start "" /b cmd /c "ping -n 16 127.0.0.1 >nul & start http://localhost:3000"
call npm run dev
goto end
:nonode
echo Node.js is not installed. Get it from https://nodejs.org and try again.
goto end
:nodocker
echo Docker is not running. Open Docker Desktop, wait until it is ready, then try again.
goto end
:busy
echo Another copy of Twiggy, probably the old one, is still running.
echo Close its command window, then open this file again.
goto end
:failed
echo Something went wrong. The message above says what.
:end
pause
