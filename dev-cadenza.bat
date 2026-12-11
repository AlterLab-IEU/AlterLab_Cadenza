@echo off
rem Cadenza, development: the Vite dev server with hot reload at http://localhost:5230.
rem Every saved edit in this folder reloads the page, so do not practise on this one. To play, use start-cadenza.bat.
rem A dev server must not inherit NODE_ENV=production.
set "NODE_ENV="
cd /d "%~dp0"
if not exist node_modules call pnpm install
call node scripts/setup-assets.mjs
start "" /min cmd /c "timeout /t 2 /nobreak >nul & start chrome --new-window http://localhost:5230"
call pnpm exec vite --host localhost --port 5230 --strictPort
if errorlevel 1 pause
