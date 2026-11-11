// DSW gate D3: the Monte Carlo from the PSF tab, run in the HTML page (workers) and in the DSW page
// (native core), with the same seed and a fixed electron count (tail-error stop off, so both run
// exactly the same batches). The results must be the same run; the times are printed.
//   node test/gd3-mc-live.js          (EBW_DSW_URL overrides the DSW page; skips without a host)
import { launch } from './cdp.js';
import { check, section, summary, SIMS_DIR } from './lib.js';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const DSW = process.env.EBW_DSW_URL || 'http://127.0.0.1:8090/plugins/ebl-workbench/ui/index.html';
const HTML = pathToFileURL(path.join(SIMS_DIR, 'EBL Workbench.html')).href;
try { const r = await fetch(DSW); if (!r.ok) throw new Error(r.status); }
catch (e) { console.log(`GD3 MC live: SKIPPED — no DSW host at ${DSW} (${e.message})`); process.exit(0); }
const N = +process.env.GD3_ELECTRONS || 120000;

async function run(url) {
  const page = await launch({ width: 1500, height: 950 });
  try {
    await page.goto(url + '?fresh=1');
    await page.eval(`new Promise((r) => { const t = setInterval(() => { if (window.__workbench) { clearInterval(t); r(); } }, 50); })`);
    await page.eval(`window.confirm = () => true`);
    await page.eval(`document.querySelector('#tabs button[data-tab="psf"]').click()`);
    const set = (id, v) => page.eval(`(() => { const e = document.getElementById('${id}'); e.value = '${v}'; e.dispatchEvent(new Event('input', {bubbles:true})); e.dispatchEvent(new Event('change', {bubbles:true})); })()`);
    await set('psfMode', 'mc');
    await page.eval(`new Promise((r) => setTimeout(r, 300))`);
    await set('mcErr', 0); await set('mcMaxN', N); await set('mcSeed', 11);
    const backend = await page.eval(`(async () => { const n = __workbench.native(); if (!n) return 'workers'; await n.ready; return n.supports.has('mcBatches') ? 'native' : 'workers'; })()`);
    const t0 = Date.now();
    await page.eval(`document.getElementById('mcRun').click()`);
    await page.eval(`new Promise((r) => { const t = setInterval(() => { if (document.getElementById('mcStop').disabled && __workbench.app.project.psf.mc) { clearInterval(t); r(); } }, 200); })`);
    const ms = Date.now() - t0;
    const mc = await page.eval(`(() => { const m = __workbench.app.project.psf.mc; return { n: m.meta.summary.electrons, eta: m.meta.summary.eta_BSE, energy: m.meta.summary.resistEnergyPerElectron, beta: m.fit.beta, alpha: m.fit.alpha, etaFit: m.fit.eta, f: m.f.slice(0, 40) }; })()`);
    const errors = [...page.consoleErrors];
    return { backend, ms, mc, errors };
  } finally { await page.close(); }
}

section(`The same Monte Carlo in both pages (${N.toLocaleString()} electrons, seed 11, no early stop)`);
const H = await run(HTML), D = await run(DSW);
check('the HTML page runs it on its workers', H.backend === 'workers', H.backend);
check('the DSW page runs it on the native core', D.backend === 'native', D.backend);
check('both ran the same number of electrons', H.mc.n === D.mc.n, `${H.mc.n} / ${D.mc.n}`);
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300);
check('η_BSE is the same run (to rounding)', rel(H.mc.eta, D.mc.eta) < 1e-9, `${H.mc.eta} / ${D.mc.eta}`);
check('resist energy per electron is the same run', rel(H.mc.energy, D.mc.energy) < 1e-9, `${H.mc.energy} / ${D.mc.energy}`);
let fmax = 0; for (let i = 0; i < H.mc.f.length; i++) fmax = Math.max(fmax, rel(H.mc.f[i], D.mc.f[i]));
check('the PSF curve is the same run', fmax < 1e-9, `largest relative difference ${fmax.toExponential(1)} over ${H.mc.f.length} points`);
check('the fit gives the same β and η', rel(H.mc.beta, D.mc.beta) < 1e-6 && rel(H.mc.etaFit, D.mc.etaFit) < 1e-6, `β ${(H.mc.beta / 1000).toFixed(4)} / ${(D.mc.beta / 1000).toFixed(4)} µm, η ${H.mc.etaFit.toFixed(5)} / ${D.mc.etaFit.toFixed(5)}`);
check('no console errors in either page', !H.errors.length && !D.errors.length, [...H.errors, ...D.errors].join(' | ').slice(0, 300));
console.log(`  time (click to result): HTML ${(H.ms / 1000).toFixed(1)} s, DSW ${(D.ms / 1000).toFixed(1)} s → ${(H.ms / D.ms).toFixed(1)}× faster`);
check('the DSW run is faster', D.ms < H.ms, `${(H.ms / D.ms).toFixed(1)}×`);
process.exitCode = summary('GD3 MC live') ? 1 : 0;
