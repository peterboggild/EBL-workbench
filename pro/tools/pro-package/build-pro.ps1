# Assemble EBL Workbench Pro for Windows as one self-contained folder, and zip it:
#   EBL Workbench Pro\
#     Start EBL Workbench Pro.cmd     double-click: starts the backend, opens the Workbench in the browser
#     EBL Workbench.html              the page (the same build as the HTML version)
#     EBL Workbench Pro.ico, README.txt, tutorial\videos\*.mp4
#     app\desktop\*.mjs, app\desktop\bin\ebw-core.exe     the backend and the native core
#     app\src\...                     the JavaScript the backend runs (the page's own core code)
#     app\node\node.exe               a Node runtime, so nothing has to be installed
#   → ..\..\..\dist\EBL-Workbench-Pro-windows-x64.zip   (and the folder in %TEMP%\ebw-pro)
#
#   powershell -File tools\pro-package\build-pro.ps1 [-NoZip]
# Build the page (node build.js) and the core (native\build.ps1) first.
param([switch]$NoZip)
$ErrorActionPreference = 'Stop'
$src = Resolve-Path (Join-Path $PSScriptRoot '..\..')           # source\
$wb = Split-Path $src -Parent                                     # EBL Workbench\
$stage = Join-Path $env:TEMP 'ebw-pro'
$pkg = Join-Path $stage 'EBL Workbench Pro'
if (Test-Path $pkg) { Get-ChildItem $pkg -Recurse -File | Remove-Item -Force; Get-ChildItem $pkg -Recurse -Directory | Sort-Object FullName -Descending | Remove-Item -Force }
New-Item -ItemType Directory -Force "$pkg\app\desktop\bin", "$pkg\app\node", "$pkg\tutorial\videos" | Out-Null

$core = Join-Path $src 'desktop\bin\ebw-core.exe'
if (-not (Test-Path $core)) { throw "no native core: run native\build.ps1" }
$node = (Get-Command node -ErrorAction Stop).Source

Copy-Item (Join-Path $wb 'EBL Workbench.html') $pkg
if (Test-Path (Join-Path $wb 'EBL Workbench Pro.ico')) { Copy-Item (Join-Path $wb 'EBL Workbench Pro.ico') $pkg }
Copy-Item (Join-Path $wb 'tutorial\videos\*.mp4') "$pkg\tutorial\videos"
Copy-Item (Join-Path $src 'desktop\*.mjs') "$pkg\app\desktop"
Copy-Item $core "$pkg\app\desktop\bin"
Copy-Item (Join-Path $src 'src') "$pkg\app\src" -Recurse
Copy-Item (Join-Path $src 'package.json') "$pkg\app"
Copy-Item $node "$pkg\app\node\node.exe"

@'
@echo off
title EBL Workbench Pro
rem Starts the EBL Workbench Pro backend (on this computer only, 127.0.0.1) and opens the Workbench
rem in the browser. Keep this window open while you work; closing it stops the backend.
cd /d "%~dp0app"
set "NODE=%~dp0app\node\node.exe"
if not exist "%NODE%" set "NODE=node"
"%NODE%" desktop\server.mjs %*
if errorlevel 1 pause
'@ | Set-Content "$pkg\Start EBL Workbench Pro.cmd" -Encoding ascii

$ver = (& $node --version)
@"
EBL Workbench Pro - electron-beam lithography from layout to resist profile, for real e-beam work.

Start: double-click 'Start EBL Workbench Pro.cmd'. A console window opens (keep it open while you
work; close it to stop the Workbench) and the Workbench opens in your browser.

Pro is the same Workbench as the HTML version, with the heavy parts on this computer:
  - Monte Carlo, the short-range operator, the proximity-correction solve and KOH etching run in a
    native multithreaded core (app\desktop\bin\ebw-core.exe), on all processor cores;
  - the fractured correction of whole chips uses the computer's memory, not a browser tab's.
Results are the same as in the HTML version.

Nothing is installed and nothing leaves the computer: the backend listens on 127.0.0.1 only.
Projects are saved with Save / Save as... (downloads folder) and opened with Open...
Included: Node.js $ver (app\node, MIT licence) to run the backend.
"@ | Set-Content "$pkg\README.txt" -Encoding utf8

$size = (Get-ChildItem $pkg -Recurse -File | Measure-Object Length -Sum).Sum
Write-Host ("assembled {0}: {1} files, {2:N0} MB" -f $pkg, (Get-ChildItem $pkg -Recurse -File).Count, ($size / 1MB))
if (-not $NoZip) {
  $dist = Join-Path $wb 'dist'; New-Item -ItemType Directory -Force $dist | Out-Null
  $zip = Join-Path $dist 'EBL-Workbench-Pro-windows-x64.zip'
  if (Test-Path $zip) { Remove-Item $zip -Force }
  Compress-Archive -Path $pkg -DestinationPath $zip -CompressionLevel Optimal
  Write-Host ("zipped {0} ({1:N0} MB)" -f $zip, ((Get-Item $zip).Length / 1MB))
}
