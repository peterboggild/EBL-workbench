// Gate GP2 — the page served by the Pro backend uses its native core: the Monte Carlo of the PSF tab
// and a KOH level set in Fab Studio go to the core (the backend counts the calls), and give what the
// same page opened from file:// (JavaScript only) gives. Skips (passes) when the core is not built.
//   node test/gp2-pro-page.js
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { check, section, summary, pageUrl } from './lib.js';
import { launch } from './cdp.js';
import { coreAvailable, CORE_EXE } from '../desktop/core.mjs';

if (!coreAvailable()) { console.log(`GP2 Pro page: SKIPPED — ${CORE_EXE} not built`); process.exit(0); }
const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = 8098, BASE = `http://127.0.0.1:${PORT}`;
const server = spawn(process.execPath, [path.join(here, '..', 'desktop', 'server.mjs'), '--port', String(PORT), '--no-open'], { stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; server.stdout.on('data', (d) => { log += d; }); server.stderr.on('data', (d) => { log += d; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hello = async () => { try { return await (await fetch(BASE + '/api/ebw/hello')).json(); } catch { return null; } };

// the same session on a page: a Monte Carlo PSF, then a 3D KOH pit; → what came out
async function session(url, label) {
  const page = await launch({ width: 1500, height: 1000, strict: true });
  const ev = (e) => page.eval(e);
  const setVal = (id, v) => ev(`(() => { const e = document.getElementById(${JSON.stringify(id)}); e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); })()`);
  const waitFor = async (expr, ms = 240000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(200); } return false; };
  const F = '__workbench.fabTab';
  try {
    await page.goto(url);
    await ev(`window.confirm = () => true`);
    const nat = await ev(`(async () => { const n = __workbench.native(); if (!n) return null; await n.ready; return { connected: n.connected, pro: !!n.pro, supports: [...n.supports] }; })()`);
    // Monte Carlo: 50 keV, run to exactly 20 000 electrons (no early stop), so both pages run the same batches
    await page.clickEl('#tabs button[data-tab="psf"]'); await page.sleep(300);
    await setVal('psfMode', 'mc'); await setVal('mcKeV', 50); await setVal('mcMaxN', 20000); await setVal('mcErr', 0);
    const t0 = Date.now();
    await page.clickEl('#mcRun');
    const mcDone = await waitFor(`__workbench.app.project.psf.mc && document.getElementById('mcRun').disabled === false`);
    const mcMs = Date.now() - t0;
    const mc = await ev(`(() => { const m = __workbench.app.project.psf.mc; return m ? JSON.stringify({ meta: m.meta, f: Array.from(m.f || []) }) : null; })()`);
    // Fab Studio: a 600 × 400 nm free sample in 3D, a nitride mask with dots, KOH (a pit array: not the
    // same in every slice, so the level set)
    await page.clickEl('#tabs button[data-tab="fab"]'); await page.sleep(300);
    await setVal('fabSource', 'free'); await setVal('fabFreeW', 800); await setVal('fabFreeD', 400); await setVal('fabNmLat', 10); await setVal('fabNmVert', 2);
    await setVal('fabSi', 300); await setVal('fabOx', 0); await setVal('fabHead', 150);
    await page.clickEl('#fabBuild'); await page.sleep(300);
    const step = async (type, fields) => { await setVal('fabStep', type); for (const [id, v] of Object.entries(fields)) await setVal(id, v); await ev(`${F}._test.runStep()`); return ev(`document.getElementById('fabStatus').textContent`); };
    await step('deposit', { fpMat: 'SI3N4', fpThick: 20, fpMethod: 'directional' });
    await step('spinresist', { fpPreset: 'PMMA', fpRThick: 100 });
    await step('expose', { fpSource: 'pattern', fpPattern: 'dots', fpDose: 900, fpDotPitch: 400, fpDotDiam: 250 });
    await step('develop', {});
    await step('etch_rie', { fpETarget: 'SI3N4', fpEDepth: 20, fpESel: 10 });
    await step('strip', {});
    const t1 = Date.now();
    const kohMsg = await step('etch_koh', { fpKConc: 30, fpKTemp: 70, fpKTime: 15 });
    const kohMs = Date.now() - t1;
    const fab = await ev(`(() => { const s = ${F}.engine.state; let air = 0; for (const g of s.grid) for (const v of g) if (v === 0) air++; return { W: s.W, H: s.H, D: s.D, air }; })()`);
    const errors = page.consoleErrors.slice();
    return { nat, mcDone, mcMs, mc: mc && JSON.parse(mc), kohMsg, kohMs, fab, errors };
  } finally { await page.close(); }
}

try {
  let h = null;
  for (let k = 0; k < 50 && !h; k++) { await sleep(200); h = await hello(); }
  section('The Pro backend');
  check('hello lists the native core', !!(h && h.core && h.core.supports.includes('kohEtch') && h.core.supports.includes('mcBatches')), JSON.stringify(h && h.core));

  section('The page served by Pro');
  const pro = await session(`${BASE}/EBL%20Workbench.html?fresh=1`, 'pro');
  const h2 = await hello();
  check('the page finds the core (connected, binary)', !!(pro.nat && pro.nat.connected && pro.nat.pro), JSON.stringify(pro.nat));
  check('the Monte Carlo ran on the core', pro.mcDone && (h2.core.calls.mcInit || 0) >= 1 && (h2.core.calls.mcBatches || 0) >= 1, `${JSON.stringify(h2.core.calls)}, ${(pro.mcMs / 1000).toFixed(1)} s`);
  check('the KOH step ran on the core, and says so', /native core/.test(pro.kohMsg) && (h2.core.calls.kohEtch || 0) === 1, pro.kohMsg.split('Computed by')[1]);
  check('no console errors', pro.errors.length === 0, pro.errors.join(' | ').slice(0, 300));

  section('The same session on the HTML page (file://, JavaScript only)');
  const js = await session(pageUrl('?fresh=1'), 'html');
  check('no native core there', js.nat === null, JSON.stringify(js.nat));
  const fRel = js.mc && pro.mc && js.mc.f.length === pro.mc.f.length && js.mc.f.length ? Math.max(...js.mc.f.map((v, k) => Math.abs(v - pro.mc.f[k]) / Math.max(Math.abs(v), 1e-300))) : Infinity;
  const metaP = JSON.stringify(pro.mc && pro.mc.meta), metaJ = JSON.stringify(js.mc && js.mc.meta);
  console.log('     MC meta: pro ' + metaP.slice(0, 220) + '\n              html ' + metaJ.slice(0, 220));
  check('the same Monte Carlo PSF (same batches, same electrons; table to 1e-9)', fRel < 1e-9, `table differs by ${fRel.toExponential(2)} over ${js.mc && js.mc.f.length} values`);
  check('the same KOH voxels', js.fab.air === pro.fab.air && js.fab.D === pro.fab.D && js.fab.D > 1, `pro ${JSON.stringify(pro.fab)} / html ${JSON.stringify(js.fab)}`);
  console.log(`     Monte Carlo 20 000 e⁻: Pro ${(pro.mcMs / 1000).toFixed(1)} s, HTML ${(js.mcMs / 1000).toFixed(1)} s · KOH ${pro.fab.W}×${pro.fab.H}×${pro.fab.D}: Pro ${(pro.kohMs / 1000).toFixed(1)} s, HTML ${(js.kohMs / 1000).toFixed(1)} s`);
} catch (e) {
  check('the gate ran to the end', false, e.stack);
} finally { server.kill(); }
process.exitCode = summary('GP2 Pro page') ? 1 : 0;
