@echo off
pushd "%~dp0.."
node scripts\verify-chrome-visible.js
set "RESULT=%ERRORLEVEL%"
popd
exit /b %RESULT%
