@echo off
rem Correnti Mediterranee: installazione con doppio clic (Windows)
rem Installa Node.js in una cartella locale (.node\) se manca, poi tutte le dipendenze.
cd /d "%~dp0"
set NODE_MAJOR=24
echo == Correnti Mediterranee: installazione ==

set USA_SISTEMA=0
where node >nul 2>nul && for /f %%v in ('node -p "process.versions.node.split('.')[0]"') do if %%v GEQ %NODE_MAJOR% set USA_SISTEMA=1

if "%USA_SISTEMA%"=="1" (
  echo Node.js gia' presente.
) else (
  if not exist ".node\node.exe" (
    echo Scarico Node.js %NODE_MAJOR% per Windows...
    powershell -NoProfile -ExecutionPolicy Bypass -Command ^
      "$ErrorActionPreference='Stop';" ^
      "$base='https://nodejs.org/dist/latest-v%NODE_MAJOR%.x';" ^
      "$sums=(Invoke-WebRequest -UseBasicParsing \"$base/SHASUMS256.txt\").Content -split \"`n\";" ^
      "$line=$sums | Where-Object { $_ -match 'win-x64\.zip$' } | Select-Object -First 1;" ^
      "$hash,$file=($line -split '\s+');" ^
      "$zip=Join-Path $env:TEMP $file;" ^
      "Invoke-WebRequest -UseBasicParsing \"$base/$file\" -OutFile $zip;" ^
      "if((Get-FileHash $zip -Algorithm SHA256).Hash -ne $hash.ToUpper()){throw 'Download corrotto, riprova.'};" ^
      "Expand-Archive $zip -DestinationPath $env:TEMP\cm-node -Force;" ^
      "if(Test-Path .node){Remove-Item .node -Recurse -Force};" ^
      "Move-Item (Get-ChildItem $env:TEMP\cm-node -Directory | Select-Object -First 1).FullName .node;" ^
      "Remove-Item $zip, $env:TEMP\cm-node -Recurse -Force"
    if errorlevel 1 ( echo Installazione di Node.js non riuscita. & pause & exit /b 1 )
  )
  set "PATH=%~dp0.node;%PATH%"
)

echo Installo le dipendenze (puo' richiedere qualche minuto)...
call npm ci --no-audit --no-fund
if errorlevel 1 ( echo Installazione delle dipendenze non riuscita. & pause & exit /b 1 )
if not exist archivio\in-arrivo mkdir archivio\in-arrivo
if not exist archivio\registrati mkdir archivio\registrati
echo.
echo Fatto. Per aprire l'archivio fai doppio clic su avvia.bat
pause
