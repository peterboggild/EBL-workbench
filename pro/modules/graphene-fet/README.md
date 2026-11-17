# Graphene FET — transport lab (source)

One source, two homes (2026-11-16; a module of the Workbench since 2026-11-17):
- `00 VSCODE\Graphene FET\Graphene FET.html` — the app on its own page (src/standalone.js), runs offline.
- the EBL Workbench module `graphene-fet` (module.js), **Graphene FET device** in the Modules tab, built into
  the Workbench page (source/modules.json) and also made as a file, `graphene-fet.ebw-module.js` (a newer
  copy loaded by hand or put in Pro's modules folder replaces the built-in one). Its device comes straight
  from Fab Studio's voxel grid (`host.fabSnapshot()`, so layout-dose exposures are exact); a changed Fab
  flow is announced, never rebuilt unasked.

The app is mounted from `src/ui/shell.js` (style + markup as strings): in the document on its own page, in
a shadow root inside the Workbench's Modules tab, so ids and styles never clash. All sizes are `var(--r)`,
the stage's unit, which `fitStage()` sets from the space the 16:9 stage gets (the window, or the module).
`startApp({mode, host})` in src/ui/main.js is the app; `$` (util.js) looks up ids in its root.

A student loads a recipe exported from **EBL Workbench → Fab Studio** (`EBL_recipe.json`). The page
replays it with the Workbench's own fab engine (imported from `..\..\EBL Workbench\source` at build
time, nothing copied), reads the device from above, checks it, and lets the student wire probes,
sweep the back gate and measure, with a finite-element model of the current underneath.

## Build and test

    node build.js              → Graphene FET.html + graphene-fet.ebw-module.js (in 00 VSCODE\Graphene FET, and
                                 the module file also in EBL Workbench\dist\modules); esbuild as for the Workbench.
                                 The Workbench's own build bundles the module into its page.
    Workbench gate G14 (source/test/g14-graphene-fet.js) runs test/run.mjs and the module inside the page.
    node test/run.mjs          → physics, FEM and device-reader gates (27 checks)
    node test/browser.mjs      → the built page in headless Chrome with real mouse input (26 checks)
    node test/probe-run.mjs <recipe.json> [chip]   → numbers for one sweep (timing, Dirac points, R₄/R₂)

URL options (for screenshots and for teaching links): `example=two|hall`, `auto=1` (suggested
wiring), `run=1`, `view=top|3d|phi|j|n`, `chip=CODE`, and the teaching switches `reveal`, `helper`,
`band`, `maps`, `breakdown`, `csvmodel` (1/0) with `lock=1` to stop students changing them.

## Layout of the code

    module.js              the Workbench module definition (label Graphene FET device, kind device)
    src/standalone.js      the stand-alone page
    src/ui/shell.js        the page's style and markup, fitStage()
    src/core/ebw.js        the door to EBL Workbench (fab engine, materials, 3D view): ../../../../src/…
    src/core/device.js     voxel grid → top view: graphene, electrodes (components), top and edge
                           contacts, gate stack per column (series capacitors, breakdown of the
                           weakest layer), checks
    src/core/fabmodel.js   recipe → the hidden chip parameters, with reasons; sampleChip(seed)
                           draws one chip (Matthiessen mobility terms, doping, traps, contacts)
    src/core/transport.js  charge balance with quantum capacitance, σ(n), traps, inhomogeneity
    src/core/fem.js        Q1 FEM on two sheets (graphene + metal) coupled by ρc; PCG with a
                           Gauss–Seidel + per-electrode/graphene-block coarse preconditioner
    src/core/measure.js    chip session: probes, SMU with compliance, hold (trap dynamics in
                           simulated time), read (noise), sweep schedules, oxide breakdown
    src/ui/                page: main.js (state, panels, runs, CSV, settings), deviceview.js,
                           plots.js, util.js
    examples/              two-terminal.json (Peter's practice recipe), hall-bar.json

## Physics, in short

- Gate: 1/C = Σ tᵢ/(ε₀εᵢ) under each graphene column (SiO₂ 3.9, Si₃N₄ 7.5, hBN 3.5, HfO₂ 18,
  TiO₂ 40); breakdown when the field D/(ε₀εᵢ) in any layer passes its strength (SiO₂ 1, Si₃N₄
  0.8, hBN 0.8, HfO₂ 0.5, TiO₂ 0.15 V/nm).
- Carriers: C·V_g/e = n + n_imp + n_t + C·E_F(n)/e², E_F = sgn(n)ħv_F√(π|n|).
- σ = [1/(eμ_C√(n²+n₀²)) + ρ_LA + ρ_sr]⁻¹ with 1/μ_C = 1/μ_imp + 1/μ_corr + 1/μ_SPP (Matthiessen);
  ρ_LA ≈ 49 Ω (μ_LA = 1.3·10⁵ cm²/Vs at 10¹² cm⁻²); n₀ chosen so σ(0) = σ_min ≈ 4e²/h.
  SPP 4·10⁴ cm²/Vs for SiO₂, and the same for HfO₂/TiO₂ by decision (not well known; theory
  expects stronger); none for hBN.
- Hysteresis: two trap pools relaxing to α·C·V_g/e (τ ≈ 4 s and 120 s).
- Contacts: ρc per contact metal (Cr 200, Au 500, Al 1500 Ω·µm²), ×2 without an O₂ descum before
  the metal; metal-pinned doping under the contact (gate efficiency 0.08) fading over ≈ 60 nm.
- Breakdown: the field D/(ε₀εᵢ) in each layer vs its strength (this chip: ± 8 %). Past it a path burns
  through at one spot under the graphene: soft (a ~10 nS leak from the gate into the graphene: I_G, part
  of it reaches the source; grows ≈ 0.5 e-folds/s near the breakdown field) or hard (35 %, or when the
  leak passes the gate supply's 10 µA limit: dead). Either way: Rebuild sample (a fresh chip).
- Room temperature, linear response, diffusive (no ballistic correction yet).

All material numbers are typical literature values; the UI says so.
