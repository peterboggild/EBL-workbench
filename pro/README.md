# EBL Workbench — source

Project root: `00 VSCODE/EBL Workbench/` (moved out of the 10855 course folder 2026-10-02). The built page
`EBL Workbench.html` sits in the root, example projects in `projects/`, reference sims in `reference/`.

The design, decisions, gates and progress are in [DESIGN.md](DESIGN.md). This file only says
how to build and test.

## Build

```
node build.js                 # → ../EBL Workbench.html (single self-contained file, works from file://)
node build.js --dev out.html  # unminified, to another file
```

esbuild comes from `%LOCALAPPDATA%\ulam-build\node_modules`, which is shared with the ulam and
salmonella sims and kept outside Dropbox. Nothing is installed in this folder.

## Pro (the local backend with the native core)

```
powershell -File native\build.ps1             # native/*.cpp → desktop\bin\ebw-core.exe (WinLibs g++, static)
node desktop/server.mjs [--port 8095] [--no-open]   # what "Start EBL Workbench.cmd" runs
powershell -File tools\pro-package\build-pro.ps1     # → ..\dist\EBL-Workbench-Pro-windows-x64.zip (own node.exe inside)
node test/gp1-core.js        # the core = JavaScript (Monte Carlo, short range, solve, KOH), via the Pro transport
node test/gp2-pro-page.js    # the page served by Pro uses the core, and equals the file:// page
node test/probe-chip-pro.mjs control|contour   # ChipV11 whole chip through Pro (time, what ran on the core)
```

The HTML build is the same page: from file:// it never looks for a backend. Stop a running Pro window
before `native\build.ps1` (Windows keeps a running exe locked).

## Test (gates)

```
node test/run.js              # all gates
node test/run.js g0           # physics core only
node test/run.js g1l          # layout model + browser
node test/run.js g2 g2b g3    # exposure engine, PSF/Exposure tabs in the browser, correction
node test/run.js g0b          # PSF models (triple Gaussian, Gaussian + exponential, fit-to-table)
node test/run.js g5 g5b       # Fab Studio engine (voxel-identical to the standalone studio) and tab
node test/run.js g4 g4b       # Monte Carlo: physics vs ESTAR / Hunger–Küchler / Owen, transport, PSF tab
node test/run.js g5c          # regressions for the bugs found by the synthetic-user test
node test/run.js g5w          # controls held at the dose limit (overlaps), stats + Exposure panel row
node --max-old-space-size=20000 test/probe-worst.mjs "../ChipV11 2.gds" control   # where a big run's worst errors are
node test/run.js g7 g7b        # GDSII read/write: real CleWin + Beamfox files, hierarchy, paths, dialogs
node test/gds-dump.js f.gds   # what is in a GDS file (structures, elements, layer/datatype counts)

node test/usertest/session.js start novice   # synthetic-user harness (see test/usertest/REPORT.html)
```

- The browser gates drive the **built** file in headless Chrome (`test/cdp.js`, no puppeteer)
  and need `node build.js` first. Screenshots go to `test/out/`.
- The gates also read copies of the original sims in `../reference/` (`EBL Development simulator.html`,
  `Pattern Studio.html`, `Micro and nanofabrication studio v2.html`) and run their own code against
  the core. The originals live in the 10855 course folder (`EDU - COURSES/2026 10855/INTERACTIVE NOTES/sims/`);
  re-copy them here if they change there.

## Layout

```
src/core/      DOM-free: units, math, physics/, psf/, geom/, exposure/, pec/, fab/, mc/, project.js
src/ui/        browser UI: main.js (shell), dom.js, layout/editor.js, psf/, exposure/, fab/
src/workers/   exposure.worker.js, mc.worker.js (bundled separately, started from Blob URLs)
src/vendor/    clipper.cjs (polygon booleans, Boost licence)
test/          gate scripts g*-*.js, lib.js, cdp.js
template.html  page skeleton + CSS; build.js inlines the bundle at <!--BUNDLE-->
```
