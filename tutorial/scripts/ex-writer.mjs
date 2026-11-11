// Exposure — hand it to the writer: fractured correction in use, shot count and writing time,
// dose classes, GDS export with the class layers + dose table, the writing-data JSON.
export const segments = [
  { id: 'intro', text: 'Once the pattern is corrected, two questions are left for the writer: how long will it take, and what file does it need.' },
  { id: 'correct', text: 'Run the fractured correction, and use it as writing data, as in the earlier tutorial.' },
  { id: 'shots', text: 'Under Shots, the panel counts the shots, and estimates the exposure time and the dwell per shot, layer by layer.' },
  { id: 'change', text: 'The beam step and the current belong to the layer, so they are set in Pattern Studio, under Layers. A coarser step and more current, and the time drops. This counts beam-on time only: no settling, no stage moves.' },
  { id: 'classes', text: 'A writer accepts a limited number of doses. Each fragment\'s dose is rounded to the nearest of the dose classes, sixty-four here, and the error after rounding is in the table.' },
  { id: 'export', text: 'Export G D S, and choose Dose classes. Every fragment goes on the layer and datatype of its class, and a text file lists the relative dose of every class.' },
  { id: 'json', text: 'Export writing data saves the same thing as a J S O N file, with the hierarchy and the arrays kept.' },
  { id: 'outro', text: 'That is the whole path: from drawing, through the P S F and the correction, to the file for the writer.' },
];

export async function run(r) {
  r.titleCard('Hand it to the writer<small>Exposure · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => {
    await r.clickEl('#tabs button[data-tab="exposure"]', null, 1.0);
    await r.waitFor(`/cells of/.test(document.getElementById('exStatus').textContent)`, 20);
    await r.choose('#exCmap', 'turbo'); await r.clickEl('#exAuto', null, 0.6);
  });
  await r.segment('correct', async () => {
    await r.choose('#exPcMethod', 'frac', 'Fractured'); await r.choose('#exFrCornerFrac', '0.25');
    await r.clickEl('#exFrRun'); await r.waitFor(`/Done/.test(document.getElementById('exFrStatus').textContent)`, 60);
    await r.clickEl('#exFrApply'); await r.waitFor(`/In use/.test(document.getElementById('exFrStatus').textContent)`, 20); await r.idle(0.4);
  });
  await r.segment('shots', async () => { await r.ensureVisible('#exShInfo'); r.highlight('#exShInfo', 3.4); await r.moveTo(await r.at('#exShInfo'), 0.9); await r.idle(0.6); });
  await r.segment('change', async () => {
    await r.scrollTop(0.4); await r.clickEl('#tabs button[data-tab="layout"]', null, 0.8);
    await r.ensureVisible('#layerBeam'); r.highlight('#layerBeam', 2.4); await r.moveTo(await r.at('#layerBeam'), 0.7);
    await r.type('#layerStep', '10'); await r.type('#layerCur', '10');
    await r.clickEl('#tabs button[data-tab="exposure"]', null, 0.8);
    await r.ensureVisible('#exShInfo'); r.highlight('#exShInfo', 2.6); await r.moveTo(await r.at('#exShInfo'), 0.7);
  });
  await r.segment('classes', async () => { await r.ensureVisible('#exFrTable'); r.highlight('#exFrTable', 3.6); await r.moveTo(await r.at('#exFrTable'), 1.0); await r.idle(0.4); r.highlight('#exFrClasses', 1.8); await r.moveTo(await r.at('#exFrClasses'), 0.7); });
  await r.segment('export', async () => {
    await r.scrollTop(0.5); await r.clickEl('#btnExportGds'); await r.waitFor(`document.getElementById('gdsMode')`, 10);
    await r.choose('#gdsMode', 'classes', 'Dose classes'); r.highlight('#gdsNote', 3); await r.moveTo(await r.at('#gdsNote'), 0.8); await r.idle(1.2);
    await r.clickEl('#modalBack [data-primary]', null, 0.7); await r.idle(0.6);
  });
  await r.segment('json', async () => { await r.ensureVisible('#exFrExport'); r.highlight('#exFrExport', 2.6); await r.moveTo(await r.at('#exFrExport'), 0.9); });
  await r.segment('outro', async () => { await r.scrollTop(0.6); await r.moveTo(await r.at('#exCanvas'), 1.0); await r.idle(0.4); });
}
