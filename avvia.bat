@echo off
rem Correnti Mediterranee: avvio con doppio clic (Windows)
cd /d "%~dp0"
if exist ".node\node.exe" set "PATH=%~dp0.node;%PATH%"
if not exist node_modules ( echo Prima fai doppio clic su installa.bat & pause & exit /b 1 )
echo Archivio in avvio (chiudi questa finestra per fermarlo)
rem Il server apre da solo il browser (Chrome o Edge se ci sono) sulla porta giusta
set CM_APRI=1
call npm start
