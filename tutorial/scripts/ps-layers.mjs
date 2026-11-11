// Pattern Studio — layers: show/hide all, moving shapes between layers (cut, pick a layer, paste in
// place), beam step and current per layer, the high-resolution PEC flag, and a PEC zone on 201/0.
// Written 2026-10-06. Demo layout (nm): pad 50 µm at (50, -60) µm on 1/0, grating x 128–155 µm.
export const segments = [
  { id: 'intro', text: 'The layers panel lists every layer of the layout. The round button picks the active layer, where new shapes go. The tick box shows or hides a layer.' },
  { id: 'showhide', text: 'Hide all and Show all switch every layer at once, which helps when a large imported layout has dozens.' },
  { id: 'cut', text: 'Shapes move between layers by cut and paste. Select the big pad, and press Control X.' },
  { id: 'paste', text: 'Make Exposure 2 the active layer, and press Control V. The pad comes back exactly where it was, now on Exposure 2.' },
  { id: 'beam', text: 'Each written layer has its own beam step and beam current. A large pad does not need a fine beam: give this layer a twenty nanometre step and twenty nanoamps. The writing time in Exposure follows from these, layer by layer.' },
  { id: 'pec', text: 'The proximity correction setting marks a layer as high resolution. In the high-resolution correction, these layers are always corrected in full, wherever they lie on the chip. Mark the fine features on Exposure as high resolution.' },
  { id: 'zone', text: 'Layer two zero one is not written. Rectangles drawn on it are P E C zones: everything inside them is corrected in full too. Draw one around the grating.' },
  { id: 'outro', text: 'Control C and Control V copy the same way, and every step can be undone with Control Z.' },
];

export async function run(r) {
  const W2S = (x, y) => r.ev(`(() => { const p = window.__workbench.editor._test.w2s(${x}, ${y}), b = document.getElementById('layoutCanvas').getBoundingClientRect(); return { x: b.left + p.x, y: b.top + p.y }; })()`);
  const radio = (i) => `#layerList .item[data-i="${i}"] input[name=activeLayer]`;
  const vis = (i) => `#layerList .item[data-i="${i}"] input.vis`;
  r.titleCard('Layers, beams and PEC zones<small>Pattern Studio · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => {
    await r.ensureVisible('#layerList'); r.highlight('#layerList', 3); await r.moveTo(await r.at(radio(0)), 1.0); await r.idle(0.8);
    await r.moveTo(await r.at(vis(0)), 0.6); await r.idle(0.4);
  });
  await r.segment('showhide', async () => {
    await r.clickEl('#layerHideAll'); await r.idle(1.0); await r.clickEl('#layerShowAll'); await r.idle(0.6);
  });
  await r.segment('cut', async () => {
    await r.clickEl('#toolSelect', null, 0.5);
    await r.moveTo(await W2S(50000, -60000), 1.0); await r.click(); await r.idle(0.8);
    await r.keyCombo('x', 'Ctrl + X'); await r.idle(0.6);
  });
  await r.segment('paste', async () => {
    await r.clickEl(radio(1), null, 0.8); await r.idle(0.5);
    await r.moveTo(await W2S(50000, -60000), 0.9); await r.keyCombo('v', 'Ctrl + V'); await r.idle(1.0);
  });
  await r.segment('beam', async () => {
    r.highlight('#layerStep', 2.0); await r.type('#layerStep', '20', 0.7); await r.idle(0.3);
    r.highlight('#layerCur', 2.0); await r.type('#layerCur', '20', 0.6); await r.idle(0.6);
  });
  await r.segment('pec', async () => {
    await r.clickEl(radio(0), null, 0.8); await r.idle(0.4);
    await r.choose('#layerPec', 'high', 'High resolution'); await r.idle(0.4);
    r.highlight('#layerList', 2); await r.moveTo(await r.at(`#layerList .item[data-i="0"] .meta`), 0.8);
  });
  await r.segment('zone', async () => {
    await r.clickEl(radio(4), null, 0.8); await r.idle(0.3);
    await r.clickEl('#toolRect', null, 0.6); await r.idle(0.3);
    await r.moveTo(await W2S(118000, -36000), 0.9); await r.dragTo(await W2S(165000, -84000), 1.3);
    await r.clickEl('#toolSelect', null, 0.5);
  });
  await r.segment('outro', async () => { await r.idle(1.0); });
}
