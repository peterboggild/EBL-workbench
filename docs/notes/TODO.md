# EBL Workbench — features and to-do

The living list: what the Workbench does (by module), what is open, and ideas for later.
Released version: **1.3** (`pro-v1.3`, 2026-10-09) — https://dex-2dphys.github.io/ebl-workbench/
Design decisions and the findings log: `source/DESIGN.md`. Session checklists: `TASKS-<date>.md`.

Legend: **[ ]** to do · **[?]** needs a decision from Peter · **[~]** idea, not agreed

---

## 1. Features (as of 1.1)

### Whole program
- Standard version: one HTML file, runs in any browser, also offline (HTML zip with videos).
- **Pro**: desktop backend + native C++ core (Monte Carlo, short range, solve, KOH on all threads),
  packaged for Windows, macOS (Apple Silicon) and Linux; same page, same features.
- Projects saved as `.ebw.json` (layout, PSF, settings, corrections, flows); one autosave slot per
  browser (large writing data and raster corrections ≥ 1.2 MB are left out — Save keeps them).
- 35 tutorial videos (AI-generated), green **T** beside every tab; a ⚠ *Warnings, common mistakes
  and pitfalls* video first in each module. Hold **K** for keyboard shortcuts.
- About box (click the title): credits Peter Bøggild and Francisca D'Rozario (JEOL module), 2DPHYS;
  designed for DTU Nanolab's JEOL JBX-9500FS, processes and resists.
- 49 automated gate scripts (node + headless browser + Pro backend).

### Pattern Studio
- Rectangles, circles, polygons, fuse/split, arrays (AREF), cells, layers, dose per shape, dose ramps.
- (2026-10-14, not released) CleWin shapes: N-gons (triangle … any N), ellipses, rings (donuts), arcs, crosses,
  rounded rectangles — editable by their parameters; booleans Merge / Subtract / Intersect / XOR.
- (2026-10-14, not released) ✦ AI assistant: a pattern or a change to the selection from a sentence, shown as a
  suggestion (Accept / Discard), refinable; Spec (the operations as JSON) runs without AI. ⚙ Settings: provider
  (Claude / OpenAI / Mistral), model, the user's own API key (kept in the browser only).
- (2026-10-14, not released) Fab Studio: a process written in words → a new flow, or steps added to the flow.
- GDS import (CleWin, BEAMER/Beamfox with dose tables; overlapping shapes on a layer fused) and
  export (design, or dose classes for BEAMER).
- Device areas and PEC zones; per-layer beam step and current.

### PSF
- Analytic (energy + substrate, widths in exp(−r²/α²)), manual DG/TG/DG+exp/power-Gaussian/spline
  with Monte Carlo suggestions at 30/50/100/120 keV (1.4), table import
  (incl. BEAMER .lpsf), built-in Monte Carlo (multilayer stack, corrected physics), fit table,
  keep-for-comparison.

### Resists (resist library)
- 8 resists from the DTU Nanolab cleanroom: CSAR (AR-P 6200), ZEP 520A, PMMA 950K, PMMA 50K
  (low MW, bilayers), HSQ, mr-EBL 6000, AR-N 7520 New, Medusa 82 (AR-N 8200).
- 66 contrast curves, each with conditions (kV, thickness, developer, time, temperature, PEB),
  quality (measured / datasheet / literature / estimate), **test structure** (pads ≫ β, lines, or
  not stated) and sources; processing advice with sources.
- Model: power laws in kV, time, thickness; activation law in temperature (with T_sat); contrast vs
  temperature; developer factors; resist-specific extra conditions (Medusa: PEB). Uncertainty per
  step; regimes **calibrated / inside the process window / EXTRAPOLATED / UNSUPPORTED**.
- Inspectable: "How this number was made" (anchor + every factor and σ), "The model, explained".
- Add your own measured curve (fit, validation), export/import packs (shared DTU library on GitHub).
- Use in Analysis / Use in Fab Studio.

### Exposure
- Delivered dose maps, cut-lines, 3D surface (GPU), developed view.
- Proximity correction: per-shape, raster (Wiener; default raster 1024), fractured (long range,
  edges/corners/interior, Quick), regions, high-resolution parts; writing data with dose classes;
  shot count and beam-on time.

### Fab Studio
- Voxel process simulation in 2D/3D: spin, expose (layout dose, built-in patterns, mask editor),
  develop, descum, deposit, lift-off, RIE, wet etch, KOH (crystal facets / level set), 2D materials.
- **Learning** (default): generic teaching resists. **Advanced**: library resists, a curve submenu
  per resist, the curve's own film/kV/development/PEB, the model moving the curve with its regime.
- Double-layer resist stacks (e.g. PMMA 50K under 950K → undercut). Several process flows per project.

### Analysis
- Probes across features: dose along the probe, width vs dose, dose to size, developed resist and
  verdict (1D development), dose windows and the common process window, as written vs without
  correction vs kept PSFs, calibration of D₁₀₀ and η from measured widths, CSV, hand-over to JEOL.

### JEOL 9500 (machine-specific)
- Beam condition (CALPRM, STDCUR), 10 ns shot limit, current sweep, write-time model fitted to wrtest,
  dose ranks (MODULAT), placement arrays, naming rules, .jdf/.sdf files, dose-class GDS for BEAMER,
  comparison with JEOL's wrtest CSV.

---

## 2. Open — to do

### Release 1.3 (2026-10-09)
- [x] macOS: the start script removes the download quarantine from its whole folder, and says plainly
      when the native core cannot start; README and website: drag the folder into Terminal; the About
      box says whether the native core runs (a colleague's report: ebw-core blocked → JavaScript).
- [x] Fab Studio: **Rebuild & replay** next to Build sample (keeps the recipe, applies a changed
      substrate); a line under Run step ("adds a new step … click its card to change one"; while
      editing: "press Apply edit").
- [x] Fab 3D view: each layer label carries its thickness ("Si · 100 nm"); the bars say "scale …" and
      stand apart from the block.
- [x] Exposure: per-shape doses applied before a layout/PSF change are flagged as stale.
- [x] AR-P 617 copolymer in the resist library (DTU 100 kV curves at softbakes 160/180/200 °C; the
      bake as an extra condition — DTU and Allresist disagree on its sign, the spread covers both);
      Fab material 38/39; shared library updated.
- Gates: G5Z (new), G11 131, G11B; tutorials not re-recorded (Fab videos show the 1.2 positions of
  Build/Run; Rebuild & replay and the scale labels are new).

### Release 1.2 (2026-10-08)
- [x] Pattern Studio: live size while drawing or resizing — Δx and Δy for rectangles, Δx = Δy = Ø for
      circles, beside the cursor and in the status bar (Peter; gate G1Z).
- [x] Fab Studio: the Sample panel folds (▾/▸, remembered per browser; folded it shows a one-line
      summary); **Build sample** sits right under "Sample", **Run step** with **Undo / Redo** (and Apply
      edit / Cancel) right under "Add a process step", then the step and its parameters (Peter).
- [x] Released as `pro-v1.2`; tutorials not re-recorded (Peter). Fab tutorials still show the old button
      positions — re-record fab-warnings, fab-advanced, fab-layout, fab-flow, fab-etch, fab-contrast,
      fab-mask, rs-use when tutorials are next redone.

### AI assistant (2026-10-14)
- [ ] Peter: try it with a real key (none on the build PC) — Claude, and if possible OpenAI and Mistral.
- [ ] Tutorial videos for the shape tool, booleans, the assistant and Fab in words (none recorded).
- [?] Release as 1.4 after Peter's try.

### Peter
- [x] Private resist-library repository created and pushed (2026-10-08):
      https://github.com/DEX-2DPHYS/ebl-resist-library (private; transferred from peterboggild; local clone: `resist-library/`).
- [ ] Give DTU colleagues access (an org team, e.g. "resist-library", with Write) and decide on review rules (branch
      protection on a private repo needs GitHub Pro / Education).
- [ ] Have one real user try the macOS and Linux Pro packages (built and smoke-tested, not user-tested).
- [ ] Verify the BEAMER rank ↔ dose-class mapping once on a real JEOL test job.
- [ ] Check on the machine whether DRF5M's HEIMAP runs without FFOCUS (the model now assumes yes).

### Resist library
- [ ] Replace the best guesses with DTU measurements: **PMMA 950K, PMMA 50K, HSQ, mr-EBL** (curves on
      pads ≫ β, with conditions). Ask Lithography which PMMA types are stocked.
- [ ] DTU's CSAR curves were measured on 100 nm lines (not pads ≫ β): a pad-based CSAR curve would
      remove the extra σ and settle the 2× disagreement with the literature.
- [x] AR-P 617 copolymer as a library resist — done in 1.3.
- [~] mr-EBL's post-exposure bake as an extra condition (the mechanism Medusa uses) — needs data: the
      sources only say 80 °C beats 110 °C, no doses.
- [~] Fab's Learning PMMA/CSAR teaching presets stay separate from the library's DTU values (by
      design); revisit if confusing.

### Fab Studio
- [x] A line under "Run step": "Adds a new step at the end — to change a step in the flow, click its  ← done in 1.3
      card" (Peter's KOH case, 2026-10-07).
- [x] Per-shape correction doses already applied are not marked stale after the layout moves  ← done in 1.3
      (fractured data is). Mark them, or warn.
- [?] Dark erosion 0 reads as 2 nm/min (kept from the original studio for fidelity). Fix?
- [~] Depth-resolved dose / dissolution-rate model (undercut from development itself), DESIGN §5.9.
- [?] Q14: mask-image exposures (PNG → dose) from the old studio — needed?

### Exposure / correction
- [?] Q15: ChipV11's 26 stacked extent markers per corner (21 layers) — drop exact duplicates across
      layers at import, or leave to the user?
- [~] Stage 5b level (c): EPE-based edge bias + the four-way comparison view.
- [~] Wire the Wulff–Jaccodine KOH into all 2D cuts (done for auto) — check remaining cases.

### PSF
- [?] Q3 / stage 4b: format-specific importers (Beamfox, CASINO) when sample files arrive.

### Machines
- [?] Q2 / Q4: the new e-beam writer's model and kV; Raith eLINE module (GDS with datatype → dose,
      or via BEAMER).

### Teaching / notes
- [?] Q7 / Q10: retire `sim-proximity` and `sim-double-gaussian`? Keep `sim-scattering` in the notes?
- [?] Q13: Supabase hand-in, TEACHER file and player API — stay with the standalone studio?
- [ ] Switch the 10855 notes' links to the Workbench (gate G6) when Peter decides.

### Engineering
- [ ] Watch G5D (desktop backend) for teardown hangs — fixed 2026-10-07 by a close timeout in the
      test driver; confirm over the next suite runs.
- [~] Tutorial recorder: check single frames, not only contact sheets (a missed click once recorded
      the wrong resist).

---

## 3. Done in 1.1 (2026-10-07)
Resist library (8 resists, model, regimes, test structures, packs) · Analysis tab · JEOL 9500 module ·
Fab Studio Learning/Advanced + bilayers · About box · raster default 1024 · 17 new tutorials incl. 7
Warnings videos · fixes: Analysis CSV widths, JEOL HEIMAP/STDCUR/suggested beam, false "merges"
verdict, dead field, best-guess badge, Fab hand-over, legend · release pro-v1.1 (Win/macOS/Linux + HTML).
