@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

rem Quita Adobe Flash Player del sistema SIN romper Ninja Kiwi Archive.
rem El juego usa su propia copia privada del plugin en:
rem   %APPDATA%\Ninja Kiwi Archive\flash\system\pepflashplayer.dll
rem Si esa copia no existe, este script la crea antes de desinstalar nada, y
rem guarda un backup en backup\pepflashplayer.dll por si hiciera falta volver.

net session >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

set "PRIV=%APPDATA%\Ninja Kiwi Archive\flash\system\pepflashplayer.dll"
set "FL32=C:\Windows\SysWOW64\Macromed\Flash"
set "FL64=C:\Windows\System32\Macromed\Flash"
set "UNINST="

echo.
echo 1) Verificando la copia privada de Flash que usa el Archive...
if exist "%PRIV%" (
  echo    OK: ya existe
  echo        %PRIV%
  goto paso2
)
if exist "%FL64%\pepflashplayer64_32_0_0_465.dll" (
  if not exist "%APPDATA%\Ninja Kiwi Archive\flash\system" mkdir "%APPDATA%\Ninja Kiwi Archive\flash\system"
  copy /y "%FL64%\pepflashplayer64_32_0_0_465.dll" "%PRIV%" >nul
  echo    Copiada desde el sistema (64 bits).
  goto paso2
)
if exist "%FL32%\pepflashplayer32_32_0_0_465.dll" (
  if not exist "%APPDATA%\Ninja Kiwi Archive\flash\system" mkdir "%APPDATA%\Ninja Kiwi Archive\flash\system"
  copy /y "%FL32%\pepflashplayer32_32_0_0_465.dll" "%PRIV%" >nul
  echo    Copiada desde el sistema (32 bits).
  goto paso2
)
echo    ERROR: no encuentro el plugin ni en el sistema ni en el juego.
echo    Abri el Archive una vez y volve a ejecutar este script.
pause
exit /b 1

:paso2
if not exist "%~dp0backup" mkdir "%~dp0backup"
if not exist "%~dp0backup\pepflashplayer.dll" copy /y "%PRIV%" "%~dp0backup\pepflashplayer.dll" >nul

echo.
echo 2) Localizando el desinstalador de Adobe Flash...
for %%F in ("%FL32%\FlashUtil32_*_pepper.exe") do if exist "%%~fF" set "UNINST=%%~fF"
if not defined UNINST for %%F in ("%FL64%\FlashUtil64_*_pepper.exe") do if exist "%%~fF" set "UNINST=%%~fF"
if not defined UNINST (
  echo    No hay desinstalador de Adobe registrado: ya esta limpio.
  goto punto4
)
echo    %UNINST%

echo.
echo 3) Desinstalando Adobe Flash Player PPAPI...
call :silent
if exist "%FL32%\pepflashplayer32_*.dll" goto interactivo
if exist "%FL64%\pepflashplayer64_*.dll" goto interactivo
echo    Desinstalacion silenciosa OK.
goto punto4

:interactivo
echo    La desinstalacion silenciosa no borro los archivos.
echo    Se abre el desinstalador de Adobe: elegi "Uninstall".
start "" /wait "%UNINST%" -maintain pepperplugin

:punto4
echo.
echo 4) Limpieza de restos...
if exist "%FL64%" rmdir /s /q "%FL64%" 2>nul
if exist "%FL32%" rmdir /s /q "%FL32%" 2>nul

echo.
echo 5) Comprobando que el Archive sigue teniendo su Flash...
if exist "%PRIV%" (
  echo    OK: %PRIV%
) else (
  echo    ATENCION: falta la copia privada. Restaurando desde el backup...
  if exist "%~dp0backup\pepflashplayer.dll" copy /y "%~dp0backup\pepflashplayer.dll" "%PRIV%" >nul
  if exist "%PRIV%" (echo    Restaurada.) else (echo    No hay backup: reinstala Adobe Flash y volve a ejecutar.)
)

echo.
echo Listo. El Archive usa su propia copia del plugin, no la del sistema.
echo Verifica abriendo un juego desde Steam.
pause
exit /b 0

:silent
rem Adobe no documenta -uninstall para PPAPI, pero el helper lo acepta en
rem algunas versiones y evita el dialogo. Si no hace nada, se cae al modo
rem interactivo de arriba.
"%UNINST%" -uninstall pepperplugin
ping -n 16 127.0.0.1 >nul
exit /b 0
