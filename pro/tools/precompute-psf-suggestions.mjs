// Precomputes the PSF tab's suggested values: the Workbench's own Monte Carlo (default physics: Mott,
// Møller knock-ons, 0.5 keV cut-off; beam + secondary blur 8 nm) for 100 nm PMMA on Si at 30, 50, 100
// and 120 keV, and every model fitted to each result on the cumulative energy (the Monte Carlo default).
// Writes src/core/psf/suggested.js. Physics only: no external PSF data.
//   node tools/precompute-psf-suggestions.mjs [electronsPerEnergy=400000]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runParallel } from '../test/mcpool.js';
import { toPSF } from '../src/core/mc/result.js';
import { makePSF } from '../src/core/psf/psf.js';
import { fitGaussians } from '../src/core/psf/fit.js';
import { MODELS } from '../src/core/psf/analytic.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const N = +(process.argv[2] || 400000), perBatch = 500;
const ENERGIES = [30, 50, 100, 120];
const STACK = { resist: 'PMMA', resistNm: 100, substrate: 'Si', beamA: 8, Ecut: 0.5 };
const out = { stack: '100 nm PMMA on Si', beamBlurNm: STACK.beamA, electrons: N, physics: 'Workbench Monte Carlo, default physics (Mott, Møller knock-ons, 0.5 keV cut-off)', objective: 'cumulative energy', made: new Date().toISOString().slice(0, 10), energies: {} };
const r4 = (v) => +v.toPrecision(4);
for (const E of ENERGIES) {
  const cfg = { E0: E, layers: [{ mat: STACK.resist, thickness: STACK.resistNm }, { mat: STACK.substrate, thickness: Infinity }], tallyLayer: 0, beamA: STACK.beamA, Ecut: STACK.Ecut, mott: true, rMax: 2e5 * Math.max(1, (E / 100) ** 1.7) };
  const t0 = Date.now();
  const { acc } = await runParallel(cfg, { batches: Math.ceil(N / perBatch), perBatch, seed: 1000 + E });
  const mc = toPSF(acc, { model: 'gauss-exp', objective: 'energy' });
  const tab = makePSF({ r: mc.r, f: mc.f, meta: mc.meta });
  const fits = {};
  for (const m of Object.keys(MODELS)) {
    const f = fitGaussians(tab, { model: m, objective: 'energy' });
    fits[m] = m === 'spline' ? { knots: f.knots.map(([r, v]) => [r4(r), r4(v)]), rms: r4(f.rms) }
      : { alpha: r4(f.alpha), beta: r4(f.beta), eta: r4(f.eta), ...(f.gamma ? { gamma: r4(f.gamma), nu: r4(f.nu) } : {}), ...(m === 'plg' ? { p: r4(f.p) } : {}), rms: r4(f.rms) };
  }
  out.energies[E] = { eta_BSE: r4(mc.meta.eta_BSE), fits };
  console.log(`${E} keV: ${N} electrons in ${((Date.now() - t0) / 1000).toFixed(0)} s; DG α ${fits.double.alpha} nm β ${fits.double.beta} nm η ${fits.double.eta}; PLG α ${fits.plg.alpha} p ${fits.plg.p}; rms DG ${fits.double.rms} TG ${fits.triple.rms} DG+exp ${fits['gauss-exp'].rms} PLG ${fits.plg.rms} spline ${fits.spline.rms}`);
}
const js = `// Suggested PSF parameters for the PSF tab's Manual mode — computed by the Workbench's own Monte Carlo
// (tools/precompute-psf-suggestions.mjs), so they depend on physics only: ${out.stack}, beam + secondary
// blur ${out.beamBlurNm} nm, ${out.electrons} electrons per energy, ${out.physics}; every model fitted on the
// ${out.objective}. Made ${out.made}. Lengths in nm. Regenerate after a change to the Monte Carlo physics.
export const SUGGESTED = ${JSON.stringify(out, null, 1).replace(/\[\s+([-\d.e+]+),\s+([-\d.e+]+)\s+\]/g, '[$1, $2]')};

export const SUGGESTED_ENERGIES = Object.keys(SUGGESTED.energies).map(Number);
// the suggestion for a model at the energy closest to keV (in log energy)
export function suggestionFor(model, keV) {
  const E = SUGGESTED_ENERGIES.reduce((a, b) => (Math.abs(Math.log(b / keV)) < Math.abs(Math.log(a / keV)) ? b : a));
  return { energyKeV: E, ...SUGGESTED.energies[E].fits[model] };
}
`;
fs.writeFileSync(path.join(here, '..', 'src', 'core', 'psf', 'suggested.js'), js);
console.log('wrote src/core/psf/suggested.js');
