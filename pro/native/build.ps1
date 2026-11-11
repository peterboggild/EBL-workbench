# Build the EBL Workbench Pro native core: desktop\bin\ebw-core.exe (Windows, MinGW-w64 g++, static).
#   powershell -File native\build.ps1
# The flags matter: -fno-fast-math and -ffp-contract=off keep every floating-point operation as the
# page's JavaScript does it, so the core's results are the page's to the bit (gates gp-*).
# A backend that is running holds the exe open: stop the Pro window first (or the copy fails).
$ErrorActionPreference = 'Stop'
$src = $PSScriptRoot
$out = Join-Path (Split-Path $src -Parent) 'desktop\bin'
$mingw = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages" -Directory -Filter 'BrechtSanders.WinLibs*' -ErrorAction SilentlyContinue |
         ForEach-Object { Join-Path $_.FullName 'mingw64\bin' } | Where-Object { Test-Path "$_\g++.exe" } | Select-Object -First 1
if (-not $mingw) { throw "no WinLibs g++ found (winget install BrechtSanders.WinLibs.POSIX.UCRT)" }
$env:PATH = "$mingw;$env:PATH"
New-Item -ItemType Directory -Force $out | Out-Null
$tmp = Join-Path $env:TEMP 'ebw-core-build.exe'
Write-Host "compiling ebw-core ..."
& "$mingw\g++.exe" -std=c++17 -O3 -fno-fast-math -ffp-contract=off -fopenmp -static -static-libgcc -static-libstdc++ -Wall `
  -I"$src" -o $tmp "$src\core-main.cpp" "$src\mc.cpp" "$src\sr.cpp" "$src\pec.cpp" "$src\koh.cpp"
if ($LASTEXITCODE) { throw "compile failed" }
Copy-Item $tmp (Join-Path $out 'ebw-core.exe') -Force
Write-Host ("built {0} ({1:N0} bytes)" -f (Join-Path $out 'ebw-core.exe'), (Get-Item (Join-Path $out 'ebw-core.exe')).Length)
