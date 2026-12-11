@echo off
rem Starts Performance Easy as a SHARED server: teammates on the same network open it in a browser.
cd /d "%~dp0"
if not exist node_modules ( call npm install )
if not exist .next\BUILD_ID ( call npm run build )
echo.
echo  Performance Easy shared server
echo  ------------------------------
echo  Teammates open ONE of these addresses, then enter the organization code:
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do echo     http://%%a:3100
echo     (or http://%COMPUTERNAME%:3100)
echo.
echo  Keep this window open. Close it to stop the server.
echo  Data is stored in: %~dp0data
echo.
call npm run serve
