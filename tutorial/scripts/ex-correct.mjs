// Exposure — correct it, and check the correction (Peter, 2026-10-02: mention that the raster,
// unconstrained correction can be used to check how the fractured / large-scale one went).
// Revised 2026-10-06: the method list (four methods, default = long range only), the Fit
// (Contour / Control points) and Precision, the held-at-the-dose-limit row.
export const segments = [
  { id: 'intro', text: 'Proximity correction changes the writing doses, so that every edge receives half the nominal dose, whatever its neighbourhood.' },
  { id: 'methods', text: 'There are four methods. The default corrects the long range only: the backscatter. Choose the full fractured correction. It cuts every shape into edge strips, corners and interior tiles, and solves one dose for each, over the whole layout at once.' },
  { id: 'fit', text: 'The fit decides what the doses are solved for. Control points meets one point per fragment exactly: good for large, regular structures. Contour samples every outline and fits it as a whole, which keeps narrow features from overshooting. Precision sets how closely the outline is sampled.' },
  { id: 'corner', text: 'With small features, set the corner piece to a quarter of the edge. Every edge then keeps a piece of its own.' },
  { id: 'run', text: 'Press Fracture and correct. The progress bar shows each stage and the time left, and Cancel stops a long run.' },
  { id: 'result', text: 'The fragments are drawn on the map, coloured by dose. The table gives the worst error, after rounding the doses to classes a writer can use. If some points cannot be met at any dose, a row says how many, and where.' },
  { id: 'apply', text: 'Use as writing data, and every view, the 3D surface, and Fab Studio, expose with it.' },
  { id: 'profile', text: 'The black profile now follows the design: the pad and the lines all reach a hundred, with the edges at half.' },
  { id: 'check', text: 'To check how the correction went, compute the raster correction for this view. It is the unconstrained solution: no fragments, no dose classes. It is drawn in red.' },
  { id: 'verdict', text: 'Where black lies on red, the fractured correction did as well as any correction can. A gap would show where it falls short.' },
  { id: 'outro', text: 'For a large chip, correct a region or the critical parts first: that is the next tutorial.' },
];

export async function run(r) {
  const onMap = (fx, fy) => r.ev(`(() => { const b = document.getElementById('exCanvas').getBoundingClientRect(); return { x: b.left + b.width * ${fx}, y: b.top + b.height * ${fy} }; })()`);
  r.titleCard('Correct it — and check the correction<small>Exposure · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => {
    await r.clickEl('#tabs button[data-tab="exposure"]', null, 1.0);
    await r.waitFor(`/cells of/.test(document.getElementById('exStatus').textContent)`, 20);
    await r.choose('#exCmap', 'turbo'); await r.clickEl('#exAuto', null, 0.6);
  });
  await r.segment('methods', async () => {
    await r.ensureVisible('#exPcMethod'); r.highlight('#exPcMethod', 3.0); await r.moveTo(await r.at('#exPcMethod'), 0.8); await r.idle(1.6);
    await r.choose('#exPcMethod', 'frac', 'Fractured — edges, corners, interior'); r.highlight('#exPcFracBox', 2.6); await r.idle(0.6);
  });
  await r.segment('fit', async () => {
    await r.ensureVisible('#exFrFit'); r.highlight('#exFrFit', 2.4); await r.moveTo(await r.at('#exFrFit'), 0.8); await r.idle(1.4);
    await r.choose('#exFrFit', 'contour', 'Contour'); await r.idle(0.6);
    r.highlight('#exFrAcc', 2.2); await r.moveTo(await r.at('#exFrAcc'), 0.7); await r.idle(0.8);
    await r.choose('#exFrAcc', '25', 'Standard');
  });
  await r.segment('corner', async () => { await r.ensureVisible('#exFrCornerFrac'); await r.choose('#exFrCornerFrac', '0.25', '¼ of the edge'); });
  await r.segment('run', async () => {
    await r.clickEl('#exFrRun'); r.highlight('#exFrProg', 4);
    await r.idle(0.8); r.highlight('#exFrCancel', 1.6); await r.moveTo(await r.at('#exFrCancel'), 0.6);
    await r.waitFor(`/Done/.test(document.getElementById('exFrStatus').textContent)`, 90);
    await r.idle(0.5);
  });
  await r.segment('result', async () => { await r.moveTo(await onMap(0.2, 0.3), 1.0); await r.idle(0.5); await r.ensureVisible('#exFrTable'); r.highlight('#exFrTable', 3.6); await r.moveTo(await r.at('#exFrTable'), 1.0); });
  await r.segment('apply', async () => { await r.clickEl('#exFrApply'); await r.waitFor(`/cells of/.test(document.getElementById('exStatus').textContent)`, 20); await r.idle(0.5); });
  await r.segment('profile', async () => { await r.scrollTo('#exChart', 1.0, 0.5); await r.moveTo(await r.at('#exChart', null, 200, -40), 1.0); await r.idle(0.4); await r.moveTo(await r.at('#exChart', null, 600, -40), 1.2); });
  await r.segment('check', async () => {
    r.highlight('#exWiener', 2.6); await r.clickEl('#exWiener');
    await r.waitFor(`/Done/.test(document.getElementById('exWStatus').textContent)`, 30); await r.idle(0.4);
  });
  await r.segment('verdict', async () => { await r.moveTo(await r.at('#exChart', null, 140, -45), 1.0); await r.idle(0.6); await r.moveTo(await r.at('#exChart', null, 600, -45), 1.4); });
  await r.segment('outro', async () => { await r.scrollTop(0.8); await r.moveTo(await r.at('#exFrScope'), 1.0); });
}
