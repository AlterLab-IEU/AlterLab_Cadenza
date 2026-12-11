@echo off
rem Cadenza: piano learning game. Opens http://localhost:5230 in Chrome. Close this window to stop it.
rem A dev server must not inherit NODE_ENV=production.
set "NODE_ENV="
cd /d "%~dp0"
if not exist node_modules call pnpm install
call node scripts/setup-assets.mjs
start "" chrome --new-window http://localhost:5230
call pnpm exec vite --host localhost --port 5230 --strictPort
if errorlevel 1 pause
