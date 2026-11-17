// Gate G13 — modules (DESIGN §12): the Modules tab with its dropdown and the two built-in modules
// (JEOL 9500, Graphene FET device), switching one off and on, a page built without modules, a module file
// loaded by hand, a file replacing the built-in copy (and Remove bringing it back), a saved session from
// the days of one tab per module, an old plugin file, a project's module data surviving a page without
// the module, and the Pro backend's modules folder (also replacing a built-in module).
import { pageUrl, check, section, summary, SRC_ROOT } from './lib.js';
import { launch } from './cdp.js';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ebw-g13-'));
const CORE_PAGE = path.join(tmp, 'EBL Workbench.html');
const MODFILE = path.join(tmp, 'modules', 'jeol9500.ebw-module.js');
execFileSync(process.execPath, ['build.js', CORE_PAGE, '--modules=none'], { cwd: SRC_ROOT, stdio: 'pipe' });
execFileSync(process.execPath, ['build.js', '--module', 'jeol9500', MODFILE], { cwd: SRC_ROOT, stdio: 'pipe' });
// a second Pro folder: the standard page (both modules built in) with the JEOL file beside it
const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'ebw-g13b-'));
fs.copyFileSync(path.join(SRC_ROOT, '..', 'EBL Workbench.html'), path.join(tmp2, 'EBL Workbench.html'));
fs.mkdirSync(path.join(tmp2, 'modules')); fs.copyFileSync(MODFILE, path.join(tmp2, 'modules', 'jeol9500.ebw-module.js'));

const page = await launch({ width: 1500, height: 950, strict: true });
const ev = (e) => page.eval(e);
const tabs = () => ev(`[...document.querySelectorAll('#tabs button[data-tab]')].map((b) => b.dataset.tab).join(',')`);
const options = () => ev(`[...document.querySelectorAll('#moduleSel option')].map((o) => o.value).join(',')`);
const list = async () => JSON.parse(await ev(`JSON.stringify(__workbench.modules.list())`));
const pick = (id) => ev(`(() => { const s = document.getElementById('moduleSel'); s.value = ${JSON.stringify(id)}; s.dispatchEvent(new Event('change')); return s.value; })()`);
const shown = () => ev(`[...document.querySelectorAll('#modulePanes .module-pane')].filter((p) => !p.hidden).map((p) => p.dataset.module).join(',')`);
const servers = [];
async function serve(root) {
  const port = 8600 + Math.floor(Math.random() * 300);
  servers.push(spawn(process.execPath, [path.join(SRC_ROOT, 'desktop', 'server.mjs'), '--port', String(port), '--no-open'], { env: { ...process.env, EBW_ROOT: root }, stdio: 'ignore' }));
  let listed = null;
  for (let k = 0; k < 50 && !listed; k++) { await page.sleep(200); try { listed = await (await fetch(`http://127.0.0.1:${port}/api/ebw/modules`)).json(); } catch { /* not up */ } }
  return { port, listed };
}
try {
  section('The standard page: the Modules tab and its two built-in modules');
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1500);
  const L = await list();
  check('two built-in modules, both active', L.length === 2 && L.every((m) => m.origin === 'built in' && m.active) && L.map((m) => m.id).join() === 'jeol9500,graphene-fet', JSON.stringify(L.map((m) => [m.id, m.origin, m.active])));
  check('the tabs: File I/O first, Modules last', (await tabs()) === 'file,layout,psf,resists,exposure,fab,analysis,modules', await tabs());
  check('no module has a tab of its own', !/jeol|transport/.test(await tabs()));
  await page.clickEl('#tabs button[data-tab="modules"]'); await page.sleep(500);
  check('the Modules tab is amber when open', (await ev(`getComputedStyle(document.querySelector('#tabs button[data-tab="modules"]')).backgroundColor`)) === 'rgb(245, 158, 11)');
  check('the dropdown groups them: Machines → JEOL 9500, Devices → Graphene FET device', (await ev(`[...document.querySelectorAll('#moduleSel optgroup')].map((g) => g.label + ':' + [...g.children].map((o) => o.textContent).join('/')).join(';')`)) === 'Machines:JEOL 9500;Devices:Graphene FET device');
  await pick('jeol9500'); await page.sleep(400);
  check('JEOL 9500 picked: its pane alone is shown, and it plans the demo\'s write', (await shown()) === 'jeol9500' && /\d+:\d\d:\d\d/.test(await ev(`document.querySelector('.jl-total')?.textContent || ''`)));
  check('the bar says what the module does', /JEOL JBX-9500FS/.test(await ev(`document.getElementById('moduleInfo').textContent`)));
  await pick('graphene-fet'); await page.sleep(1200);
  check('Graphene FET device picked: its pane alone, the app started inside', (await shown()) === 'graphene-fet' && await ev(`!!window.__gfet`));
  check('… and the host knows which one is shown', (await ev(`__workbench.modules.selected()`)) === 'graphene-fet');
  check('the T beside Modules lists the modules\' tutorials, titled with the module', await ev(`!!document.querySelector('.tut-t[data-module="modules"]')`));
  await page.clickEl('.tut-t[data-module="modules"]'); await page.sleep(200);
  check('… e.g. "JEOL 9500 · Plan a write"', /JEOL 9500 · Plan a write/.test(await ev(`document.getElementById('tutMenu')?.textContent || ''`)));
  await ev(`document.getElementById('tutMenu')?.remove()`);
  await page.clickEl('#tabs button[data-tab="analysis"]'); await page.sleep(300);
  check('the Analysis tab offers the JEOL module\'s dose target', /Use in JEOL 9500/.test(await ev(`document.getElementById('anDoseTargets').textContent`)));
  await page.clickEl('#anDoseTargets [data-dose-target]'); await page.sleep(200);
  check('… and it sets RESIST in the module\'s project data', (await ev(`__workbench.app.project.settings.jeol?.baseDose`)) > 0);
  await ev(`__workbench.showModule('jeol9500')`); await page.sleep(300);
  check('showModule opens the Modules tab on that module', (await ev(`__workbench.app.tab`)) === 'modules' && (await shown()) === 'jeol9500');

  section('Switching one off and on (Settings → Modules)');
  await page.clickEl('#btnSettings'); await page.sleep(200);
  await page.clickEl('.set-tabs button[data-t="modules"]'); await page.sleep(100);
  check('the Modules pane lists both', /JEOL JBX-9500FS/.test(await ev(`document.getElementById('setModules').textContent`)) && /Graphene FET/.test(await ev(`document.getElementById('setModules').textContent`)));
  await page.clickEl('#setModules input[data-mod="jeol9500"]'); await page.sleep(200);
  check('off: JEOL leaves the dropdown, Graphene FET device is shown', (await options()) === 'graphene-fet' && (await shown()) === 'graphene-fet', await options());
  check('off: no module tutorials left, so no T beside Modules', !(await ev(`!!document.querySelector('.tut-t[data-module="modules"]')`)));
  check('off: the Analysis tab no longer offers its dose target', !(await ev(`document.getElementById('anDoseTargets').textContent`)).includes('JEOL'));
  await page.clickEl('#setModules input[data-mod="jeol9500"]'); await page.sleep(200);
  check('on again: back in the dropdown, with its T', (await options()) === 'jeol9500,graphene-fet' && await ev(`!!document.querySelector('.tut-t[data-module="modules"]')`), await options());
  await ev(`document.querySelector('#modalBack .actions .btn').click()`);
  check('… while it was off, Graphene FET device stayed the one shown', (await ev(`__workbench.modules.selected()`)) === 'graphene-fet');
  await pick('jeol9500');
  const saved = await ev(`__workbench.saveText()`);
  check('the project file remembers the module shown', JSON.parse(saved).session?.module === 'jeol9500', JSON.parse(saved).session?.module);

  section('A file replaces the built-in copy; Remove brings it back');
  const code = fs.readFileSync(MODFILE, 'utf8');
  const rep = JSON.parse(await ev(`JSON.stringify(__workbench.modules.loadCode(${JSON.stringify(code)}, 'jeol9500.ebw-module.js', { keep: false }))`));
  const L2 = await list();
  check('the file loads and replaces the built-in JEOL 9500', rep.ok && rep.replaced && L2.filter((m) => m.id === 'jeol9500').length === 1 && L2[0].origin === 'file jeol9500.ebw-module.js' && L2[0].replaces && L2[0].active, JSON.stringify(rep) + ' ' + JSON.stringify(L2[0]));
  check('… still one JEOL in the dropdown, and it works', (await options()) === 'jeol9500,graphene-fet' && (await pick('jeol9500')) === 'jeol9500' && await ev(`!!document.querySelector('#module-jeol9500 .jl-total')`));
  await ev(`__workbench.modules.forget('jeol9500')`); await page.sleep(200);
  const L3 = await list();
  check('Remove: the built-in copy is back', L3[0].id === 'jeol9500' && L3[0].origin === 'built in' && L3[0].active && !L3[0].replaces, JSON.stringify(L3[0]));
  const twice = JSON.parse(await ev(`(() => { const a = __workbench.modules.loadCode(${JSON.stringify(code)}, 'a.js', { keep: false }); const b = __workbench.modules.loadCode(${JSON.stringify(code)}, 'b.js', { keep: false }); __workbench.modules.forget('jeol9500'); return JSON.stringify([a.ok, b.ok, b.error]); })()`));
  check('a second file with the same id is refused', twice[0] && !twice[1] && /already loaded/.test(twice[2]), JSON.stringify(twice));

  section('Saved sessions and files from the plugin days');
  const old = JSON.parse(saved); old.session.tab = 'jeol'; delete old.session.module;
  await ev(`__workbench.openText(${JSON.stringify(JSON.stringify(old))}, 'old.ebw.json')`); await page.sleep(400);
  check('a session saved on the old JEOL tab opens Modules → JEOL 9500', (await ev(`__workbench.app.tab`)) === 'modules' && (await shown()) === 'jeol9500');
  const oldFile = `EBLWorkbench.registerPlugin({ id: 'old-plugin', apiVersion: 1, name: 'An old plugin', tab: { id: 'oldp', label: 'Old plugin' }, mount(h, r) { r.textContent = 'old plugin here'; return {}; } });`;
  const r0 = JSON.parse(await ev(`JSON.stringify(__workbench.modules.loadCode(${JSON.stringify(oldFile)}, 'old.ebw-plugin.js', { keep: false }))`));
  check('a plugin file of the old kind still loads, as a module', r0.ok && /old-plugin/.test(await options()) && (await pick('old-plugin')) === 'old-plugin' && /old plugin here/.test(await ev(`document.getElementById('module-old-plugin').textContent`)), JSON.stringify(r0));
  await ev(`__workbench.modules.forget('old-plugin')`);

  section('A page built without modules');
  await page.goto(pathToFileURL(CORE_PAGE).href + '?fresh=1'); await page.sleep(1500);
  await page.clickEl('#tabs button[data-tab="modules"]'); await page.sleep(200);
  check('the Modules tab is there and says there are none', (await options()) === '' && await ev(`!document.getElementById('moduleEmpty').hidden`));
  await ev(`__workbench.openText(${JSON.stringify(saved)}, 'with-jeol.ebw.json')`); await page.sleep(300);
  const back = await ev(`__workbench.saveText()`);
  check('a project\'s JEOL settings survive a page without the module', JSON.parse(back).settings?.jeol?.baseDose === JSON.parse(saved).settings.jeol.baseDose);
  const r = JSON.parse(await ev(`JSON.stringify(__workbench.modules.loadCode(${JSON.stringify(code)}, 'jeol9500.ebw-module.js'))`));
  check('the stand-alone module file loads by hand', r.ok && r.id === 'jeol9500' && !r.replaced, JSON.stringify(r));
  await ev(`__workbench.showModule('jeol9500')`); await page.sleep(600);
  check('… and plans the write of the opened project', /\d/.test(await ev(`document.getElementById('jlTime').textContent`)), (await ev(`document.getElementById('jlTime').textContent`)).slice(0, 60));
  await page.goto(pathToFileURL(CORE_PAGE).href + '?fresh=1'); await page.sleep(1500);
  check('a module loaded by hand is kept in this browser', (await options()) === 'jeol9500');
  await ev(`__workbench.modules.forget('jeol9500')`);
  check('Remove forgets it', (await options()) === '');

  section('Pro: the modules folder');
  const a = await serve(tmp);
  check('the backend lists modules/*.js', a.listed && a.listed.files.length === 1 && a.listed.files[0] === 'modules/jeol9500.ebw-module.js', JSON.stringify(a.listed));
  await page.goto(`http://127.0.0.1:${a.port}/${encodeURIComponent('EBL Workbench.html')}?fresh=1`);
  let ok = false; for (let k = 0; k < 40 && !ok; k++) { await page.sleep(250); ok = (await options()) === 'jeol9500'; }
  check('a page served by Pro loads the folder\'s module at start', ok, await options());
  check('… and says where it came from', /Pro folder/.test(await ev(`__workbench.modules.list().map((p) => p.origin).join()`)));
  const b = await serve(tmp2);
  await page.goto(`http://127.0.0.1:${b.port}/${encodeURIComponent('EBL Workbench.html')}?fresh=1`);
  let L4 = []; for (let k = 0; k < 40; k++) { await page.sleep(250); L4 = await list(); if (L4[0]?.origin?.startsWith('Pro folder')) break; }
  check('Pro, standard page + JEOL file in the folder: the file replaces the built-in copy', L4.length === 2 && L4[0].id === 'jeol9500' && /^Pro folder/.test(L4[0].origin) && L4[0].replaces && L4[0].active && L4[1].origin === 'built in', JSON.stringify(L4.map((m) => [m.id, m.origin, m.active])));
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} catch (e) {
  check('browser run completed', false, String(e && e.stack || e));
} finally {
  for (const s of servers) s.kill();
  await page.close();
}
summary('G13 modules');
