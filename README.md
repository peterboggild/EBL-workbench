# EBL Workbench

Electron-beam lithography from layout to resist profile: Pattern Studio with GDSII, PSF models and a
Monte Carlo, exposure and proximity correction, the JEOL 9500 planner, and Fab Studio with
crystal-plane KOH etching. One page that runs in a browser (the HTML version), and EBL Workbench Pro,
the same page with a local backend and a native multithreaded core for whole chips.

Author: Peter Bøggild, DTU Physics (pbog@dtu.dk). No licence is granted; ask before using or sharing.

## Where this came from

Until 2026-11-11 the EBL Workbench was published from the DEX site repository
(`DEX-2DPHYS/dex-2dphys.github.io`, last state commit `9144712`): the page in `ebl-workbench/`, the
Pro sources in `pro/`, the workflow `.github/workflows/pro-release.yml`, and the releases
`pro-v1.0` to `pro-v1.5`. All of that moved here, with the full development tree (build script,
tests, design notes) that only lived on Peter's PC (`00 VSCODE/EBL Workbench/source`). The releases
were copied with their original zips; their tags here point at this repository's first commit, and
the source each one was built from is in the DEX history (the release text gives the commit).

## Layout

| folder | what |
|---|---|
| `pro/` | the complete source: `src/` (page, physics, workers), `desktop/` (the Node backend), `native/` (the C++ core, CMake + `build.ps1`), `start/` (Pro launchers), `tools/` (`assemble.mjs`, `smoke.mjs` for CI; dev tools), `test/` (the gates), `build.js` + `template.html` (build the page), `DESIGN.md` (design, decisions, measured numbers) and `README.md` (how to build and test) |
| `ebl-workbench/` | the built page `app.html`, its landing page `index.html`, and the tutorial videos (AI-generated) |
| `.github/workflows/pro-release.yml` | builds and smoke-tests Pro on Linux, macOS and Windows on every push to `main` that touches `pro/` or `ebl-workbench/`; a `pro-v*` tag also publishes a Release |
| `tutorial/` | the scripts that record the tutorial videos |
| `projects/` | example projects (`.ebw.json`) |
| `docs/notes/` | handovers, work logs and task lists from the development |
| `reference/` | the course simulators the physics (g0) and Fab (g5) gates compare against |
| `legacy/pattern-transfer/` | "EBL Pattern Transfer", the older HTML process-flow simulator, taken off the DEX site at the same time |

## Working copy

The master copy is still `00 VSCODE/EBL Workbench/source` on Peter's PC (it builds the page into
`EBL Workbench.html` beside it). `pro/tools/pro-package/sync-repo.ps1` copies it into a clone of this
repository at `00 VSCODE/EBL Workbench/repo`; commit and push from there.

## Known leftovers

- The About box of the built page (`pro/src/ui/main.js`) still links to
  `https://dex-2dphys.github.io/ebl-workbench/`, which now only says the Workbench is no longer
  published there. Change it at the next build.
- The DEX repository's git history still contains every version of this source and the page.
