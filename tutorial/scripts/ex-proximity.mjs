// Exposure — see the proximity effect. On the demo at 100 kV / Si the designed dose is 100 µC/cm²;
// delivered: the large pad ~80, the narrow lines ~60, a backscatter halo between (measured
// 2026-10-02 from the profile).
export const segments = [
  { id: 'intro', text: 'The Exposure tab shows the dose the resist actually receives: the demo layout, under the P S F in use.' },
  { id: 'auto', text: 'Pick a colour scale with more contrast, Turbo for instance, and tick auto, so it spans the doses that are really there.' },
  { id: 'map', text: 'Move the pointer over the map to read the dose anywhere. The pattern asks for a hundred. The big pad gets about eighty, the narrow lines only about sixty.' },
  { id: 'why', text: 'The difference is backscatter. A big shape collects its own, from tens of micrometres around. A thin line has almost nothing around it to collect from.' },
  { id: 'profile', text: 'The cut-line gives the profile below. Green is the design, black is what is delivered. Between the shapes, the backscatter fog never quite drops to zero.' },
  { id: 'edge', text: 'The dotted line is half the nominal dose. Where the black curve crosses it, a developed edge lands. The lines only just make it, so they come out narrower than drawn.' },
  { id: 'outro', text: 'Proximity correction fixes this. That is the next tutorial.' },
];

export async function run(r) {
  const onMap = (fx, fy) => r.ev(`(() => { const b = document.getElementById('exCanvas').getBoundingClientRect(); return { x: b.left + b.width * ${fx}, y: b.top + b.height * ${fy} }; })()`);
  r.titleCard('See the proximity effect<small>Exposure · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="exposure"]', null, 1.0); await r.waitFor(`/cells of/.test(document.getElementById('exStatus').textContent)`, 20); await r.moveTo(await onMap(0.5, 0.45), 1.0); });
  await r.segment('auto', async () => { await r.choose('#exCmap', 'turbo', 'Turbo'); await r.clickEl('#exAuto'); await r.idle(0.8); });
  await r.segment('map', async () => {
    r.highlight('#exReadout', 6);
    await r.moveTo(await onMap(0.18, 0.5), 1.2); await r.idle(1.2);   // the pad
    await r.moveTo(await onMap(0.555, 0.5), 1.4); await r.idle(1.2);  // a grating line
  });
  await r.segment('why', async () => { await r.moveTo(await onMap(0.36, 0.5), 1.4); await r.idle(0.6); await r.moveTo(await onMap(0.82, 0.42), 1.4); });
  await r.segment('profile', async () => { await r.scrollTo('#exChart', 1.0, 0.55); await r.moveTo(await r.at('#exChart', null, 200, 0), 1.0); await r.idle(0.6); await r.moveTo(await r.at('#exChart', null, 380, 40), 1.0); });
  await r.segment('edge', async () => { await r.moveTo(await r.at('#exChart', null, 560, 0), 1.2); await r.idle(0.8); await r.moveTo(await r.at('#exChart', null, 620, -20), 0.8); });
  await r.segment('outro', async () => { await r.scrollTop(0.8); await r.moveTo(await r.at('#exPcMethod'), 1.0); });
}
