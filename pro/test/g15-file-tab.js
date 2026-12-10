// Gate G15 — the File I/O tab (2026-11-17): New, Open, Save, Save as, Demo, Import GDS and Export GDS in a
// tab of their own (first), the title bar keeping only the project's name and ⚙; a project opened or
// started there lands in Pattern Studio, a session is never saved "on" File I/O.
import { pageUrl, check, section, summary } from './lib.js';
import { launch } from './cdp.js';

const page = await launch({ width: 1500, height: 900, strict: true });
const ev = (e) => page.eval(e);
const txt = (id) => ev(`document.getElementById(${JSON.stringify(id)}).textContent`);
try {
  section('The tab and the title bar');
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1500);
  await ev(`window.confirm = () => true`);
  const labels = await ev(`[...document.querySelectorAll('#tabs button[data-tab]')].map((b) => b.textContent.trim()).join('|')`);
  check('File I/O is the first tab; Exposure is called Exposure & Proximity Studio', labels === 'File I/O|Pattern Studio|PSF|Resists|Exposure & Proximity Studio|Fab Studio|Analysis|Modules', labels);
  check('the title bar keeps only the project\'s name and ⚙', (await ev(`[...document.querySelectorAll('.filebar > *')].map((e) => e.id).join(',')`)) === 'fileName,btnSettings');
  check('the seven file buttons are in File I/O', await ev(`['btnNew','btnOpen','btnSave','btnSaveAs','btnDemo','btnImportGds','btnExportGds'].every((id) => document.getElementById(id)?.closest('#tab-file'))`));
  await page.clickEl('#fileName'); await page.sleep(200);
  check('clicking the project\'s name opens File I/O', (await ev(`__workbench.app.tab`)) === 'file');
  check('… which says which project is in use', /demo pattern/.test(await txt('fioName')), await txt('fioName'));

  section('Using it');
  await page.clickEl('#btnSaveAs'); await page.sleep(200);
  await ev(`(() => { const e = document.querySelector('#saveName'); e.value = 'chip A'; document.querySelector('#modal [data-primary]').click(); })()`); await page.sleep(300);
  check('Save as… names the project, in File I/O and the title bar; it stays on File I/O', (await txt('fioName')) === 'chip A.ebw.json' && (await txt('fileName')) === 'chip A.ebw.json' && (await ev(`__workbench.app.tab`)) === 'file');
  check('a session is never saved on File I/O', JSON.parse(await ev(`__workbench.saveText()`)).session.tab === 'layout');
  await page.clickEl('#btnExportGds'); await page.sleep(200);
  check('Export GDS… opens its dialog from here', await ev(`!!document.querySelector('#gdsMode')`));
  await ev(`document.querySelector('#modalBack .actions .btn')?.click()`); await page.sleep(100);
  await page.clickEl('#btnNew'); await page.sleep(400);
  check('New: an empty project, shown in Pattern Studio', (await ev(`__workbench.app.tab`)) === 'layout' && /new project/.test(await txt('fioName')) && (await ev(`Object.values(__workbench.app.project.library.cells).reduce((t, c) => t + c.shapes.length, 0)`)) === 0);
  await page.clickEl('#tabs button[data-tab="file"]'); await page.clickEl('#btnDemo'); await page.sleep(400);
  check('Demo: the demo pattern, in Pattern Studio', (await ev(`__workbench.app.tab`)) === 'layout' && /demo pattern/.test(await txt('fioName')));
  await page.clickEl('#tabs button[data-tab="file"]'); await page.clickEl('#tab-file [data-goto="fab"]'); await page.sleep(300);
  check('its links open the tabs with their own files (Fab Studio)', (await ev(`__workbench.app.tab`)) === 'fab');
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} catch (e) {
  check('browser run completed', false, String(e && e.stack || e));
} finally { await page.close(); }
process.exitCode = summary('G15 File I/O tab') ? 1 : 0;
