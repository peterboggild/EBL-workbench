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
foreach ($f in 'package.json', 'build.js', 'template.html', 'DESIGN.md', 'README.md', 'modules.json', 'PLAN-ELECTRON-WASM.md', 'VERSION') { Copy-Item "$src\$f" "$pro\$f" -Force }
# the desktop app (Electron, PLAN-ELECTRON-WASM.md): main.mjs, run.mjs, package.mjs
New-Item -ItemType Directory -Force "$pro\electron" | Out-Null
Copy-Item "$src\electron\*.mjs" "$pro\electron\" -Force
# modules (DESIGN §12): their sources, built into the page by build.js and buildable as module files
# (until 2026-11-17 these were plugins/ and plugins.json: removed from the repo)
foreach ($old in "$pro\plugins", "$pro\plugins.json", "$pro\src\plugins") { if (Test-Path $old) { Remove-Item $old -Recurse -Force } }
if (Test-Path "$pro\modules") { Get-ChildItem "$pro\modules" -Recurse -File | Remove-Item -Force }
New-Item -ItemType Directory -Force "$pro\modules" | Out-Null
Copy-Item "$src\modules\*" "$pro\modules\" -Recurse -Force
Get-ChildItem "$pro\modules" -Directory -Recurse | Where-Object { $_.Name -in 'out', 'node_modules' } | Remove-Item -Recurse -Force   # run outputs
# tests and dev tools; test\out and test\usertest hold run outputs and are not copied
Get-ChildItem "$src\test" | Where-Object { $_.Name -notin 'out', 'usertest' } | Copy-Item -Destination "$pro\test\" -Recurse -Force
Get-ChildItem "$src\tools" | Where-Object { $_.Name -ne 'pro-package' } | Copy-Item -Destination "$pro\tools\" -Recurse -Force
Copy-Item "$src\tools\pro-package\*" "$pro\tools\pro-package\" -Force
Copy-Item "$wb\EBL Workbench.html" "$repo\ebl-workbench\app.html" -Force
# the example projects the repo carries (projects\), refreshed from EBL Workbench\projects (make-examples writes
# them there) - only those already in the repo, so a sync never publishes a project of one's own (2026-12-10: the
# SQUID project in the repo was left behind when its generator changed)
Get-ChildItem "$repo\projects" -Filter *.ebw.json | ForEach-Object { $s = Join-Path "$wb\projects" $_.Name; if (Test-Path -LiteralPath $s) { Copy-Item -LiteralPath $s -Destination $_.FullName -Force } }
Push-Location $repo
git status --short
Pop-Location
