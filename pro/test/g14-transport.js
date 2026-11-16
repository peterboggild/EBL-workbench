// Gate G14 — the Graphene FET transport lab as a plugin (plugins/graphene-fet): the same code as the
// stand-alone Graphene FET.html, here in a Transport tab that takes its device from Fab Studio.
// Runs the plugin's own gates first (physics, FEM, device reader), then the plugin in the page.
import { pageUrl, check, section, summary, SRC_ROOT } from './lib.js';
import { launch } from './cdp.js';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PDIR = path.join(SRC_ROOT, 'plugins', 'graphene-fet');
section('The plugin\'s own gates');
let out = '';
try { out = execFileSync(process.execPath, ['test/run.mjs'], { cwd: PDIR, encoding: 'utf8' }); } catch (e) { out = String(e.stdout || e); }
const m = /(\d+) passed, (\d+) failed/.exec(out);
check('Graphene FET physics, FEM and device gates', m && +m[2] === 0, m ? m[0] : out.slice(-300));

execFileSync(process.execPath, ['build.js'], { cwd: PDIR, stdio: 'pipe' });
const PLUGIN = path.join(SRC_ROOT, '..', 'dist', 'plugins', 'graphene-fet.ebw-plugin.js');
const recipe = (f) => JSON.parse(fs.readFileSync(path.join(PDIR, 'examples', f), 'utf8'));

const page = await launch({ width: 1600, height: 1000, strict: true });
const ev = (e) => page.eval(e);
const SR = `document.querySelector('#tab-transport > div').shadowRoot`;
const inApp = (expr) => ev(`(() => { const R = ${SR}; return ${expr}; })()`);
const tabs = () => ev(`[...document.querySelectorAll('#tabs button[data-tab]')].map((b) => b.dataset.tab).join(',')`);
const waitFor = async (expr, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(150); } return false; };
try {
  section('Loaded into the Workbench');
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1500);
  const btnBefore = await ev(`getComputedStyle(document.getElementById('btnSettings')).backgroundColor`);
  const r = JSON.parse(await ev(`JSON.stringify(__workbench.plugins.loadCode(${JSON.stringify(fs.readFileSync(PLUGIN, 'utf8'))}, 'graphene-fet.ebw-plugin.js', { keep: false }))`));
  check('the plugin file loads', r.ok && r.id === 'graphene-fet', JSON.stringify(r));
  check('a Transport tab before Analysis (kind analysis)', /fab,transport,analysis/.test(await tabs()), await tabs());

  section('The device from Fab Studio');
  await ev(`__workbench.fabTab._test.loadRecipe(${JSON.stringify(recipe('two-terminal.json'))})`);
  await waitFor(`__workbench.fabTab.state.flow.length === 8`);
  await page.clickEl('#tabs button[data-tab="transport"]');
  check('the first visit takes the device from Fab Studio', await waitFor(`window.__gfet && window.__gfet.app.dev && window.__gfet.app.origin && window.__gfet.app.origin.source === 'fab'`));
  check('… and checks it (two electrodes on the graphene)', await ev(`__gfet.app.dev.ok && __gfet.app.dev.electrodes.length === 2`));
  check('the app lives in a shadow root (its ids stay apart from the Workbench\'s)', await inApp(`!!R.getElementById('stage') && !document.getElementById('stage')`));
  check('the Workbench\'s own styles are unchanged', (await ev(`getComputedStyle(document.getElementById('btnSettings')).backgroundColor`)) === btnBefore);
  const st = JSON.parse(await inApp(`JSON.stringify({ w: R.getElementById('stage').getBoundingClientRect().width, h: R.getElementById('stage').getBoundingClientRect().height })`));
  check('the 16:9 stage fits the tab', st.w > 600 && Math.abs(st.w / st.h - 16 / 9) < 0.02, JSON.stringify(st));

  section('Measuring in the tab');
  await ev(`__gfet.autoWire()`);
  await inApp(`(R.getElementById('swStep').value = 2, R.getElementById('swN').value = 1, R.getElementById('swHold').value = 0, R.getElementById('speed').value = '0', true)`);
  await ev(`__gfet.startRun()`);
  check('a gate sweep runs', await waitFor(`!__gfet.app.job && __gfet.app.runs[0] && __gfet.app.runs[0].pts.length > 20`, 60000), String(await ev(`__gfet.app.runs[0]?.pts.length`)));
  check('the transfer curve is drawn', await inApp(`R.getElementById('tcMsg').hidden`));

  section('Fab Studio changes: said, not silently redone');
  await page.clickEl('#tabs button[data-tab="fab"]');
  await ev(`__workbench.fabTab._test.loadRecipe(${JSON.stringify(recipe('hall-bar.json'))})`);
  await waitFor(`__workbench.fabTab.state.flow.length === 14`);
  await page.clickEl('#tabs button[data-tab="transport"]'); await page.sleep(500);
  check('the tab says Fab Studio has changed', await inApp(`/has changed/.test(R.getElementById('fabStale').textContent)`));
  check('… and keeps the device it had', await ev(`__gfet.app.dev.electrodes.length === 2 && __gfet.app.runs.length === 1`));
  await inApp(`(R.getElementById('btnFabStale').click(), true)`);
  check('↻ takes the new device (four electrodes)', await waitFor(`__gfet.app.dev && __gfet.app.dev.electrodes.length === 4`));
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
  fs.mkdirSync(path.join(SRC_ROOT, 'test', 'out'), { recursive: true });
  await page.screenshot(path.join(SRC_ROOT, 'test', 'out', 'g14-transport.png'));
} catch (e) {
  check('browser run completed', false, String(e && e.stack || e));
} finally { await page.close(); }
summary('G14 transport plugin');
