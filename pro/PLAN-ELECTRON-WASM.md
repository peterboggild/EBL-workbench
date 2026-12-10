# EBL Workbench: Electron for Pro, the C++ core as WebAssembly for the browser

Peter, 2026-12-10: "get started on the Electron for Pro approach and WebAssembly… will it still work for Apple
computers? If not, there has to be a browser version that can run on iOS Safari."

## Where things stand
- **The browser version** (one HTML page; GitHub Pages and the HTML zip): all physics in JavaScript, spread over
  Web Workers (Monte Carlo: threads − 1; correction helpers: threads − 2).
- **Pro** (zip per platform): the same page, served by a Node backend (`desktop/server.mjs`) that the user starts
  with a `.cmd` / `.command` / `.sh` and that opens the default browser; heavy kernels in a native C++ core
  (`native/`, 1 640 lines, OpenMP): Monte Carlo, short-range operator, the correction's solve, KOH.

## Apple
| | macOS (Intel, Apple Silicon) | iPhone / iPad (iOS, iPadOS) |
|---|---|---|
| Pro today | yes (arm64 build; `xattr` once, unsigned) | no — no Node, no native processes |
| Electron Pro | yes (Electron builds for both; unsigned → right-click Open once, or sign + notarise with an Apple Developer ID) | no — Apple allows no Electron on iOS |
| Browser version | Safari, Chrome, Firefox | Safari (all iOS browsers are WebKit) |
| WebAssembly | every current browser | Safari since iOS 11; threads (SharedArrayBuffer) need cross-origin isolation |

So the browser version remains the way onto an iPhone or iPad, and must keep working in WebKit: stage W0 checks it.

## Stages
**E — Electron for Pro** (the same page and backend; no browser, a real app window)
- **E1** (2026-12-10) the app from source: `electron/main.mjs` starts `desktop/server.mjs` as a child on Electron's
  own Node (`ELECTRON_RUN_AS_NODE`), on a free port, waits for it, opens the page in a window; one instance; quitting
  stops the backend and its native core; downloads get a Save dialog. Build folder outside Dropbox
  (`%LOCALAPPDATA%\ebl-workbench-electron`, like DTU Science Writer). `node electron/run.mjs` starts it.
- **E2** packaging with electron-builder: Windows (portable + installer), macOS (dmg, arm64 + x64), Linux (AppImage);
  the native core and the page inside; CI matrix in the EBL repo replacing the zip packages (keep the zips one release).
- **E3** native menus and file dialogs (Open/Save project, Import/Export GDS through the OS dialog), file association
  for `.ebw.json`, recent files.
- **E4** self-update from the GitHub releases (electron-updater, as DTU Planner); signing: Windows (Smart App Control!)
  and macOS notarisation need certificates — Peter's decision.

**W — the C++ core as WebAssembly** (one C++ source for Pro and the browser)
- **W0** the browser version in WebKit (Safari's engine) with iPhone / iPad screens: what breaks today.
- **W1** toolchain: Emscripten (emsdk in `%LOCALAPPDATA%`, CI: setup-emsdk); compile the core's kernels without
  OpenMP (`ompcompat.h` already makes them serial) behind a small C API (no JSON transport).
- **W2** the Monte Carlo kernel in WebAssembly inside each MC worker (one instance per worker, so the browser keeps all
  its threads); gate: the same PSF as the JavaScript MC within its error; measure the speed-up.
- **W3** the short-range operator and the solve in the correction helpers; KOH level set.
- **W4** only then remove a JavaScript kernel, when its WebAssembly twin has run a release as the default.
- Threads inside one WebAssembly instance (pthreads) need cross-origin isolation (COOP/COEP headers), which GitHub Pages
  cannot send and `file://` cannot have; the worker-per-instance design avoids needing them.

## Progress
- **2026-12-10 pro-v1.10 released** (Fab Studio playback) before this work started.
- **E1 done** — `electron/main.mjs`, `electron/run.mjs`; gate **GE1** (6): the window opens in ≈ 1 s on the Pro
  backend (22 threads, 20 helpers) with the native core, the page reaches the core from inside the app, a second launch
  hands over to the first, quitting leaves no backend and no `ebw-core` behind. Window title is the app's own.
- **W0 done** — gate **GW0** (12): the browser version in WebKit 26 (Playwright) as iPad Pro 11 and iPhone 15 Pro,
  served from a non-local https origin as GitHub Pages serves it: every tab, the SQUID contact flow replayed and
  stepped back, the wafer correction (workers inside workers, 7 s, the same 85 k fragments as Chrome), a Monte Carlo
  PSF; no errors. WebAssembly yes, SharedArrayBuffer no (not cross-origin isolated) — as planned. Fixed on the way:
  the page asked every visitor's server for `/api/ebw/hello` (a 404 in the console on GitHub Pages and every
  iPhone); it now asks only when served from this computer, where Pro listens.
- **W1 started** — Emscripten (emsdk "latest") in `%LOCALAPPDATA%\emsdk`; `mc.cpp`, `sr.cpp`, `pec.cpp`, `koh.cpp`
  compile to WebAssembly objects unchanged (`em++ -O3 -std=c++17`; run `upstream/emscripten/em++.exe` with
  `EM_CONFIG=%LOCALAPPDATA%\emsdk\.emscripten`). Next: the small C API per kernel, then W2 (Monte Carlo in the MC
  workers) with its gate against the JavaScript Monte Carlo.
- Next for E: E2 packaging (electron-builder, CI matrix: Windows, macOS arm64 + x64, Linux).
- **E2 in progress (paused 2026-12-10 for Peter's lunch).** Done: `electron/package.mjs` (electron-builder 26.18.0 in the
  build folder; from the assembled Pro folder → resources/ebw, its Node left out; Windows nsis + zip, macOS dmg ad-hoc
  signed in afterPack, Linux AppImage); `main.mjs` knows the installed layout (resources/ebw, backend in its app/);
  sync-repo.ps1 copies electron/ and this plan. Built here from `tools/assemble.mjs` output: installer 399 MB, zip
  432 MB; GE1 on the packaged exe (`EBW_APP_EXE=…/win-unpacked/EBL Workbench Pro.exe`) 6/6 — first start 18.8 s
  (Windows checking a new unsigned program), second 1.0 s; Smart App Control did not block it.
  **Next:** CI — in pro-release.yml's build job after "Assemble the package": npm install electron@45.4.1 +
  electron-builder@26.18.0, `node pro/electron/package.mjs --stage "stage/EBL Workbench Pro" --version <tag> --out
  dist-app`, upload dist-app/*.{exe,zip,dmg,AppImage} as a second artifact; the release job attaches them beside the
  zips. Then W2 (Monte Carlo in WebAssembly in the MC workers). The repo clone holds synced but uncommitted changes
  (local.js probe fix, electron/, the plan, GE1, GW0).
- **W2 done (2026-12-10)** — `native/wasm-mc.cpp` (3 C calls around the core's own `mc::Transport`: init from the
  same JSON payload as the core's mcInit, batches → the same merged result as its mcBatches, error) +
  `tools/build-wasm.mjs` (em++ -O3, MODULARIZE, SINGLE_FILE, worker env) → `src/workers/wasm/ebw-mc.cjs` (245 kB,
  generated, committed: building the page needs no Emscripten). `mc.worker.js` starts it per worker (falls back to
  JavaScript and says so), `mcrun.js` merges with addAggregate and records the engine; PSF tab: **Engine** (C++
  WebAssembly default / JavaScript); the result's meta says which ran ('native' in Pro). Page +394 kB.
  Gate **GW2** (9): same seed, 40 000 electrons at 100 kV on CSAR/SiO₂/Si: η_BSE 0.1566 both, β 29.33 µm both, PSF
  curve bin by bin 0.00 σ — the C++ reproduces the JavaScript trajectories; **× 3.08** (15 400 → 47 400 e⁻/s, 21
  workers); WebKit as iPad: WebAssembly, the same physics, 40 300 e⁻/s on 8 threads. G4, G4b, G0b, G2b, GP1, GP2 clear.
