// Gate G7B — GDS import/export in the browser (built file): the real buttons, the real file input
// (files set over CDP, as a user's pick would), a Beamfox-corrected file with its dose table, then
// an export captured as bytes and read back in Node.
import { pageUrl } from './lib.js';
import { check, section, summary, SIMS_DIR, SRC_ROOT } from './lib.js';
import { launch } from './cdp.js';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readGds } from '../src/core/gds/read.js';

const HTML = path.join(SIMS_DIR, 'EBL Workbench.html');
if (!existsSync(HTML)) { console.error('build first: node build.js'); process.exit(1); }
const FIX = path.join(SRC_ROOT, 'test', 'fixtures', 'gds');
const page = await launch({ width: 1600, height: 1000 });
const ev = (e) => page.eval(e);
const waitFor = async (expr, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(100); } return false; };
async function setFile(file) {
  const doc = await page.send('DOM.getDocument', { depth: 1 });
  const { nodeId } = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#fileInput' });
  await page.send('DOM.setFileInputFiles', { nodeId, files: [file] });
}
const shapes = `Object.values(__workbench.app.project.library.cells).reduce((t, c) => t + c.shapes.length, 0)`;

try {
  await page.send('DOM.enable');
  await page.goto(pageUrl('?fresh=1'));

  section('Import a Beamfox-corrected GDS with its dose table');
  await ev(`window.confirm = () => true`);
  await page.clickEl('#tabs button[data-tab="file"]'); await page.clickEl('#btnImportGds');
  await setFile(path.join(FIX, 'ClewinTestpattern_pec.gds'));
  check('the import dialog summarises the file', await waitFor(`/3,322 BOUNDARY/.test(document.getElementById('gdsSum')?.textContent || '')`), await ev(`document.getElementById('gdsSum')?.textContent.slice(0, 120)`));
  await ev(`document.getElementById('gdsNom').value = 250`);
  await page.clickEl('#gdsTable');
  await setFile(path.join(FIX, 'ClewinTestpattern_pec.txt'));
  check('dose table accepted', await waitFor(`/10 layers/.test(document.getElementById('gdsTableName').textContent)`), await ev(`document.getElementById('gdsTableName').textContent`));
  await page.clickEl('#modalBack [data-primary]');
  check('layout replaced by the imported file', await waitFor(`${shapes} === 3322`), `${await ev(shapes)} shapes`);
  const doses = JSON.parse(await ev(`JSON.stringify((() => { const s = Object.values(__workbench.app.project.library.cells).flatMap((c) => c.shapes); const L9 = s.find((q) => q.layer === '9/9'); return { target: L9.dose, write: L9.writeDose, layers: __workbench.app.project.library.layers.length }; })())`));
  check('layer 9 shapes: target 250, writing dose 250 × 1.799491', doses.target === 250 && Math.abs(doses.write - 250 * 1.799491) < 1e-6, JSON.stringify(doses));
  check('the file name follows the import', /ClewinTestpattern_pec\.ebw\.json/.test(await ev(`document.getElementById('fileName').textContent`)));

  section('Export the layout as GDS');
  await ev(`window.__blobs = []; const o = URL.createObjectURL; URL.createObjectURL = (b) => { window.__blobs.push(b); return o(b); }`);
  await page.clickEl('#tabs button[data-tab="file"]'); await page.clickEl('#btnExportGds');
  check('classes mode disabled until there is writing data', await ev(`document.querySelector('#gdsMode option[value=classes]').disabled`));
  await ev(`document.getElementById('gdsName').value = 'roundtrip'`);
  await page.clickEl('#modalBack [data-primary]');
  check('a .gds was produced', await waitFor(`window.__blobs.length >= 1`));
  const b64 = await ev(`new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(window.__blobs[0]); })`);
  const bytes = Uint8Array.from(Buffer.from(b64, 'base64'));
  const back = readGds(bytes).library;
  const n = Object.values(back.cells).reduce((t, c) => t + c.shapes.length, 0);
  check('exported file reads back with every shape on its layer', n === 3322 && back.layers.some((l) => l.key === '9/9'), `${n} shapes, ${(bytes.length / 1024).toFixed(0)} kB`);
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | '));
} catch (e) {
  check('browser run completed', false, e.message);
} finally { await page.close(); }
process.exit(summary('G7B GDS browser') ? 1 : 0);
