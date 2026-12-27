@echo off
title Twiggy backup
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 goto nonode
docker info >nul 2>&1
if errorlevel 1 goto nodocker
node scripts\backup.mjs create
goto end
:nonode
echo Node.js is not installed. Get it from https://nodejs.org and try again.
goto end
:nodocker
echo Docker is not running. Open Docker Desktop, wait until it is ready, then try again.
:end
pause
