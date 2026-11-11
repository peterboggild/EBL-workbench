// Fab Studio — from layout to resist profile: the demo's "Grating cut (2D)" device area, PMMA,
// exposure with the layout dose at the suggested scale, development.
export const segments = [
  { id: 'intro', text: 'Fab Studio runs the process on your layout: spin, expose, develop, deposit, on a sample cut from the pattern.' },
  { id: 'sample', text: 'First, choose what to simulate. Here, the device area across the grating, as a 2D cut: a cross-section through the lines.' },
  { id: 'build', text: 'Build the sample. A silicon substrate, with the voxel size set by the budget.' },
  { id: 'spin', text: 'Add a step: spin eighty nanometres of P M M A. The curve below the form is its contrast curve: how much resist is left after development, against dose.' },
  { id: 'expose', text: 'Next, expose with the dose from the layout: the delivered dose of the Exposure tab, P S F included. The strip above the cross-section previews it.' },
  { id: 'scale', text: 'The suggested dose scale puts the pattern edges at this resist\'s D one hundred, so the developed edges land where they were drawn.' },
  { id: 'develop', text: 'Run the exposure, then develop. The resist clears where it received enough dose.' },
  { id: 'read', text: 'The cross-section shows the result: openings in the resist where the grating lines were written. Hover over it to read the stack in any column.' },
  { id: 'threed', text: 'Fab Studio also works in 3D. Switch the sample to the line end, as a 3D block, and Rebuild and replay runs the same flow on it.' },
  { id: 'view', text: 'Open the 3D view, and raise the height factor, so that eighty nanometres of resist read on a sample twelve micrometres wide. Drag to turn it. The opening ends where the line ends.' },
  { id: 'outro', text: 'From here, add metal and lift it off, or etch. Every step stays in the flow on the right, to edit, undo, and replay.' },
];

export async function run(r) {
  const cs = (fx, fy) => r.ev(`(() => { const b = document.getElementById('fabCanvas2d').getBoundingClientRect(); return { x: b.left + b.width * ${fx}, y: b.top + b.height * ${fy} }; })()`);
  r.titleCard('From layout to resist profile<small>Fab Studio · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="fab"]', null, 1.0); await r.idle(0.6); await r.moveTo(await cs(0.5, 0.4), 1.0); });
  await r.segment('sample', async () => {
    const v = await r.ev(`[...document.getElementById('fabSource').options].find((o) => /Grating cut/.test(o.textContent)).value`);
    await r.choose('#fabSource', v, 'Grating cut (2D)');
    await r.choose('#fabMode', '2d');
    r.highlight('#fabSampleInfo', 2.4); await r.idle(0.6);
  });
  await r.segment('build', async () => { await r.clickEl('#fabBuild'); await r.waitFor(`${'__workbench.fabTab'}.engine.state.W > 0`, 20); await r.idle(0.6); });
  await r.segment('spin', async () => {
    await r.choose('#fabStep', 'spinresist', 'Spin resist'); await r.choose('#fpPreset', 'PMMA', 'PMMA'); await r.type('#fpRThick', '80');
    r.highlight('#fpCurve', 2.8); await r.idle(0.5);
    await r.clickEl('#fabRun'); await r.waitFor(`__workbench.fabTab.state.flow.length === 1`, 20); await r.idle(0.4);
  });
  await r.segment('expose', async () => {
    await r.choose('#fpSource', 'layout', 'Dose from the layout');
    await r.waitFor(`__workbench.fabTab.state.pendingMaps`, 30);
    await r.moveTo(await cs(0.5, 0.06), 1.0); await r.idle(0.6);
  });
  await r.segment('scale', async () => { r.highlight('#fpLayoutRow', 3.2); await r.moveTo(await r.at('#fpScale'), 0.9); await r.idle(0.5); });
  await r.segment('develop', async () => {
    await r.clickEl('#fabRun'); await r.waitFor(`__workbench.fabTab.state.flow.length === 2`, 40); await r.idle(0.5);
    await r.clickEl('#fabRun'); await r.waitFor(`__workbench.fabTab.state.flow.length === 3`, 40); await r.idle(0.4);
  });
  await r.segment('read', async () => { await r.moveTo(await cs(0.3, 0.45), 1.0); r.highlight('#fabHover', 3); await r.idle(0.4); await r.moveTo(await cs(0.62, 0.45), 1.4); });
  await r.segment('threed', async () => {
    await r.scrollTop(0.5);
    const v = await r.ev(`[...document.getElementById('fabSource').options].find((o) => /Line end/.test(o.textContent)).value`);
    await r.choose('#fabSource', v, 'Line end (3D)'); await r.choose('#fabMode', '3d', '3D block');
    await r.clickEl('#fabReplay'); await r.waitFor(`__workbench.fabTab.engine.state.D > 1 && /Replayed/.test(document.getElementById('fabStatus').textContent)`, 60); await r.idle(0.4);
  });
  await r.segment('view', async () => {
    await r.clickEl('#fabView3D'); await r.idle(0.6);
    await r.moveTo(await r.at('#fab3H'), 0.7);
    for (const h of [3, 6, 9, 12]) { await r.ev(`(() => { const e = document.getElementById('fab3H'); e.value = '${h}'; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); })()`); await r.idle(0.25); }
    const c = await r.ev(`(() => { const b = document.getElementById('fabCanvas3d').getBoundingClientRect(); return { x: b.left + b.width * 0.55, y: b.top + b.height * 0.75 }; })()`);
    await r.moveTo(c, 0.8); await r.press(); await r.moveTo({ x: c.x - 160, y: c.y + 60 }, 1.6); await r.release(); await r.idle(0.3);
  });
  await r.segment('outro', async () => { await r.moveTo(await r.at('#fabFlow'), 1.2); await r.idle(0.6); });
}
