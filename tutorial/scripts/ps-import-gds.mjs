// Pattern Studio — bring in a real layout (GDS): a CleWin test pattern (fixture),
// the import dialog, the layers, and a device area for Fab Studio.
import path from 'node:path';
import { ROOT } from '../lib.mjs';
const GDS = path.join(ROOT, 'source', 'test', 'fixtures', 'gds', 'ClewinTestpattern.gds');

export const segments = [
  { id: 'intro', text: 'Layouts drawn in CleWin, L-Edit or KLayout come in as G D S two files. Press Import G D S.' },
  { id: 'dialog', text: 'The dialog says what is in the file: its structures, how many shapes, and on which layers.' },
  { id: 'dose', text: 'Every shape gets the nominal dose you set here. For a file already proximity corrected by another program, add its dose table, and the corrected doses come in with it.' },
  { id: 'import', text: 'Import replaces the layout, and keeps the P S F and the other settings.' },
  { id: 'layers', text: 'Each G D S layer becomes a layer here: switch it off, recolour it, or set which one new shapes go on.' },
  { id: 'device', text: 'To simulate part of it in Fab Studio, draw a device area around it, with the Device area tool. Device areas are never exposed.' },
  { id: 'outro', text: 'Export G D S writes the layout back, or, after a correction, the dose classes for the writer.' },
];

export async function run(r) {
  const onCanvas = (fx, fy) => r.ev(`(() => { const b = document.getElementById('layoutCanvas').getBoundingClientRect(); return { x: b.left + b.width * ${fx}, y: b.top + b.height * ${fy} }; })()`);
  r.titleCard('Bring in a real layout (GDS)<small>Pattern Studio · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => {
    await r.clickEl('#btnImportGds', null, 1.2);
    // the file chooser: hand the file to the hidden input, as the user's pick would
    const doc = await r.page.send('DOM.getDocument', { depth: 1 });
    const { nodeId } = await r.page.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#fileInput' });
    await r.page.send('DOM.setFileInputFiles', { nodeId, files: [GDS] });
    await r.waitFor(`document.getElementById('gdsSum')`, 15); await r.idle(0.3);
  });
  await r.segment('dialog', async () => { r.highlight('#gdsSum', 4); await r.moveTo(await r.at('#gdsSum'), 1.0); });
  await r.segment('dose', async () => { r.highlight('#gdsNom', 2.2); await r.moveTo(await r.at('#gdsNom'), 0.8); await r.idle(1.6); r.highlight('#gdsTable', 2.6); await r.moveTo(await r.at('#gdsTable'), 0.8); });
  await r.segment('import', async () => {
    await r.clickEl('#modalBack [data-primary]', null, 0.8);
    await r.waitFor(`!document.getElementById('gdsSum')`, 15); await r.idle(0.6);
    await r.moveTo(await onCanvas(0.5, 0.5), 1.0);
  });
  await r.segment('layers', async () => { await r.ensureVisible('#layerList'); r.highlight('#layerList', 4); await r.moveTo(await r.at('#layerList'), 1.0); });
  await r.segment('device', async () => {
    await r.clickEl('#toolDevice'); await r.idle(0.3);
    await r.moveTo(await onCanvas(0.40, 0.36), 0.8); await r.dragTo(await onCanvas(0.58, 0.58), 1.2);
    await r.clickEl('#toolSelect', null, 0.5);
  });
  await r.segment('outro', async () => { r.highlight('#btnExportGds', 2.4); await r.moveTo(await r.at('#btnExportGds'), 1.0); });
}
