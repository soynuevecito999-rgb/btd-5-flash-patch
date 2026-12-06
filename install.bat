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

if not exist "%GAME%\resources\app.asar" (
  echo ERROR: no existe "%GAME%\resources\app.asar"
  pause
  exit /b 1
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

echo.
echo Instalando servidor privado NKPS en:
echo   %GAME%
echo.

echo [1/3] Copiando servidor...
if not exist "%GAME%\resources\nkps" mkdir "%GAME%\resources\nkps"
if not exist "%GAME%\resources\nkps\assets" mkdir "%GAME%\resources\nkps\assets"
copy /y "%ROOT%src\patch\server.js" "%GAME%\resources\nkps\server.js" >nul
copy /y "%ROOT%src\patch\coop.js" "%GAME%\resources\nkps\coop.js" >nul
copy /y "%ROOT%src\patch\router.js" "%GAME%\resources\nkps\router.js" >nul
copy /y "%ROOT%src\patch\package.json" "%GAME%\resources\nkps\package.json" >nul
copy /y "%ROOT%assets\MochiLC.swf" "%GAME%\resources\nkps\assets\MochiLC.swf" >nul
copy /y "%ROOT%assets\services.swf" "%GAME%\resources\nkps\assets\services.swf" >nul

echo [2/3] Parcheando app.asar (backup: app.asar.nkps-backup)...
powershell -NoProfile -ExecutionPolicy Bypass -File "%ROOT%tools\patch-asar.ps1" -Asar "%GAME%\resources\app.asar"
if errorlevel 1 (
  echo.
  echo FALLO al parchear app.asar.
  pause
  exit /b 1
)

echo [3/3] Verificando...
if not exist "%GAME%\resources\nkps\server.js" (
  echo ERROR: falta resources\nkps\server.js
  pause
  exit /b 1
)
if not exist "%GAME%\resources\nkps\coop.js" (
  echo ERROR: falta resources\nkps\coop.js
  pause
  exit /b 1
)

echo.
echo Listo. Abri el juego desde Steam.
echo El servidor arranca solo con el juego en http://127.0.0.1:8099
echo Logs: %%APPDATA%%\Ninja Kiwi Archive\nkps\logs\requests.log
echo Co-op BTD5: %%APPDATA%%\Ninja Kiwi Archive\nkps\logs\coop.log  (estado: /nkapi/coop)
echo.
echo Co-op entre PCs distintas:  join-server.bat  (apunta a un servidor compartido)
echo Para quitar todo: uninstall.bat
pause
