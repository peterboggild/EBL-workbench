// Gate G14 — the Graphene FET device module (modules/graphene-fet): the same code as the stand-alone
// Graphene FET.html, here built into the Workbench and shown in the Modules tab, taking its device from
// Fab Studio. Runs the module's own gates first (physics, FEM, device reader), then the module in the page,
// then its stand-alone module file (which replaces the built-in copy, as it would from Pro's modules folder).
import { pageUrl, check, section, summary, SRC_ROOT } from './lib.js';
import { launch } from './cdp.js';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const MDIR = path.join(SRC_ROOT, 'modules', 'graphene-fet');
section('The module\'s own gates');
let out = '';
try { out = execFileSync(process.execPath, ['test/run.mjs'], { cwd: MDIR, encoding: 'utf8' }); } catch (e) { out = String(e.stdout || e); }
const m = /(\d+) passed, (\d+) failed/.exec(out);
check('Graphene FET physics, FEM and device gates', m && +m[2] === 0, m ? m[0] : out.slice(-300));

execFileSync(process.execPath, ['build.js'], { cwd: MDIR, stdio: 'pipe' });
const MODFILE = path.join(SRC_ROOT, '..', 'dist', 'modules', 'graphene-fet.ebw-module.js');
const recipe = (f) => JSON.parse(fs.readFileSync(path.join(MDIR, 'examples', f), 'utf8'));

const page = await launch({ width: 1600, height: 1000, strict: true });
const ev = (e) => page.eval(e);
const SR = `document.querySelector('#module-graphene-fet > div').shadowRoot`;
const inApp = (expr) => ev(`(() => { const R = ${SR}; return ${expr}; })()`);
const waitFor = async (expr, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(150); } return false; };
const pick = (id) => ev(`(() => { const s = document.getElementById('moduleSel'); s.value = ${JSON.stringify(id)}; s.dispatchEvent(new Event('change')); return s.value; })()`);
try {
  section('Built into the Workbench');
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1500);
  const btnBefore = await ev(`getComputedStyle(document.getElementById('btnSettings')).backgroundColor`);
  const L = JSON.parse(await ev(`JSON.stringify(__workbench.modules.list().find((x) => x.id === 'graphene-fet'))`));
  check('graphene-fet is a built-in module (kind device), labelled "Graphene FET device"', L && L.origin === 'built in' && L.active && L.kind === 'device' && L.label === 'Graphene FET device', JSON.stringify(L));

  section('The device from Fab Studio');
  await ev(`__workbench.fabTab._test.loadRecipe(${JSON.stringify(recipe('two-terminal.json'))})`);
  await waitFor(`__workbench.fabTab.state.flow.length === 8`);
  await page.clickEl('#tabs button[data-tab="modules"]'); await pick('graphene-fet');
  check('the first visit takes the device from Fab Studio', await waitFor(`window.__gfet && window.__gfet.app.dev && window.__gfet.app.origin && window.__gfet.app.origin.source === 'fab'`));
  check('… and checks it (two electrodes on the graphene)', await ev(`__gfet.app.dev.ok && __gfet.app.dev.electrodes.length === 2`));
  check('the app lives in a shadow root (its ids stay apart from the Workbench\'s)', await inApp(`!!R.getElementById('stage') && !document.getElementById('stage')`));
  check('the Workbench\'s own styles are unchanged', (await ev(`getComputedStyle(document.getElementById('btnSettings')).backgroundColor`)) === btnBefore);
  const st = JSON.parse(await inApp(`JSON.stringify({ w: R.getElementById('stage').getBoundingClientRect().width, h: R.getElementById('stage').getBoundingClientRect().height })`));
  check('the 16:9 stage fits below the module bar', st.w > 600 && Math.abs(st.w / st.h - 16 / 9) < 0.02, JSON.stringify(st));
  check('… without scrolling the page', await ev(`document.documentElement.scrollHeight <= innerHeight + 1`), await ev(`document.documentElement.scrollHeight + ' / ' + innerHeight`));

  section('Measuring in the module');
  await ev(`__gfet.autoWire()`);
  await inApp(`(R.getElementById('swStep').value = 2, R.getElementById('swN').value = 1, R.getElementById('swHold').value = 0, R.getElementById('speed').value = '0', true)`);
  await ev(`__gfet.startRun()`);
  check('a gate sweep runs', await waitFor(`!__gfet.app.job && __gfet.app.runs[0] && __gfet.app.runs[0].pts.length > 20`, 60000), String(await ev(`__gfet.app.runs[0]?.pts.length`)));
  check('the transfer curve is drawn', await inApp(`R.getElementById('tcMsg').hidden`));
  await pick('jeol9500'); await page.sleep(300); await pick('graphene-fet'); await page.sleep(300);
  check('switching to JEOL 9500 and back keeps the measurement', await ev(`__gfet.app.runs.length === 1 && __gfet.app.runs[0].pts.length > 20`));

  section('Fab Studio changes: said, not silently redone');
  await page.clickEl('#tabs button[data-tab="fab"]');
  await ev(`__workbench.fabTab._test.loadRecipe(${JSON.stringify(recipe('hall-bar.json'))})`);
  await waitFor(`__workbench.fabTab.state.flow.length === 14`);
  await page.clickEl('#tabs button[data-tab="modules"]'); await page.sleep(500);
  check('the module says Fab Studio has changed', await inApp(`/has changed/.test(R.getElementById('fabStale').textContent)`));
  check('… and keeps the device it had', await ev(`__gfet.app.dev.electrodes.length === 2 && __gfet.app.runs.length === 1`));
  await inApp(`(R.getElementById('btnFabStale').click(), true)`);
  check('↻ takes the new device (four electrodes)', await waitFor(`__gfet.app.dev && __gfet.app.dev.electrodes.length === 4`));
  fs.mkdirSync(path.join(SRC_ROOT, 'test', 'out'), { recursive: true });
  await page.screenshot(path.join(SRC_ROOT, 'test', 'out', 'g14-graphene-fet.png'));

  section('The same module as a file of its own');
  const r = JSON.parse(await ev(`JSON.stringify(__workbench.modules.loadCode(${JSON.stringify(fs.readFileSync(MODFILE, 'utf8'))}, 'graphene-fet.ebw-module.js', { keep: false }))`));
  check('graphene-fet.ebw-module.js loads and replaces the built-in copy', r.ok && r.id === 'graphene-fet' && r.replaced, JSON.stringify(r));
  await pick('graphene-fet');
  check('… and starts in the Modules tab', await waitFor(`document.querySelector('#module-graphene-fet > div')?.shadowRoot?.getElementById('stage')`));
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} catch (e) {
  check('browser run completed', false, String(e && e.stack || e));
} finally { await page.close(); }
summary('G14 Graphene FET device module');
