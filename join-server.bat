@echo off
setlocal EnableDelayedExpansion
cd /d "%~dp0"

rem Apunta el co-op de BTD5 a un servidor compartido (el "Quick Match global").
rem Uso:  join-server.bat                 -> pregunta la IP o el dominio
rem       join-server.bat 1.2.3.4         -> sin preguntar
rem       join-server.bat 1.2.3.4 5577    -> y el puerto del lobby
rem       join-server.bat local           -> vuelve al lobby de tu propia PC

set "CFGDIR=%APPDATA%\Ninja Kiwi Archive\nkps"
set "CFG=%CFGDIR%\coop.json"

set "ADDR=%~1"
set "PORT=%~2"
if "%PORT%"=="" set "PORT=5577"

if /i "%ADDR%"=="local" goto local
if /i "%ADDR%"=="off" goto local

if "%ADDR%"=="" (
  echo.
  echo Conectar el co-op de BTD5 a un servidor compartido.
  echo.
  echo   Pega la IP o el dominio del servidor. Ejemplos:
  echo     1.2.3.4
  echo     coop.midominio.com
  echo.
  echo   Deja vacio y enter para volver al lobby de esta PC.
  echo.
  set /p ADDR=  Servidor: 
)

if "%ADDR%"=="" goto local
if /i "%ADDR%"=="local" goto local

set "VALID=1"
echo %ADDR%| findstr /r /c:"^[0-9A-Za-z._-]*$" >nul || set "VALID=0"
if "%VALID%"=="0" (
  echo ERROR: "%ADDR%" no parece una IP ni un dominio.
  pause
  exit /b 1
)

echo %PORT%| findstr /r /c:"^[0-9][0-9]*$" >nul || set "PORT=5577"
if %PORT% LSS 1 set "PORT=5577"
if %PORT% GTR 65535 set "PORT=5577"

if not exist "%CFGDIR%" mkdir "%CFGDIR%"

echo Escribiendo %CFG%
> "%CFG%" echo {
>> "%CFG%" echo   "mode": "remote",
>> "%CFG%" echo   "host": "%ADDR%",
>> "%CFG%" echo   "advertise": "",
>> "%CFG%" echo   "lobbyPort": %PORT%,
>> "%CFG%" echo   "policyPort": 843,
>> "%CFG%" echo   "gamePortBase": 8150
>> "%CFG%" echo }

echo.
echo Listo: el co-op va a usar %ADDR%:%PORT%
echo Abri el juego, anda a Co-op y elegi Quick Match o Join Private Match.
echo Para volver a tu propio lobby:  join-server.bat local
echo.
pause
exit /b 0

:local
if not exist "%CFGDIR%" mkdir "%CFGDIR%"
echo Escribiendo %CFG%  (lobby local)
> "%CFG%" echo {
>> "%CFG%" echo   "mode": "local",
>> "%CFG%" echo   "host": "127.0.0.1",
>> "%CFG%" echo   "advertise": "",
>> "%CFG%" echo   "lobbyPort": 5577,
>> "%CFG%" echo   "policyPort": 843,
>> "%CFG%" echo   "gamePortBase": 8150
>> "%CFG%" echo }
echo.
echo Listo: co-op en esta PC (127.0.0.1:5577).
if not "%NKA_PATH%"=="" echo Para dos PCs en tu LAN, en la que hospeda usa host "auto"
echo.
pause
exit /b 0
