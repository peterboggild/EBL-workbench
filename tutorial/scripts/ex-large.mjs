// Exposure — large chips: the Quick method, correcting a selected region, high-resolution parts,
// and the desktop backend. Written 2026-10-06. Demo grating at x 128–155 µm, y −80…−40 µm (nm in code).
export const segments = [
  { id: 'intro', text: 'A real chip can hold hundreds of thousands of shapes. Fracturing all of them takes time and memory, so there are three ways to work on a large layout.' },
  { id: 'quick', text: 'First, Quick. It corrects the long range on a coarse grid, one dose factor per object, for the whole layout in seconds. It is a good first pass, and a good check.' },
  { id: 'region', text: 'Second, correct a region. Choose the full fractured correction, set Correct to selected region, press Pick region, and drag a rectangle on the map, here around the grating.' },
  { id: 'regionrun', text: 'Everything that meets the region, plus a margin, is fractured and solved in full. The rest of the chip still counts: it is exposed at its quick doses, and its backscatter is included.' },
  { id: 'high', text: 'Third, the high-resolution parts. Layers marked high resolution in Pattern Studio, and the P E C zones, are corrected in full wherever they are, and the rest quickly. Nothing is marked in this layout yet, and the panel says how to mark it: that is shown in the layers tutorial.' },
  { id: 'desktop', text: 'For a whole chip in full, start the Workbench with Start E B L Workbench, beside the page. The same page then runs the correction on every core of the computer, with no browser memory limit.' },
  { id: 'outro', text: 'Whichever way, the result is used as writing data in the same way, and checked against the raster correction as before.' },
];

export async function run(r) {
  const E = '__workbench.exposureTab';
  const W2S = (x, y) => r.ev(`(() => { const p = ${E}._test.w2s(${x}, ${y}), b = document.getElementById('exCanvas').getBoundingClientRect(); return { x: b.left + p.x, y: b.top + p.y }; })()`);
  const done = (sec = 120) => r.waitFor(`/^Done/.test(document.getElementById('exFrStatus').textContent)`, sec);
  r.titleCard('Large chips: quick, region, high resolution<small>Exposure · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => {
    await r.clickEl('#tabs button[data-tab="exposure"]', null, 1.0);
    await r.waitFor(`/cells of/.test(document.getElementById('exStatus').textContent)`, 20);
    await r.choose('#exCmap', 'turbo'); await r.clickEl('#exAuto', null, 0.6);
  });
  await r.segment('quick', async () => {
    await r.choose('#exPcMethod', 'fracQuick', 'Quick — long range on a coarse grid');
    await r.clickEl('#exFrRun'); await done(60); await r.idle(0.4);
    await r.ensureVisible('#exFrTable'); r.highlight('#exFrTable', 2.5); await r.moveTo(await r.at('#exFrTable'), 0.8);
  });
  await r.segment('region', async () => {
    await r.choose('#exPcMethod', 'frac', 'Fractured — edges, corners, interior');
    await r.choose('#exFrScope', 'region', 'Selected region only');
    await r.clickEl('#exFrPick', null, 0.6); await r.idle(0.3);
    await r.scrollTop(0.5);
    await r.moveTo(await W2S(118000, -34000), 0.9); await r.dragTo(await W2S(166000, -86000), 1.3); await r.idle(0.3);
    await r.ensureVisible('#exFrRegion'); r.highlight('#exFrRegion', 2.5); await r.moveTo(await r.at('#exFrRegion'), 0.8);
  });
  await r.segment('regionrun', async () => {
    await r.clickEl('#exFrRun'); r.highlight('#exFrProg', 3); await done(180); await r.idle(0.3);
    await r.scrollTop(0.5); await r.moveTo(await W2S(141000, -60000), 1.0); await r.idle(0.6);
  });
  await r.segment('high', async () => {
    await r.choose('#exFrScope', 'high', 'High-resolution parts'); await r.idle(0.3);
    await r.ensureVisible('#exFrRegion'); r.highlight('#exFrRegion', 4); await r.moveTo(await r.at('#exFrRegion'), 0.9);
  });
  await r.segment('desktop', async () => { await r.idle(0.5); await r.moveTo(await r.at('#exFrRun'), 1.0); });
  await r.segment('outro', async () => { await r.choose('#exFrScope', 'all', 'Whole layout'); await r.idle(0.8); });
}
