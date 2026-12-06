@echo off
rem Builds the NKPS replacement Mochi SWFs (MochiLC.swf + services.swf).
rem Requires the Haxe compiler: set HAXE_EXE or put haxe.exe on PATH.
setlocal
cd /d "%~dp0"

if "%HAXE_EXE%"=="" set HAXE_EXE=haxe
if not exist "..\assets" mkdir "..\assets"

%HAXE_EXE% -cp src -main Main     -swf ..\assets\MochiLC.swf  -swf-version 11 -D no-traces
if errorlevel 1 goto :fail
%HAXE_EXE% -cp src -main StubMain -swf ..\assets\services.swf -swf-version 11 -D no-traces
if errorlevel 1 goto :fail

echo Built OK.
dir /b ..\assets\*.swf
exit /b 0

:fail
echo BUILD FAILED
exit /b 1
