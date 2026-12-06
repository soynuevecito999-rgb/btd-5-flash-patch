@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

set "ROOT=%~dp0"
set "GAME=%NKA_PATH%"
if "%GAME%"=="" set "GAME=C:\Program Files (x86)\Steam\steamapps\common\Ninja Kiwi Archive"
if not exist "%GAME%\Ninja Kiwi Archive.exe" (
  if exist "D:\SteamLibrary\steamapps\common\Ninja Kiwi Archive\Ninja Kiwi Archive.exe" set "GAME=D:\SteamLibrary\steamapps\common\Ninja Kiwi Archive"
)
if not exist "%GAME%\Ninja Kiwi Archive.exe" (
  if exist "E:\SteamLibrary\steamapps\common\Ninja Kiwi Archive\Ninja Kiwi Archive.exe" set "GAME=E:\SteamLibrary\steamapps\common\Ninja Kiwi Archive"
)
if not exist "%GAME%\Ninja Kiwi Archive.exe" (
  echo No encontre Ninja Kiwi Archive.
  set /p GAME=  Pega la ruta de la carpeta del juego: 
)

rem ---- admin only if the game folder refuses writes ----
set "WTEST=%GAME%\resources\.nkps_wtest"
del /q "%WTEST%" >nul 2>&1
>nul 2>&1 break>"%WTEST%"
if exist "%WTEST%" (
  del /q "%WTEST%" >nul 2>&1
  set "NEED_ADMIN=0"
) else (
  set "NEED_ADMIN=1"
)
if "%NEED_ADMIN%"=="1" (
  net session >nul 2>&1
  if errorlevel 1 (
    echo La carpeta del juego es de solo lectura: pidiendo permisos de administrador...
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b
  )
)

powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%tools\patch-asar.ps1" -Asar "%GAME%\resources\app.asar" -Restore

if exist "%GAME%\resources\nkps" rmdir /s /q "%GAME%\resources\nkps"

echo.
echo Desinstalado. El juego volvio a su estado original.
echo (Los logs y datos quedan en %%APPDATA%%\Ninja Kiwi Archive\nkps)
pause
