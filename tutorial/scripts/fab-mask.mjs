// Fab Studio — quick concepts with the mask editor: free sample, PMMA, shapes drawn on the grid,
// each with its own dose, develop, and the result in 3D.
export const segments = [
  { id: 'intro', text: 'To try an idea quickly, you do not need a layout. Choose Free sample: a piece of substrate, the size you give it.' },
  { id: 'build', text: 'Build it, and spin eighty nanometres of P M M A.' },
  { id: 'editor', text: 'In the exposure step, choose shapes drawn here. The field is the write field, and the dashed rectangle is the sample: only what lies inside it reaches the wafer.' },
  { id: 'rect', text: 'The dose box sets the dose of the next shape: five hundred and fifty, comfortably above D one hundred. Then drag a rectangle. Every corner snaps to the grid.' },
  { id: 'grid', text: 'The arrows step the grid: down for small features, up for big ones.' },
  { id: 'shapes', text: 'Circles are dragged too. Polygons are clicked corner by corner, and closed on the first corner. Each shape keeps its own dose: this circle gets three hundred and eighty, between D zero and D one hundred, so it will only partly clear.' },
  { id: 'preview', text: 'The strip above the cross-section shows the dose the sample receives, and the contrast curve marks each shape\'s dose against the resist.' },
  { id: 'develop', text: 'Run the exposure, and develop.' },
  { id: 'threed', text: 'A free sample is a 3D block. Open the 3D view and set the height factor to see the openings through the resist.' },
  { id: 'outro', text: 'Right-click deletes a shape, and Control Z undoes the last one. The shapes are saved with the step.' },
];

export async function run(r) {
  const F = '__workbench.fabTab';
  const nm = async (x, y) => r.ev(`(() => { const s = ${F}.engine.state, b = document.querySelector('#fpMaskHost .me-canvas').getBoundingClientRect(); return { x: b.left + (${x} / s.wfW) * b.width, y: b.top + (${y} / s.wfD) * b.height }; })()`);
  r.titleCard('Quick concepts with the mask editor<small>Fab Studio · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="fab"]', null, 1.0); await r.choose('#fabSource', 'free', 'Free sample'); await r.choose('#fabMode', '3d', '3D block'); r.highlight('#fabFreeRow', 2.4); await r.moveTo(await r.at('#fabFreeW'), 0.8); });
  await r.segment('build', async () => {
    await r.clickEl('#fabBuild'); await r.waitFor(`${F}.engine.state.W > 0`, 20);
    await r.choose('#fabStep', 'spinresist', 'Spin resist'); await r.choose('#fpPreset', 'PMMA'); await r.type('#fpRThick', '80', 0.4);
    await r.clickEl('#fabRun'); await r.waitFor(`${F}.state.flow.length === 1`, 20); await r.idle(0.3);
  });
  await r.segment('editor', async () => {
    await r.choose('#fpSource', 'custom', 'Shapes drawn here'); await r.idle(0.4);
    await r.ensureVisible('#fpMaskHost .me-canvas');
    await r.moveTo(await nm(750, 500), 1.0); await r.idle(0.6); await r.moveTo(await nm(260, 260), 0.9);
  });
  await r.segment('rect', async () => { await r.type('#fpMaskHost .me-dose', '550', 0.5); await r.moveTo(await nm(352, 303), 0.8); await r.dragTo(await nm(548, 697), 1.1); });
  await r.segment('grid', async () => {
    await r.clickEl('#fpMaskHost .me-gup', null, 0.6); await r.idle(0.5);
    await r.clickEl('#fpMaskHost .me-gdn', null, 0.4); await r.idle(0.3); await r.clickEl('#fpMaskHost .me-gdn', null, 0.3); await r.idle(0.4);
  });
  await r.segment('shapes', async () => {
    await r.clickEl('#fpMaskHost [data-tool="circle"]', null, 0.6); await r.type('#fpMaskHost .me-dose', '380', 0.5);
    await r.moveTo(await nm(640, 420), 0.7); await r.dragTo(await nm(820, 580), 0.9);
        await r.clickEl('#fpMaskHost [data-tool="poly"]', null, 0.5); await r.type('#fpMaskHost .me-dose', '550', 0.4);
    for (const p of [[900, 300], [1180, 300], [1040, 700], [900, 300]]) { await r.moveTo(await nm(...p), 0.5); await r.click(); await r.idle(0.15); }
  });
  await r.segment('preview', async () => { await r.scrollTop(0.6); await r.moveTo(await r.at('#fabCanvas2d', null, 0, -150), 1.0); await r.idle(0.6); await r.ensureVisible('#fpCurve'); r.highlight('#fpCurve', 2.6); await r.moveTo(await r.at('#fpCurve'), 0.9); });
  await r.segment('develop', async () => {
    await r.clickEl('#fabRun'); await r.waitFor(`${F}.state.flow.length === 2`, 30); await r.idle(0.3);
    await r.clickEl('#fabRun'); await r.waitFor(`${F}.state.flow.length === 3`, 30); await r.idle(0.3);
    await r.scrollTop(0.6);
  });
  await r.segment('threed', async () => {
    await r.clickEl('#fabView3D'); await r.idle(0.4);
    await r.moveTo(await r.at('#fab3H'), 0.6);
    for (const h of [2, 3]) { await r.ev(`(() => { const e = document.getElementById('fab3H'); e.value = '${h}'; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); })()`); await r.idle(0.25); }
    const c = await r.at('#fabCanvas3d'); await r.moveTo({ x: c.x + 200, y: c.y + 120 }, 0.7); await r.press(); await r.moveTo({ x: c.x + 60, y: c.y + 170 }, 1.4); await r.release();
  });
  await r.segment('outro', async () => { await r.idle(1.0); });
}
