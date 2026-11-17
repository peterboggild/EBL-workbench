# 2D FET — transport lab (source)

(Until 2026-11-17 this was "Graphene FET", module id `graphene-fet`. Peter: also MoS₂, an hBN/graphene/hBN
stack, the name 2D FET; anything else — graphene with MoS₂ on top, say — is refused with the sentence that
the calculations are not yet capable of handling more complex systems.)

## Chips (2026-11-17)

The device is the design the recipe makes; a **chip** is one copy of it. "Build chip" makes the recipe once
more and adds the chip to the list in card 1 (`app.chips`: {n, code, chip, S, revealed}); a click puts any chip
back under the needles with its own history (traps, breakdown) and its runs. About one electrode in ten has a
**bad contact** (`chip.contactQ[e]`, the factor on its contact conductance: poor 5–100× the resistance, very poor
300–10⁴×, or 0 = no contact; fabmodel.js `drawContacts`, its own random stream; Settings → "Chips can have bad
contacts", URL `badcontacts=0`). Nothing tells the student: the two-probe resistance is high or the source runs
into compliance; a voltmeter needle tolerates a poor contact but floats on an open one. Reveal lists the contacts.

## The theory window and the equations (2026-11-17)

"📖 The field effect, step by step" (top of the Physics column, and a link in The model) opens a scrollable
window, src/ui/theory.js: ten steps from the bands to the conductance and on to Drude, Boltzmann,
σ = (2e²/h)·k_F·l, the mean free path and the diffusive → ballistic transition, written for the device's
material and with its own numbers (never a hidden chip parameter), with five inline-SVG figures (bands, the
capacitor, σ and ρ against V_g, the channel with L and W, the contact chain) and four small canvas simulations
(src/ui/theorysims.js: traps and hysteresis in step 6, Drude in step 9, diffusive → ballistic with fixed
scatterers and a toy TranSim Hall bar with a magnetic field in step 10; arbitrary units, they run only while in view). Peter asked
for proper MathML, display and inline: src/ui/math.js turns a small TeX-like notation into MathML (`tex`,
`eqBox`), and `mathify` typesets X<sub>y</sub> symbols in the running text of the cards. The dialogs lie
outside #stage: fitStage sets --r on #stageWrap too (they were unstyled before this).

## Channel materials (dev.kind, fab.sub, chip.kind)

The device reader (src/core/device.js) decides from the voxel grid; everything after follows it, texts included.

| | graphene on a dielectric | hBN/graphene/hBN (`sub: 'encapsulated'`) | MoS₂ (`kind: 'tmd'`) |
|---|---|---|---|
| carriers | Dirac cone, electrons and holes, quantum capacitance | the same | parabolic band, electrons only, Fermi–Dirac at 300 K: n = g·kT·ln(1+e^{ψ/kT}); holes only pin E_F at the valence band |
| doping | p-type adsorbates, +10¹² cm⁻² | ≈ 0 | n-type donors, 0.5–5·10¹² cm⁻² (threshold at negative V_g) |
| off state | σ_min ≈ 4e²/h (puddles n₀) | thermal carriers n_th ≈ 8·10¹⁰ cm⁻² exceed the puddles: σ(Dirac) ≈ 4·σ_min | switches off; SS = ln10·kT/e·(1 + e·D_it/C) |
| mobility | Matthiessen: impurities, corrugation, SPP + ρ_LA, ρ_sr | impurities + LA, and the **size limit** ρ_size = h/(2e²k_F·W) (mean free path ~ channel width) | Matthiessen: impurities (screened by high-κ), own phonons ≈ 200, SPP (HfO₂ 150, TiO₂ 100, SiO₂ 400), S vacancies; 10–100 cm²/Vs |
| contacts | ρ_c (Ω·µm²), metal doping under and beside (λ 60 nm); O₂ descum halves ρ_c | edge contacts ρ_edge (Ω·µm), doping only ≈ 20 nm | Schottky: ρ_c = ρ_c,ref·n_ref/n (n_ref 5·10¹² cm⁻²), Au 500, Cr 5000, Al 50000 Ω·µm²; O₂ plasma on the contact areas *harms* (MoO₃), ρ_c × 3 for a monolayer |
| thickness | single layer (thicker: a warning) | single layer | ≤ 1 nm = monolayer (gap 1.8 eV, 2 valleys); else t/0.65 nm layers (gap 1.3–1.5 eV, 6 valleys, μ_imp × 2.5) |
| measured with | current source, linear scale | the same, four-probe matters (edge contacts dominate two-probe) | voltage source (0.1 V), log scale, quantity "Current I" |
| analysis helper | V_D, hysteresis, μ_FE, σ_min | the same | V_th (tangent), hysteresis, μ_FE, subthreshold swing, on/off |

`kind: 'hybrid'` (graphene and MoS₂ both on the sample): `dev.ok = false`, nothing is measured.
The FEM's contact couplings can be scaled per solve (`fem.setSheet(sig, contactScale)`), which is how the MoS₂
contacts follow the gate. Hole conduction in MoS₂, non-linear Schottky I–V and truly ballistic graphene are not
modelled; the Help says so. Examples: two-terminal, hall-bar (graphene), hbn-graphene-hbn (edge contacts; note
the final O₂ flash that leaves a fresh graphene edge), mos2-transistor — `node test/make-examples.mjs` writes
the last two. Tests: test/run.mjs (63), test/browser.mjs (51), `node test/probe-tmd.mjs <recipe>` for numbers.

One source, two homes (2026-11-16; a module of the Workbench since 2026-11-17):
- `00 VSCODE\2D FET\2D FET.html` — the app on its own page (src/standalone.js), runs offline.
- the EBL Workbench module `fet-2d` (module.js), **2D FET** in the Modules tab, built into
  the Workbench page (source/modules.json) and also made as a file, `fet-2d.ebw-module.js` (a newer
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

    node build.js              → 2D FET.html + fet-2d.ebw-module.js (in 00 VSCODE\2D FET, and
                                 the module file also in EBL Workbench\dist\modules); esbuild as for the Workbench.
                                 The Workbench's own build bundles the module into its page.
    Workbench gate G14 (source/test/g14-fet-2d.js) runs test/run.mjs and the module inside the page.
    node test/run.mjs          → physics, FEM and device-reader gates (56 checks)
    node test/browser.mjs      → the built page in headless Chrome with real mouse input (38 checks)
    node test/probe-run.mjs <recipe.json> [chip]   → numbers for one sweep (timing, Dirac points, R₄/R₂)

URL options (for screenshots and for teaching links): `example=two|hall|bn|mos2`, `auto=1` (suggested
wiring), `run=1`, `view=top|3d|phi|j|n`, `chip=CODE`, and the teaching switches `reveal`, `helper`,
`band`, `maps`, `breakdown`, `csvmodel` (1/0) with `lock=1` to stop students changing them.

## Layout of the code

    module.js              the Workbench module definition (label 2D FET, kind device)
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
