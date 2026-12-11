@echo off
rem Starts Performance Easy as a SHARED server: teammates on the same network open it in a browser.
rem Run it again after "git pull": it notices new code and rebuilds automatically.
cd /d "%~dp0"
if not exist node_modules ( call npm install )

set CUR=
for /f %%i in ('git rev-parse HEAD 2^>nul') do set CUR=%%i
set BUILT=
if exist .next\built-commit.txt set /p BUILT=<.next\built-commit.txt
set NEEDBUILD=0
if not exist .next\BUILD_ID set NEEDBUILD=1
if not "%CUR%"=="%BUILT%" set NEEDBUILD=1
if "%NEEDBUILD%"=="1" (
  echo Building the latest version, this takes a minute or two ...
  call npm install
  call npm run build
  if defined CUR echo %CUR%>.next\built-commit.txt
)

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
