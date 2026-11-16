# Copy EBL Workbench's sources from this folder (the master copy) into the EBL Workbench repository
# (github.com/peterboggild/EBL-workbench, cloned in EBL Workbench\repo): its pro/ folder, which the
# GitHub workflow builds for Linux, macOS and Windows, and the built page into its ebl-workbench/app.html
# (the page every package ships). Then commit and push there.
#   powershell -File tools\pro-package\sync-repo.ps1
# (Until 2026-11-11 this wrote into the DEX site repo, dex-2dphys.github.io. It no longer does.)
$ErrorActionPreference = 'Stop'
$src = Resolve-Path (Join-Path $PSScriptRoot '..\..')                     # source\
$wb = Split-Path $src -Parent                                               # EBL Workbench\
$repo = Join-Path $wb 'repo'
$pro = Join-Path $repo 'pro'
if (-not (Test-Path (Join-Path $repo '.git'))) { throw "no clone at $repo (git clone https://github.com/peterboggild/EBL-workbench.git repo)" }
Copy-Item "$src\native\*.cpp", "$src\native\*.h", "$src\native\json.hpp", "$src\native\build.ps1" "$pro\native\" -Force
Copy-Item "$src\desktop\*.mjs" "$pro\desktop\" -Force
Get-ChildItem "$pro\src" -Recurse -File | Remove-Item -Force
Copy-Item "$src\src\*" "$pro\src\" -Recurse -Force
foreach ($f in 'package.json', 'build.js', 'template.html', 'DESIGN.md', 'README.md', 'plugins.json') { Copy-Item "$src\$f" "$pro\$f" -Force }
# plugins (DESIGN §12): their sources, built into the page by build.js and buildable as stand-alone files
if (Test-Path "$pro\plugins") { Get-ChildItem "$pro\plugins" -Recurse -File | Remove-Item -Force }
New-Item -ItemType Directory -Force "$pro\plugins" | Out-Null
Copy-Item "$src\plugins\*" "$pro\plugins\" -Recurse -Force
Get-ChildItem "$pro\plugins" -Directory -Recurse | Where-Object { $_.Name -in 'out', 'node_modules' } | Remove-Item -Recurse -Force   # run outputs
# tests and dev tools; test\out and test\usertest hold run outputs and are not copied
Get-ChildItem "$src\test" | Where-Object { $_.Name -notin 'out', 'usertest' } | Copy-Item -Destination "$pro\test\" -Recurse -Force
Get-ChildItem "$src\tools" | Where-Object { $_.Name -ne 'pro-package' } | Copy-Item -Destination "$pro\tools\" -Recurse -Force
Copy-Item "$src\tools\pro-package\*" "$pro\tools\pro-package\" -Force
Copy-Item "$wb\EBL Workbench.html" "$repo\ebl-workbench\app.html" -Force
Push-Location $repo
git status --short
Pop-Location
