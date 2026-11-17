// Gate G7D — exact duplicates on GDS import (core/gds/dedupe.js, the dialog in ui/gdsio.js): shapes
// identical in outline and position to another of the same cell, on exposed layers, are offered for
// deletion — "I found N exact duplicates and will delete them": Cancel (keep them), Tell me more,
// Proceed. ChipV11 has 38 (27 identical 10 nm squares on 18 layers in a bounding-box cell placed 2 × 2).
import { check, section, summary, pageUrl, SIMS_DIR } from './lib.js';
import { makeLibrary, makeCell, makeRef } from '../src/core/geom/library.js';
import { makeRect } from '../src/core/geom/shapes.js';
import { writeGds } from '../src/core/gds/write.js';
import { readGds } from '../src/core/gds/read.js';
import { findExactDuplicates } from '../src/core/gds/dedupe.js';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// cell BB: the same 10 nm square on 1/0, 2/0, 1/0, 2/0 and on the marker layer 10/0, plus a different
// one; BB placed 2 × 2. Top: a pad twice on 1/0 (once at another dose), and a pad that only overlaps.
const build = () => {
  const lib = makeLibrary('DUP', 'TOP');
  lib.cells.BB = makeCell('BB');
  for (const L of ['1/0', '2/0', '1/0', '2/0', '10/0']) lib.cells.BB.shapes.push(makeRect(0, 0, 5, 5, 100, L));
  lib.cells.BB.shapes.push(makeRect(100, 0, 5, 5, 100, '1/0'));
  lib.cells.TOP.refs.push(makeRef('BB', { x: -5000, y: -5000, cols: 2, rows: 2, colStep: [10000, 0], rowStep: [0, 10000] }));
  lib.cells.TOP.shapes.push(makeRect(0, 0, 1000, 500, 100), makeRect(0, 0, 1000, 500, 250), makeRect(500, 0, 1000, 500, 100));
  return lib;
};
const count = (lib) => Object.values(lib.cells).reduce((t, c) => t + c.shapes.length, 0);

section('Finding them');
{
  const lib = build(), d = findExactDuplicates(lib);
  check('4 duplicates: 3 of the square (2 on another layer), 1 pad at another dose; marker and overlap not counted', d.count === 4 && d.crossLayer === 2, `count ${d.count}, crossLayer ${d.crossLayer}`);
  const g = d.groups[0];
  check('worst group first: BB at (0, 0), 4 copies on 1/0 and 2/0, placed 4 times', g.cell === 'BB' && g.x === 0 && g.y === 0 && g.copies === 4 && g.layers.join() === '1/0,2/0' && g.placed === 4, JSON.stringify(g));
  const n0 = count(lib); d.remove();
  const bb = lib.cells.BB.shapes.map((s) => s.layer).join();
  check('remove() keeps the first copy, the marker and the different shapes', count(lib) === n0 - 4 && bb === '1/0,10/0,1/0' && lib.cells.TOP.shapes.length === 2 && lib.cells.TOP.shapes[0].dose === 100, `${n0} → ${count(lib)}; BB ${bb}`);
  check('a second search finds none', findExactDuplicates(lib).count === 0);
  const clean = makeLibrary(); clean.cells.TOP.shapes.push(makeRect(0, 0, 100, 100, 100), makeRect(0, 0, 100, 100, 100, '10/0'));
  check('a shape and its copy on a marker layer: not a duplicate', findExactDuplicates(clean).count === 0);
}

section('Through GDS');
const OUT = fileURLToPath(new URL('./out/', import.meta.url));
if (!existsSync(OUT)) mkdirSync(OUT, { recursive: true });
const FILE = path.join(OUT, 'g7d-dupes.gds');
let nFile = 0;
{
  writeFileSync(FILE, writeGds(build(), {}).bytes);
  const { library } = readGds(new Uint8Array(await import('node:fs').then((fs) => fs.readFileSync(FILE))));
  const d = findExactDuplicates(library);
  nFile = count(library);
  // GDS has no layer purposes: 10/0 comes back as an ordinary (exposed) layer, so its square is a 5th
  check('written and read back: 5 found (10/0 is an exposed layer once imported)', d.count === 5 && d.crossLayer === 3, `count ${d.count}, crossLayer ${d.crossLayer}, ${count(library)} shapes`);
}

section('In the page: the import dialog');
if (process.env.EBW_SKIP_BROWSER) console.log('   skipped');
else {
  if (!existsSync(path.join(SIMS_DIR, 'EBL Workbench.html'))) { console.error('build first: node build.js'); process.exit(1); }
  const { launch } = await import('./cdp.js');
  const page = await launch({ width: 1600, height: 1000 });
  const ev = (e) => page.eval(e);
  const waitFor = async (expr, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(100); } return false; };
  const shapes = `Object.values(__workbench.app.project.library.cells).reduce((t, c) => t + c.shapes.length, 0)`;
  const title = `document.querySelector('#modal h2')?.textContent`;
  const importIt = async () => {
    await page.clickEl('#tabs button[data-tab="file"]'); await page.clickEl('#btnImportGds');
    const doc = await page.send('DOM.getDocument', { depth: 1 });
    const { nodeId } = await page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#fileInput' });
    await page.send('DOM.setFileInputFiles', { nodeId, files: [FILE] });
    await waitFor(`/Import g7d/.test(${title} || '')`);
    await page.clickEl('#modalBack [data-primary]');
    return waitFor(`(${title}) === 'Exact duplicates' && document.getElementById('modalBack').classList.contains('show')`);
  };
  const btn = (label) => ev(`(() => { const b = [...document.querySelectorAll('#modal .actions button')].find((x) => x.textContent === ${JSON.stringify(label)}); b.click(); return !!b; })()`);
  try {
    await page.send('DOM.enable');
    await page.goto(pageUrl('?fresh=1'));
    const n0 = nFile;                                           // shapes in the file, each cell counted once
    check('Import opens the duplicates dialog', await importIt(), await ev(title));
    const main = await ev(`document.getElementById('dupMain').textContent`);
    check('"I found 5 exact duplicates and will delete them."', /I found 5 exact duplicates and will delete them\./.test(main), main);
    check('buttons Cancel, Tell me more, Proceed (primary)', (await ev(`[...document.querySelectorAll('#modal .actions button')].map((b) => b.textContent + (b.dataset.primary ? '*' : '')).join('|')`)) === 'Cancel|Tell me more|Proceed*');
    await btn('Tell me more');
    check('Tell me more: the explanation and the table, dialog still open', await ev(`!document.getElementById('dupMore').hidden && document.getElementById('modalBack').classList.contains('show') && /separate exposures/.test(document.getElementById('dupMore').textContent) && document.querySelectorAll('.duptable tr').length === 3`));
    await btn('Proceed');
    check('Proceed: imported without the 5', await waitFor(`${shapes} === ${n0 - 5}`), `${await ev(shapes)} shapes`);
    check('the toast says so', await waitFor(`/5 exact duplicates deleted/.test(document.body.textContent)`));
    // Cancel keeps them; so does Esc
    check('again: dialog', await importIt());
    await btn('Cancel');
    check('Cancel: imported with them', await waitFor(`${shapes} === ${n0}`), `${await ev(shapes)} shapes`);
    check('again: dialog', await importIt());
    await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    check('Esc: as Cancel (imported, duplicates kept)', await waitFor(`!document.getElementById('modalBack').classList.contains('show') && ${shapes} === ${n0}`), `${await ev(shapes)} shapes`);
    check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | ').slice(0, 300));
  } catch (e) { check('browser run completed', false, e.message); } finally { await page.close(); }
}
process.exit(summary('G7D exact duplicates') ? 1 : 0);
