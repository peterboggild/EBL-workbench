// Gate G5Z — 1.3 interface fixes (Peter, 2026-10-08/09): Fab Studio's Rebuild & replay next to Build
// sample keeps the recipe and applies a changed substrate; the line under Run step says what it does and
// changes while a step is edited; per-shape correction doses applied before a layout change are flagged
// as stale in the Exposure tab.
import { pageUrl, check, section, summary, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';
import { existsSync } from 'node:fs';
import path from 'node:path';

const HTML = path.join(SIMS_DIR, 'EBL Workbench.html');
if (!existsSync(HTML)) { console.error('build first: node build.js'); process.exit(1); }
const page = await launch({ width: 1500, height: 1000 });
const ev = (e) => page.eval(e);
const set = (id, v) => ev(`(() => { const e = document.getElementById('${id}'); e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); })()`);
const waitFor = async (expr, ms = 60000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(150); } return false; };
const F = '__workbench.fabTab';
const siTop = `(() => { const s = ${F}.engine.state, g = s.grid[0]; let n = 0; for (let y = 0; y < s.H; y++) if (g[y * s.W + 2] === 7) n++; return n * s.nmVert; })()`;
try {
  await page.goto(pageUrl('?fresh=1')); await ev(`window.confirm = () => true`);

  section('Fab Studio: Rebuild & replay next to Build sample');
  await page.clickEl('#tabs button[data-tab="fab"]'); await page.sleep(400);
  await set('fabSource', 'free'); await set('fabSi', 200);
  await page.clickEl('#fabBuild'); await page.sleep(600);
  await set('fabStep', 'spinresist'); await set('fpPreset', 'PMMA'); await page.clickEl('#fabRun'); await waitFor(`${F}.state.flow.length === 1`);
  await set('fabStep', 'expose'); await set('fpSource', 'pattern'); await set('fpDose', 600); await page.clickEl('#fabRun'); await waitFor(`${F}.state.flow.length === 2`);
  check('the line under Run step says it adds a step, and how to change one', /adds a new step at the end/.test(await ev(`document.getElementById('fabRunHint').textContent`)));
  const si0 = await ev(siTop);
  await set('fabSi', 120);
  await page.clickEl('#fabRebuild');
  check('Rebuild & replay keeps the recipe (2 steps) and builds the new substrate (Si 200 → 120 nm)', await waitFor(`${F}.state.flow.length === 2 && ${siTop} === 120`), `Si ${si0} → ${await ev(siTop)} nm, ${await ev(`${F}.state.flow.length`)} steps`);
  // editing a step changes the line
  await ev(`(() => { const c = [...document.querySelectorAll('#fabFlow .fcard, #fabFlow [data-i]')].find((e) => e.dataset.i === '1' || /Expose/.test(e.innerText)); c && c.click(); })()`);
  const editing = await waitFor(`/Editing step/.test(document.getElementById('fabRunHint').textContent)`, 5000);
  check('while a step is edited, the line says to press Apply edit', editing, await ev(`document.getElementById('fabRunHint').textContent`));
  if (editing) { await page.clickEl('#fabCancelEdit'); check('Cancel: back to the Run step line', await waitFor(`/adds a new step/.test(document.getElementById('fabRunHint').textContent)`, 5000)); }

  section('Exposure: per-shape doses applied, then the layout changes');
  await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(500);
  await set('exPcMethod', 'shape'); await page.clickEl('#exRun');
  check('per-shape correction runs', await waitFor(`!document.getElementById('exApply').disabled`, 120000));
  await page.clickEl('#exApply'); await page.sleep(300);
  check('just applied: no stale warning', (await ev(`document.getElementById('exPsStale').textContent`)) === '');
  await ev(`__workbench.app.onChange()`);                       // a layout edit, as Pattern Studio reports it
  await page.clickEl('#tabs button[data-tab="layout"]'); await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(300);
  check('after a layout change the applied doses are flagged as stale', /changed after the per-shape correction was applied/.test(await ev(`document.getElementById('exPsStale').textContent`)), await ev(`document.getElementById('exPsStale').textContent`));
  await page.clickEl('#exClear'); await page.clickEl('#tabs button[data-tab="layout"]'); await page.clickEl('#tabs button[data-tab="exposure"]'); await page.sleep(300);
  check('cleared: no warning', (await ev(`document.getElementById('exPsStale').textContent`)) === '');
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | '));
} catch (e) {
  check('browser run completed', false, e.stack || e.message);
} finally { await page.close(); }
process.exitCode = summary('G5Z 1.3 interface') ? 1 : 0;
