@echo off
rem Starts OmniChat Bridge with the Python on this computer. Keep this window open while you use OmniChat.
cd /d "%~dp0"
if not exist "%~dp0server.py" (
  echo This was opened from inside the zip. Extract the whole zip first, then open
  echo Start OmniChat Bridge from the extracted folder.
  echo.
  pause
  exit /b 1
)
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 server.py %*
) else (
  where python >nul 2>nul
  if errorlevel 1 (
    echo Python isn't installed. Get it from https://www.python.org/downloads/
    echo During setup, tick "Add python.exe to PATH", then open this again.
  ) else (
    python server.py %*
  )
)
echo.
pause
