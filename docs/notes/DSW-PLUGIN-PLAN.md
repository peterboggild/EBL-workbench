# EBL Workbench as a DSW plugin — plan

Started 2026-10-02. Peter: *"make a DSW plugin with exact same user interface (plan a check of
this), but taking into account larger speed and memory, everywhere compromises were made in the
HTML version. If that does not fit, make a standalone executable."*

This is DESIGN.md stage 8 ("C++ backend … DSW native"), and D8 already put the slow parts behind
swappable async interfaces. That seam is what makes "exactly the same UI" achievable by
construction rather than by imitation.

## 1. Does DSW fit? Yes — no standalone needed

Checked against the host source (`dex-2dphys.github.io/dsw/src/host.cpp`, `net.cpp`):

| need | DSW | verdict |
|---|---|---|
| serve one big HTML page | `/plugins/<id>/ui/index.html` | fine |
| page → core: project (up to ~50 MB of JSON for the 390k-shape file) | text WebSocket message, 256 MB cap | fine |
| core → page: small results | JSON text via `poll_message` | fine |
| core → page: Float32 rasters / dose maps (up to 2048² = 16 MB) | only the `render()` "frame" (DXF1 + w + h + bytes) — arbitrary bytes, as 2DMD already does | fine, with one trap below |
| heavy parallel compute | the core owns its threads (OpenMP) | fine |
| file save/load, downloads, GDS import | unchanged browser behaviour | fine |

**The trap:** when `render()` returns 0 the host sends *nothing*, and `dex.js` then waits for that
frame forever (`frameInFlight` never clears). So the page does **not** use dex.js' frame pump: it
opens its own WebSocket to `/ws/ebl-workbench` and sends `"f"` only when the core has announced a
binary result. A standalone executable would buy nothing the plugin lacks and would duplicate the
host's web server and launcher.

## 2. Architecture: same page, different transport

```
            ┌───────────────── the SAME bundle (src/ui/main.js), built twice ───────────────┐
 HTML build │ exposure client ──► Web Worker (exposure.worker.js)   MC runner ──► N workers  │
 DSW build  │ exposure client ──► native core if it supports the request, else Web Worker    │
            │ MC runner        ──► native core if supported, else N workers                  │
            └───────────────────────────────────────────────────────────────────────────────┘
```

- `node build.js --dsw <bundle>/ui/index.html` builds the same `main.js` with
  `__BACKEND__ = "dsw"`. Every DOM node, style and handler is the same code.
- The core announces `{t:"hello", supports:[...request types...], limits:{...}}` on connect.
  The client routes a request natively only if its type is listed; everything else stays on the
  JS worker. **So every phase can land alone and nothing regresses while porting.**
- Native protocol = the exposure worker's protocol verbatim (`project`, `raster`, `points`,
  `correct`, `fracture`, `wiener`, `info`) plus the MC worker's (`init`, `batch`), wrapped as
  `{t:"req", id, type, ...}` → `{t:"res", id, ok, result}` / `{t:"progress", id, p}`.
  Binary parts: `{t:"res", …, bin:[{key, offset, count}]}` then one frame `EBW1`+id+Float32 data.

## 3. Where the HTML compromised, and what the native core lifts

Inventory from the source (`grep` for caps/budgets) and DESIGN.md §5.5, §5.6, §7.3:

| # | compromise in the HTML | where | native target |
|---|---|---|---|
| C1 | long-range grid capped at **1800 cells** per side (cell grows on big chips) | `exposure/longrange.js` `lrGridFor(maxCells=1800)` | 8192, multithreaded FFT |
| C2 | short-range tiles capped at **2048²**, ≤ 4 live, 16 MB each | DESIGN §5.6 | 8192², no live cap |
| C3 | Exposure raster choices up to **1024**, single worker thread | `exposuretab.js` `exWN` | up to 4096, all cores |
| C4 | 3D surface compute up to **2048²** | `ex3Res` | compute any size; *drawing* stays capped by the GPU's MAX_TEXTURE_SIZE |
| C5 | fractured PEC on the heavy pattern ~**40 s** | `pec/fractured.js` | multithreaded, target < 5 s |
| C6 | per-shape correction iterations in one worker | `pec/pershape.js` | multithreaded |
| C7 | Monte Carlo ~26–28 k e⁻/s/core in JS, 1 % tail target, default max 100 k | `mc/*`, `psftab` | native ×4–10/core; default 0.3 % / 10⁶ e⁻ |
| C8 | Fab 3D budget **300 × 300**, 2D **5000 columns**, **150 slices**, **6000 rows** | `fab/device.js`, `fab/engine.js`, `fabtab.js` | 1000 × 1000, 20 000 columns, 1000 slices, 50 000 rows |
| C9 | autosave leaves writing data out (localStorage size) | `main.js` | autosave everything to disk via the core |
| C10 | Pattern Studio draw budgets (25 000 elements/frame, 20 000 outlines) | `layout/editor.js`, `common/outline.js` | **kept**: these are canvas-drawing limits, not compute |

Lifted limits change **values** in a few controls (option lists, defaults, max attributes).
Those are the only intended UI differences, and the check (§4) lists them explicitly.

## 4. The check: "exactly the same user interface"

Three independent checks, each able to fail on its own:

1. **DOM signature diff.** Boot both builds, visit every tab and open every menu/panel; dump a
   signature of the whole DOM (tag, id, class, attributes, option lists, label text, geometry of
   every control rounded to 1 px). The diff must equal the declared allowance list
   (`test/dsw-allowed-diffs.json` — the C1–C9 value changes, nothing else).
2. **Pixel diff.** Screenshot every tab in both builds at the same window size; the difference
   must be zero outside the allowance list's regions.
3. **Behaviour.** Run the existing browser gates (`g1l`, `g2b`, `g4b`, `g5b`, `g5m`, `g7b`, `g8`)
   unchanged against the DSW page (`EBW_URL=http://127.0.0.1:8090/plugins/ebl-workbench/ui/index.html`).
   They drive `window.__workbench`, so passing them means the same controls do the same things.

Plus, per native request type, **numerical parity**: the same request answered by the JS worker
and by the core on the gate fixtures, compared field by field (tolerance stated per quantity),
and for every lifted limit, a test that the bigger case now runs, with time and memory measured.

## 5. Phases

| phase | delivers | check |
|---|---|---|
| **P0** | bundle `DSW/Plugins/Nanofabrication/ebl-workbench/`, DSW build of the page, the hybrid transport, a core that says hello and supports nothing yet (so the page runs entirely on its JS workers) | DOM diff = empty, pixel diff = 0, all browser gates pass in DSW |
| **P1** | native exposure engine: `project`, `raster`, `points`, `info` (C1–C4) | parity vs JS on G2 fixtures; 4096 raster and 8192 LR grid measured |
| **P2** | native corrections: `correct`, `wiener`, `fracture` (C5, C6) | parity vs JS on G3/G5p; heavy-pattern timing |
| **P3** | native Monte Carlo (C7) | G4 physics checks on the native result; e⁻/s measured |
| **P4** | native Fab engine, bigger budgets (C8) | G5 parity; 1000×1000 3D build measured |
| **P5** | disk autosave and project folder (C9) | session round trip |

## 6. Progress log

### 2026-10-02 — P0: bundle, transport, identity check

- **Bundle** `00 VSCODE/DSW/Plugins/Nanofabrication/ebl-workbench/`: `dex.json`, `ebl-workbench.dll`
  (MinGW static, 0.85 MB), `ui/index.html` (the DSW build of the page), `ui/tutorial/videos/`
  (mirrored, 61 MB), `src/plugin.cpp` + `dex_plugin.h` + `json.hpp` (nlohmann 3.12 as shipped
  with LAMMPS — namespace `nlohmann_lmp`), `test/build.ps1` (both pages in one run, so they carry
  the same stamp; video mirror; DLL link and rename-swap).
- **Page side**: `src/ui/native.js` (own WebSocket, hello, request/response, binary frames),
  `src/ui/exposure/client.js` now hybrid (native if supported, worker otherwise), `build.js
  --dsw=<path>`, `window.__workbench.backend / native`. The HTML build is unchanged in behaviour:
  `nativeCore()` returns null there and no socket is ever opened.
- **Two DSW traps found and handled**:
  1. the host coalesces frame requests (`frames_wanted.exchange(0)`: several `"f"` = one frame),
     so five requests in flight got fewer than five frames and hung. The page keeps exactly one
     frame request outstanding and asks again after each frame while more are owed.
  2. the host served `.mp4` as octet-stream with no Range, so `<video>` played but could not
     seek (asked 40 s, stayed at 1.5 s). **Host patched** (`dsw/src/main.cpp`, `net.cpp`):
     `video/mp4`, `Accept-Ranges`, 206 / 416. Seek then lands at 41.5 s. Uncommitted in the site
     repo, and the running host on :8090 is still the old binary — the new one was tested on :8099.
- **Gates** (DSW gates are `gd*`, outside `run.js` because they need a host; they skip without one):
  - `gd0-transport.js` — 10 checks: hello, 0 / 1 / 1 000 / 1 M / 4 M floats intact (4 M in 72 ms),
    five concurrent requests, clean rejection of unknown types.
  - `gd1-identity.js` — every tab and every tutorial menu, DOM signature + pixel diff, 20 checks,
    **ALL CLEAR three runs in a row**; `GD1_SELFTEST=1` shifts one style 1 px on the DSW page and
    every state FAILS (18 of 20), which is what shows the check can see a difference that small.
  - `test/dsw-allowed-diffs.json` holds only run-dependent items (ms timings, the autosave clock,
    the demo's random area ids). Nothing build-dependent differs.
  - Every browser gate now loads `lib.pageUrl()`, so `EBW_URL=<dsw page>` runs them unchanged
    against the plugin (check 3). **All 11 browser gates pass unchanged against the DSW page
    (255 checks)**: g1l 27, g1r 22, g2b 38, g4b 19, g5b 19, g5c 23, g5f 35, g5m 13, g5s 33, g7b 9, g8 17.

### 2026-10-02 — measured: the exposure caps are not where the time goes

`test/profile-limits.mjs` (JS engine in Node, one thread = one worker):

| layout | shapes | LR grid | raster 1024 | raster 2048 | 401-pt cut-line |
|---|---|---|---|---|---|
| ClewinTestpattern | 6 090 | 190 × 118 | 53 ms | 115 ms | 31 ms |
| same, 6 × 6 tiles (3.5 × 3.3 mm) | 219 240 | 959 × 887 (not capped) | 0.51 s | 0.78 s | 2.1 s |

The 1800-cell long-range cap (C1) binds only above ~7 mm at β = 31 µm, and a 2048 map of a
3.5 mm chip takes under a second. So C1–C4 are real but rarely felt. The measured waits are
**fractured correction (~40 s on the heavy pattern, 53 % of it in the iterative solve)**,
**Monte Carlo** (≈ 3 s for 1 % at 100 keV, minutes for tighter targets) and **Fab Studio's
resolution caps** (C8), which are hard limits on what can be simulated at all.

**Phase order revised accordingly** (the table in §5 is the original):
1. **P1 = Monte Carlo (C7)** — self-contained numeric code (`mc/transport, physics, materials,
   result`), small output (tallies), statistical parity already defined by G4. Clearest win.
2. **P2 = exposure engine + corrections (C1–C6)** — the engine is the foundation the corrections
   need. It needs a polygon-clipping library in C++ (fused groups are unioned with ClipperLib in
   JS; Clipper2 is the C++ equivalent) and the layout hierarchy (arrays, dose ramps, mirrors).
3. **P3 = Fab Studio (C8)** — bigger voxel grids also need the page's 3D drawing to keep up;
   measure the mesher at the new sizes before raising the budgets.
4. **P4 = disk autosave (C9)**.

### 2026-10-02 — P1: the Monte Carlo runs natively

- **Split**: the page still builds the physics tables with the JS code (`buildTables`), so the
  physics exists once; `transportPayload(t)` (in `core/mc/result.js`) sends them with the merged
  config. The core (`src/mc.cpp`, a line-by-line port of `runBatch` + RNG + sampling) runs chunks
  of batches on every core with OpenMP and returns them pre-merged (`addAggregate`, same sums as
  `addBatch` incl. the between-batch variance terms), as JSON in double precision.
- **Same seeds, same batches, same trajectories**: every batch takes exactly the JS number of
  steps and backscatters exactly the same electrons; tallies agree to ~1e-12 (libm's log/pow
  differ from V8's in the last bit, so some batches are bit-identical and some are not).
  Thread count does not change the result (1 thread = 35 threads, exactly).
- **Gates**: `gd2-mc-parity.mjs` (offline, no host: `test/mctest.exe` from the bundle's build;
  4 configurations incl. multilayer, Au with beam blur, legacy physics) 28/28;
  `gd3-mc-live.js` (PSF tab in both pages, same seed, fixed electron count) 9/9 — η 0.156933…
  identical, PSF curve within 1.8e-15, β 29.6808 µm both; `gd1` identity still 20/20;
  `g4` 46/46 and `g4b` 19/19 in both pages.
- **Speed**: native one thread 2.5–2.7× JS one thread; all 35 threads 21–31× one JS worker.
  Against the HTML page, which already runs a worker per core: **click-to-result 4.7 s → 1.4 s
  (120 k e⁻), 26.4 s → 6.3 s (1 M e⁻), 4.2×**.
- The page's runner (`ui/psf/mcrun.js`) asks the core for chunks sized to ~0.4 s, so progress
  and Stop stay as live as with the workers, and falls back to the workers without a core.

### P2a — short range of the proximity correction in the native core (2026-10-03)
The correction's two heavy requests (targets, operator rows) go from the exposure worker through the
page to the core ('srRows'): src/sr.cpp is a line-by-line port of polygonSR / srAt / srOperator
(rectangle and Manhattan closed forms, per-term reach, edge quadrature for exact kernels, bucket index),
OpenMP over points. The page sends the kernel's Gaussian terms and the flattened polygons
(engine.srPayload); the core declines (helpers take over) when a kernel has no Gaussian terms, or a
fitted kernel meets a non-Manhattan polygon. Binary parts gained a type (f64/i32).
Measured, heavy course pattern: identical to the JavaScript within 5e-16 (gate gd4, srtest.exe);
operator 3.65 s → 0.12 s (default PSF), 71.5 s → 0.80 s (Monte Carlo PSF). Whole correction in the
DSW page: 5.8 s (default), 13.8 s (Monte Carlo; 811 s at the start of the day). What is left is the
page's JavaScript: fracturing (~1 s), the long range and the solve — the next candidates.
Gates: HTML 22/22; gd0–gd4 clear; g5f, g5r, g4b, g2b clear against the DSW page.

### P2b — the solve in the native core, and the operator stays there (2026-10-03)
The correction now yields a third request, solve: solveFractured in fractured.js is the iterative solve plus the dose classes on plain arrays (the reference), and src/pec.cpp is its line-by-line port with the long-range apply (Float32 gather, the same radix-2 FFT, the spectrum the page computed, bilinear sampling). srRows with keep:true leaves the short-range rows in the core and returns only their size; pecSolve solves with them, so the operator (14 M entries, ~170 MB with the Monte Carlo PSF) never travels core -> page -> worker. If anything refuses, the worker rebuilds the rows itself and solves in JavaScript.
Measured, heavy course pattern: BIT-IDENTICAL to the JavaScript in all four cases (default PSF contour / control / long-range-only, Monte Carlo PSF contour): same iterations, same classes, zero difference in doses and delivered dose (gate gd5, pectest.exe). Solve 5.4 s -> 0.86 s (Monte Carlo PSF). Whole correction in the DSW page: Monte Carlo PSF 13.8 s -> 6.9 s, default 5.8 s -> 6.0 s (unchanged; it was never the solve). Left in JavaScript: fracturing (~1.3 s) and the page/worker overhead.
Gates: HTML 23/23; gd0, gd1, gd3, gd4, gd5 clear; g5f, g5r, g4b, g2b clear against the DSW page (test host on 8099).
