@echo off
setlocal
pushd "%~dp0" || exit /b 1
where.exe node.exe >nul 2>&1
if errorlevel 1 (
  echo Install Node.js 22 or newer from https://nodejs.org/ and try again.
  pause
  exit /b 1
)
set "server=server.mjs"
if exist "local\server.mjs" set "server=local\server.mjs"
node.exe "%server%" %*
if errorlevel 1 pause
popd
