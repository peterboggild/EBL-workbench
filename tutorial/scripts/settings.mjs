// All modules — important settings: the handful changed most often, module by module (Peter,
// 2026-10-02: "an important settings tutorial, going over the most often used settings").
export const segments = [
  { id: 'intro', text: 'A short tour of the settings you will change most often, module by module.' },
  { id: 'nominal', text: 'In Pattern Studio, the nominal dose is the dose new shapes ask for. The correction, the clearing level, and Fab Studio\'s dose scale are all measured against it.' },
  { id: 'grid', text: 'Grid spacing sets the drawing grid and the snap step. G switches snapping on and off.' },
  { id: 'psf', text: 'In the P S F tab, the Monte Carlo panel: the beam energy, the resist thickness, and the substrate. The energy matters most: it sets how far the backscatter reaches. Press Run after changing them.' },
  { id: 'map', text: 'In Exposure: what the map shows, its colour scale, and the detail, which trades speed for resolution.' },
  { id: 'max', text: 'With auto off, max fixes the colour scale. When part of the map is above it, a red lamp says how much is cut. Click the lamp, and auto is back on.' },
  { id: 'frac', text: 'For the fractured correction: the fit, contour or control points, and the precision; the corner piece; the number of dose classes your writer accepts; and the largest dose factor allowed.' },
  { id: 'threed', text: 'In the 3D view: the clearing level, in percent of the nominal dose, and the ceiling, which has its own auto and its own red lamp.' },
  { id: 'fab', text: 'In Fab Studio, the budget sets the voxel size, and so what the simulation can resolve. A resist preset fills in all its development parameters.' },
  { id: 'outro', text: 'Every question mark opens an explanation, and holding K lists the shortcuts of the tab you are in.' },
];

export async function run(r) {
  r.titleCard('Important settings<small>All modules · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => { await r.moveTo(await r.at('#tabs button', 'Pattern Studio'), 1.0); });
  await r.segment('nominal', async () => { await r.ensureVisible('#nominalDose'); r.highlight('#nominalDose', 4.5); await r.moveTo(await r.at('#nominalDose'), 1.0); });
  await r.segment('grid', async () => { r.highlight('#gridUm', 2.4); await r.moveTo(await r.at('#gridUm'), 0.8); await r.idle(0.6); r.highlight('#snapEnable', 2); await r.moveTo(await r.at('#snapEnable'), 0.8); r.badge('G', 1.0); });
  await r.segment('psf', async () => {
    await r.scrollTop(0.4); await r.clickEl('#tabs button[data-tab="psf"]', null, 0.8); await r.idle(0.3);
    for (const id of ['#mcKeV', '#mcResistNm', '#mcSub']) { r.highlight(id, 1.6); await r.moveTo(await r.at(id), 0.7); await r.idle(0.6); }
    r.highlight('#mcRun', 1.6); await r.moveTo(await r.at('#mcRun'), 0.5);
  });
  await r.segment('map', async () => {
    await r.clickEl('#tabs button[data-tab="exposure"]', null, 0.8); await r.waitFor(`/cells of/.test(document.getElementById('exStatus').textContent)`, 20);
    for (const id of ['#exField', '#exCmap', '#exStep']) { r.highlight(id, 1.5); await r.moveTo(await r.at(id), 0.6); await r.idle(0.5); }
  });
  await r.segment('max', async () => {
    await r.type('#exMax', '60'); await r.waitFor(`document.getElementById('exCutLamp').style.display !== 'none'`, 10);
    r.highlight('#exCutLamp', 2.6); await r.moveTo(await r.at('#exCutLamp'), 0.8); await r.idle(1.2); await r.click(); await r.idle(0.6);
  });
  await r.segment('frac', async () => {
    await r.choose('#exPcMethod', 'frac', 'Fractured');
    for (const id of ['#exFrFit', '#exFrAcc', '#exFrCornerFrac', '#exFrClasses', '#exFrMax']) { await r.ensureVisible(id); r.highlight(id, 1.6); await r.moveTo(await r.at(id), 0.7); await r.idle(0.5); }
  });
  await r.segment('threed', async () => {
    await r.scrollTo('#ex3Clear', 1.0, 0.4);
    r.highlight('#ex3Clear', 1.8); await r.moveTo(await r.at('#ex3Clear'), 0.8); await r.idle(0.8);
    r.highlight('#ex3Max', 2.4); await r.moveTo(await r.at('#ex3Max'), 0.8); await r.idle(0.4); await r.moveTo(await r.at('#ex3Auto'), 0.5);
  });
  await r.segment('fab', async () => {
    await r.scrollTop(0.6); await r.clickEl('#tabs button[data-tab="fab"]', null, 0.8); await r.idle(0.3);
    r.highlight('#fabBudget', 1.8); await r.moveTo(await r.at('#fabBudget'), 0.7); await r.idle(0.4);
    r.highlight('#fabNmLat', 1.8); await r.moveTo(await r.at('#fabNmLat'), 0.6); await r.idle(0.3);
    await r.choose('#fabStep', 'spinresist', 'Spin resist'); r.highlight('#fpPreset', 2); await r.moveTo(await r.at('#fpPreset'), 0.6);
  });
  await r.segment('outro', async () => { await r.moveTo(await r.at('.q'), 1.0); await r.idle(0.4); r.badge('hold K', 1.6); await r.idle(0.8); });
}
