// Gate G9B — the JEOL tab and the BEAMER PSF import in the browser (built file), through the real
// buttons and file input: the amber machine tab, write time, the current table, the dose ranks of
// fractured writing data, the job files as downloaded, JEOL's CSV compared, settings saved with the
// project; then a .lpsf through the PSF tab's import button.
import { pageUrl, check, section, summary, SIMS_DIR, SRC_ROOT } from './lib.js';
import { launch } from './cdp.js';
import { existsSync } from 'node:fs';
import path from 'node:path';

const HTML = path.join(SIMS_DIR, 'EBL Workbench.html');
if (!existsSync(HTML)) { console.error('build first: node build.js'); process.exit(1); }
const FIX = path.join(SRC_ROOT, 'test', 'fixtures', 'jeol');
const page = await launch({ width: 1600, height: 1000 });
const ev = (e) => page.eval(e);
const txt = (id) => ev(`document.getElementById('${id}').textContent`);
const waitFor = async (expr, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(100); } return false; };
async function setFile(file) {
  const doc = await page.send('DOM.getDocument', { depth: 1 });
  const { nodeId } = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#fileInput' });
  await page.send('DOM.setFileInputFiles', { nodeId, files: [file] });
}
const blobText = (i) => ev(`window.__blobs[${i}].text()`);
const document_cal_ok = (shown, cal) => shown === cal;

try {
  await page.send('DOM.enable');
  await page.goto(pageUrl('?fresh=1'));
  await ev(`window.confirm = () => true; window.__blobs = []; const o = URL.createObjectURL; URL.createObjectURL = (b) => { window.__blobs.push(b); return o(b); }`);

  section('The machine module');
  const order = await ev(`[...document.querySelectorAll('#tabs button[data-tab]')].map((b) => b.dataset.tab).join(',')`);
  check('Modules comes last, after Analysis', order.endsWith('analysis,modules'), order);
  await page.clickEl('#tabs button[data-tab="modules"]');
  await ev(`(() => { const s = document.getElementById('moduleSel'); s.value = 'jeol9500'; s.dispatchEvent(new Event('change')); })()`);
  const bg = await ev(`getComputedStyle(document.querySelector('#tabs button[data-tab="modules"]')).backgroundColor`);
  const bgOther = await ev(`(() => { const b = document.querySelector('#tabs button[data-tab="fab"]'); return getComputedStyle(b).color; })()`);
  check('the Modules tab is amber when open, unlike the others; JEOL 9500 picked', bg === 'rgb(245, 158, 11)' && (await ev(`__workbench.modules.selected()`)) === 'jeol9500', `${bg} (an inactive tab's text: ${bgOther})`);
  check('banner: machine, site, "machine-specific module"', /JEOL JBX-9500FS.*DTU Nanolab.*machine-specific module/i.test(await ev(`document.querySelector('.machine-banner').textContent`)));
  check('the demo pattern gets a write time', await waitFor(`/\\d+:\\d\\d:\\d\\d/.test(document.querySelector('.jl-total')?.textContent || '')`), (await ev(`document.querySelector('.jl-total').textContent`)).replace(/\s+/g, ' '));
  check('design doses described', /Design doses: .*exposed/.test(await txt('jlPattern')), (await txt('jlPattern')).slice(0, 140));
  check('the current table lists every beam condition', await ev(`document.querySelectorAll('#jlSweep tr[data-cal]').length`) === 30);
  const pl = JSON.parse(await ev(`(() => { const r = __workbench.jeolTab.plan(); return JSON.stringify({ cal: r.s.calprm, sug: r.s.suggested, shortest: r.time.shortestShotNs, errors: r.checks.filter((c) => c.level === 'error').length }); })()`));
  check('a beam is suggested on first open: the fastest with 15 % margin above 10 ns, no errors', pl.sug && pl.shortest >= 11.5 && pl.errors === 0 && /Suggested beam/.test(await txt('jlShot')) && document_cal_ok(await ev(`document.getElementById('jlCal').value`), pl.cal), JSON.stringify(pl));
  check('the files show the chosen beam: JOB/W in the .jdf, CALPRM in the .sdf', /JOB\/W\s+'WAFER', 3/.test(await txt('jlJdfText')) && new RegExp(`CALPRM '${pl.cal.replace('.', '\.')}'`).test(await txt('jlSdfText')));
  await page.clickEl('#jlSweep tr[data-cal="10na_ap6"]');
  check('clicking a row of the current table selects it', await waitFor(`/CALPRM '10na_ap6'/.test(document.getElementById('jlSdfText').textContent) && document.getElementById('jlCal').value === '10na_ap6'`), (await txt('jlSdfText')).split(/\r?\n/).find((l) => /CALPRM/.test(l)));
  check('STDCUR auto = 1.1 × nominal', /STDCUR 11\b/.test(await txt('jlJdfText')));
  await ev(`(() => { const e = document.getElementById('jlMag'); e.value = 'my job'; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  check('a bad magazine name is reported', await waitFor(`/MAGAZIN name/.test(document.getElementById('jlChecks').textContent)`));
  await ev(`(() => { const e = document.getElementById('jlMag'); e.value = 'TESTJOB1'; e.dispatchEvent(new Event('input', { bubbles: true })); const j = document.getElementById('jlJdf'); j.value = 'testjob1'; j.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  check('fixed names clear the error', await waitFor(`!/MAGAZIN name/.test(document.getElementById('jlChecks').textContent)`));

  section('Fractured writing data → dose ranks');
  await page.clickEl('#tabs button[data-tab="exposure"]');
  await ev(`document.getElementById('exPcMethod').value = 'frac'; document.getElementById('exPcMethod').dispatchEvent(new Event('change', { bubbles: true }))`);
  await page.clickEl('#exFrRun');
  check('fracture & correct finishes', await waitFor(`!document.getElementById('exFrApply').disabled`, 120000));
  await page.clickEl('#exFrApply');
  await page.clickEl('#tabs button[data-tab="modules"]');
  const nCls = await ev(`__workbench.app.project.writing.classes.length`);
  check('the tab switches to the writing data', await waitFor(`/Fractured writing data/.test(document.getElementById('jlPattern').textContent)`), (await txt('jlPattern')).slice(0, 160));
  const nRanks = await ev(`document.querySelectorAll('#jlRanks tr').length - 1`);
  check('one rank per dose class', nRanks === nCls, `${nRanks} ranks, ${nCls} classes`);
  const modLines = (await txt('jlJdfText')).split(/\r?\n/).filter((l) => /MODULAT|^-\s/.test(l)).join(' ');
  check('the .jdf carries the MODULAT table with every class', (modLines.match(/\(\s*\d+,/g) || []).length === nCls, `${(modLines.match(/\(\s*\d+,/g) || []).length} entries`);

  section('Files and JEOL\'s estimate');
  const n0 = await ev(`window.__blobs.length`);
  await page.clickEl('#jlDlJdf'); await page.clickEl('#jlDlSdf');
  check('two files downloaded', await waitFor(`window.__blobs.length === ${n0 + 2}`));
  const jdf = await blobText(n0), sdf = await blobText(n0 + 1);
  check('the downloaded .jdf is the one shown', jdf === await txt('jlJdfText') && /\r\n/.test(jdf) && /^END\r?$/m.test(jdf));
  check('the downloaded .sdf names the .jdf', /JDF 'testjob1',1/.test(sdf) && /MAGAZIN 'TESTJOB1'/.test(sdf) && /END 6/.test(sdf));
  await page.clickEl('#jlCsv');
  await setFile(path.join(FIX, 'frdr_ShapeMatrix_v2.csv'));
  check('JEOL\'s CSV is compared part by part', await waitFor(`document.getElementById('jlCmpPanel').style.display !== 'none' && document.querySelectorAll('#jlCmp tr').length === 7`), (await txt('jlCmp')).slice(0, 120));
  const saved = JSON.parse(await ev(`__workbench.saveText()`));
  check('the settings travel with the project file', saved.settings?.jeol?.magazine === 'TESTJOB1' && saved.settings.jeol.calprm === '10na_ap6');

  section('BEAMER PSF through the PSF tab');
  await page.clickEl('#tabs button[data-tab="psf"]');
  await ev(`(() => { const m = document.getElementById('psfMode'); m.value = 'table'; m.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await page.clickEl('#psfImport');
  await setFile(path.join(FIX, 'Si_SiO2_100nm_PMMA_200nm_100kV_z50nm.lpsf'));
  check('the .lpsf is imported and described', await waitFor(`/BEAMER PSF: 100 kV, PMMA 200 nm/.test(document.getElementById('psfFile').textContent)`), await txt('psfFile'));
  check('it is the PSF in use (246-point table)', await ev(`__workbench.app.project.psf.mode === 'table' && __workbench.app.project.psf.table.r.length === 246 && __workbench.app.project.psf.table.source.kind === 'beamer'`));
  check('radius unit and value mode are fixed for this format', await ev(`document.getElementById('psfRUnit').disabled && document.getElementById('psfVMode').disabled`));
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | '));
} catch (e) {
  check('browser run completed', false, e.stack || e.message);
} finally { await page.close(); }
process.exit(summary('G9B JEOL browser') ? 1 : 0);
