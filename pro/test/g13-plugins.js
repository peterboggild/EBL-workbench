// Gate G13 — plugins (DESIGN §12): the built-in JEOL plugin in the standard page, switching it off and
// on, a page built without plugins, a stand-alone plugin file loaded by hand, a project's plugin data
// surviving a page without the plugin, and the Pro backend's plugins folder.
import { pageUrl, check, section, summary, SRC_ROOT } from './lib.js';
import { launch } from './cdp.js';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ebw-g13-'));
const CORE_PAGE = path.join(tmp, 'EBL Workbench.html');
const PLUGIN = path.join(tmp, 'plugins', 'jeol9500.ebw-plugin.js');
execFileSync(process.execPath, ['build.js', CORE_PAGE, '--plugins=none'], { cwd: SRC_ROOT, stdio: 'pipe' });
execFileSync(process.execPath, ['build.js', '--plugin', 'jeol9500', PLUGIN], { cwd: SRC_ROOT, stdio: 'pipe' });

const page = await launch({ width: 1500, height: 950, strict: true });
const ev = (e) => page.eval(e);
const tabs = () => ev(`[...document.querySelectorAll('#tabs button[data-tab]')].map((b) => b.dataset.tab).join(',')`);
let server = null;
try {
  section('The standard page: JEOL is a built-in plugin');
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1500);
  const list = JSON.parse(await ev(`JSON.stringify(__workbench.plugins.list())`));
  check('one built-in plugin, jeol9500, active', list.length === 1 && list[0].id === 'jeol9500' && list[0].origin === 'built in' && list[0].active, JSON.stringify(list));
  check('its tab comes last, after Analysis (machine module)', (await tabs()).endsWith('analysis,jeol'), await tabs());
  check('the tab is amber (kind machine)', await ev(`document.querySelector('#tabs button[data-tab="jeol"]').classList.contains('machine')`));
  check('its tutorials have a T beside the tab', await ev(`!!document.querySelector('.tut-t[data-module="jeol"]')`));
  await page.clickEl('#tabs button[data-tab="analysis"]'); await page.sleep(300);
  check('the Analysis tab offers the plugin\'s dose target', /Use in JEOL tab/.test(await ev(`document.getElementById('anDoseTargets').textContent`)));
  await page.clickEl('#anDoseTargets [data-dose-target]'); await page.sleep(200);
  check('… and it sets RESIST in the plugin\'s project data', (await ev(`__workbench.app.project.settings.jeol?.baseDose`)) > 0);

  section('Switching it off and on (Settings → Plugins)');
  await page.clickEl('#btnSettings'); await page.sleep(200);
  await page.clickEl('.set-tabs button[data-t="plugins"]'); await page.sleep(100);
  check('the Plugins pane lists it', /JEOL JBX-9500FS/.test(await ev(`document.getElementById('setPlugins').textContent`)));
  await page.clickEl('#setPlugins input[data-plug="jeol9500"]'); await page.sleep(200);
  check('off: the tab and its T are gone', !(await tabs()).includes('jeol') && !(await ev(`!!document.querySelector('.tut-t[data-module="jeol"]')`)), await tabs());
  check('off: the Analysis tab no longer offers it', !(await ev(`document.getElementById('anDoseTargets').textContent`)).includes('JEOL'));
  await page.clickEl('#setPlugins input[data-plug="jeol9500"]'); await page.sleep(200);
  check('on again: the tab is back', (await tabs()).endsWith('jeol'));
  await ev(`document.querySelector('#modalBack .actions .btn').click()`);
  const saved = await ev(`__workbench.saveText()`);

  section('A page built without plugins');
  await page.goto(pathToFileURL(CORE_PAGE).href + '?fresh=1'); await page.sleep(1500);
  check('no JEOL tab', !(await tabs()).includes('jeol'), await tabs());
  await ev(`__workbench.openText(${JSON.stringify(saved)}, 'with-jeol.ebw.json')`); await page.sleep(300);
  const back = await ev(`__workbench.saveText()`);
  check('a project\'s JEOL settings survive a page without the plugin', JSON.parse(back).settings?.jeol?.baseDose === JSON.parse(saved).settings.jeol.baseDose);
  const code = fs.readFileSync(PLUGIN, 'utf8');
  const r = JSON.parse(await ev(`JSON.stringify(__workbench.plugins.loadCode(${JSON.stringify(code)}, 'jeol9500.ebw-plugin.js'))`));
  check('the stand-alone plugin file loads by hand', r.ok && r.id === 'jeol9500', JSON.stringify(r));
  check('… and mounts its tab', (await tabs()).endsWith('jeol'));
  await page.clickEl('#tabs button[data-tab="jeol"]'); await page.sleep(600);
  check('… which plans the write of the opened project', /\d/.test(await ev(`document.getElementById('jlTime').textContent`)), (await ev(`document.getElementById('jlTime').textContent`)).slice(0, 60));
  await page.goto(pathToFileURL(CORE_PAGE).href + '?fresh=1'); await page.sleep(1500);
  check('a plugin loaded by hand is kept in this browser', (await tabs()).endsWith('jeol'));
  const dup = JSON.parse(await ev(`JSON.stringify(__workbench.plugins.loadCode(${JSON.stringify(code)}, 'again.js', { keep: false }))`));
  check('loading the same plugin twice is refused', !dup.ok && /already loaded/.test(dup.error), dup.error);
  await ev(`__workbench.plugins.forget('jeol9500')`);
  check('Remove forgets it', !(await tabs()).includes('jeol'));

  section('Pro: the plugins folder');
  const port = 8600 + Math.floor(Math.random() * 300);
  server = spawn(process.execPath, [path.join(SRC_ROOT, 'desktop', 'server.mjs'), '--port', String(port), '--no-open'], { env: { ...process.env, EBW_ROOT: tmp }, stdio: 'ignore' });
  let listed = null;
  for (let k = 0; k < 50 && !listed; k++) { await page.sleep(200); try { listed = await (await fetch(`http://127.0.0.1:${port}/api/ebw/plugins`)).json(); } catch { /* not up */ } }
  check('the backend lists plugins/*.js', listed && listed.files.length === 1 && listed.files[0] === 'plugins/jeol9500.ebw-plugin.js', JSON.stringify(listed));
  await page.goto(`http://127.0.0.1:${port}/${encodeURIComponent('EBL Workbench.html')}?fresh=1`);
  let ok = false; for (let k = 0; k < 40 && !ok; k++) { await page.sleep(250); ok = (await tabs()).endsWith('jeol'); }
  check('a page served by Pro loads the folder\'s plugin at start', ok, await tabs());
  check('… and says where it came from', /Pro folder/.test(await ev(`__workbench.plugins.list().map((p) => p.origin).join()`)));
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} catch (e) {
  check('browser run completed', false, String(e && e.stack || e));
} finally {
  server?.kill();
  await page.close();
}
summary('G13 plugins');
