@echo off
REM Start Somali TTS server (double-click me)

cd /d "%~dp0"
REM if Node is on PATH, this is enough:
node server.js
REM if the above ever fails, replace with full path:
REM "C:\Program Files\nodejs\node.exe" server.js

pause
