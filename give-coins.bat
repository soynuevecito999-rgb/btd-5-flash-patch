@echo off
setlocal EnableExtensions EnableDelayedExpansion
title NKPS - monedas Mochi
cd /d "%~dp0"

set "DATA=%APPDATA%\Ninja Kiwi Archive\nkps\data.json"

set "AMOUNT=%~1"
if "%AMOUNT%"=="" set "AMOUNT=999999"
if /i "%AMOUNT%"=="max"   set "AMOUNT=999999999"
if /i "%AMOUNT%"=="reset" set "AMOUNT=5000"

rem --- validar que sea un numero ---
set "BAD="
for /f "delims=0123456789" %%i in ("%AMOUNT%") do set "BAD=%%i"
if defined BAD (
  echo  [ERROR] "%AMOUNT%" no es un numero.
  echo.
  echo  Uso:  give-coins.bat            ^(999999 por defecto^)
  echo        give-coins.bat 999        ^(la cantidad que quieras^)
  echo        give-coins.bat max        ^(999999999^)
  echo        give-coins.bat reset      ^(vuelve a 5000^)
  echo.
  pause
  exit /b 1
)

echo ============================================
echo  NKPS - monedas Mochi
echo ============================================
echo  Datos   : %DATA%
echo  Cantidad: %AMOUNT%
echo.

if not exist "%DATA%" (
  echo  [ERROR] No existe el fichero de datos.
  echo          Abre el juego una vez con NKPS instalado y vuelve a intentarlo.
  echo.
  pause
  exit /b 1
)

rem --- el servidor guarda en memoria mientras el juego corre; si no lo cierras,
rem     el siguiente guardado del juego revierte el cambio ---
tasklist /fi "imagename eq Ninja Kiwi Archive.exe" 2>nul | find /i "Ninja Kiwi Archive.exe" >nul
if not errorlevel 1 (
  echo  El juego esta abierto. Mientras siga abierto, sus datos en memoria
  echo  pueden sobreescribir el cambio. Hay que cerrarlo.
  echo.
  set "YN="
  set /p "YN=  Cerrar el juego ahora? [S/N] "
  if /i not "!YN!"=="S" (
    echo.
    echo  Cancelado. Cierra el juego y vuelve a ejecutar este script.
    echo.
    pause
    exit /b 1
  )
  taskkill /f /im "Ninja Kiwi Archive.exe" >nul 2>nul
  echo  Cerrado. Esperando a que suelte los ficheros...
  ping -n 4 127.0.0.1 >nul
)

rem --- copia de seguridad antes de tocar nada ---
for /f "tokens=1-3 delims=/: " %%a in ("%date%") do set "STAMP=%%c%%b%%a"
copy /y "%DATA%" "%DATA%.%STAMP%.bak" >nul
if errorlevel 1 (
  echo  [AVISO] No se pudo crear la copia de seguridad, sigo igualmente.
)

echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\set-coins.ps1" -Coins %AMOUNT%
if errorlevel 1 (
  echo.
  echo  [ERROR] No se pudo escribir el fichero de datos.
  echo.
  pause
  exit /b 1
)

echo.
echo  Listo. Abre el juego desde Steam para ver las monedas.
echo  Copia de seguridad: %DATA%.%STAMP%.bak
echo.
pause
exit /b 0
