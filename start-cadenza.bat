@echo off
rem Cadenza: piano learning game. Builds the game and serves the built copy at http://localhost:5230 in Chrome.
rem The page does not reload when files in this folder change. Close this window to stop it.
rem For development with hot reload use dev-cadenza.bat (same address, so the same saved progress; one at a time).
setlocal
set "NODE_ENV="
cd /d "%~dp0"
if not exist node_modules call pnpm install
call node scripts/setup-assets.mjs
echo Building Cadenza...
call pnpm exec vite build
if errorlevel 1 (
  if not exist dist\index.html (
    echo Cadenza could not be built and there is no earlier build to start.
    pause
    exit /b 1
  )
  echo The build failed. Starting the last good build instead.
)
rem Chrome opens two seconds from now, once the server below is listening.
start "" /min cmd /c "timeout /t 2 /nobreak >nul & start chrome --new-window http://localhost:5230"
call pnpm exec vite preview --host localhost --port 5230 --strictPort
if errorlevel 1 (
  echo.
  echo If the message above says port 5230 is in use, Cadenza or its dev server is already running:
  echo the Chrome window that just opened is showing that copy.
  pause
)
