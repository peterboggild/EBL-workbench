// Pattern Studio — Arrays the fast way (the pilot, on the shared recorder).
export const segments = [
  { id: 'intro', text: "This is Pattern Studio, the layout editor of the E B L Workbench. Let's build an array by hand." },
  { id: 'select', text: 'Click a shape to select it, then press Control D. A copy appears, slightly offset.' },
  { id: 'move', text: 'Drag the copy to where the next element should go.' },
  { id: 'repeat', text: 'Now every further Control D repeats exactly that step. Four more presses, and the row is done.' },
  { id: 'lasso', text: 'Below are some shapes that need tidying. Hold Control and draw a lasso around them.' },
  { id: 'menu', text: 'Right-click the selection. You can align, distribute, flip, and rotate.' },
  { id: 'aligntop', text: 'Align top lines up their top edges.' },
  { id: 'dist', text: 'And distribute horizontally evens out the gaps between them.' },
  { id: 'outro', text: 'Every step can be undone with Control Z, and redone with Control Y.' },
];

export async function run(r) {
  const scene = await r.ev(`(() => {
    const E = window.__workbench.editor, T = E._test, S = E.state;
    const L = T.shapes(), lay = (L[0] && L[0].layer) || '1/0';
    L.length = 0; T.refs().length = 0; S.selection.clear(); S.snap = false;
    let n = 0;
    const R = (cx, cy, hw, hh) => ({ id: 'tut' + (n++), kind: 'rect', layer: lay, cx, cy, rot: 0, hw, hh, dose: 100, writeDose: null, groupId: null });
    L.push(R(0, 0, 600, 1200));
    L.push(R(1500, -8200, 600, 900), R(5600, -9300, 900, 500), R(8600, -8700, 400, 1300), R(14600, -9600, 750, 750));
    T.changed('tutorial scene');
    const cx = 7500, cy = -4600, wN = 23000, hN = 15500, s = Math.max(wN / S.W, hN / S.H);
    E.setView({ s, ox: cx - S.W * s / 2, oy: cy + S.H * s / 2 });
    T.setTool && T.setTool('select');
    return { ids: L.map((q) => q.id) };
  })()`);
  const W2S = (x, y) => r.ev(`(() => { const p = window.__workbench.editor._test.w2s(${x}, ${y}), b = document.getElementById('layoutCanvas').getBoundingClientRect(); return { x: b.left + p.x, y: b.top + p.y }; })()`);
  const shapeAt = async (i) => { const q = await r.ev(`(() => { const s = window.__workbench.editor._test.shapes().find((q) => q.id === ${JSON.stringify(scene.ids[i])}); return { x: s.cx, y: s.cy }; })()`); return W2S(q.x, q.y); };

  r.titleCard('Arrays the fast way<small>Pattern Studio · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => { await r.moveTo(await r.at('#tabs button', 'Pattern Studio'), 1.0); await r.idle(1.2); await r.moveTo(await shapeAt(0), 1.2); });
  await r.segment('select', async () => { await r.idle(0.3); await r.click(); await r.idle(2.0); await r.keyCombo('d', 'Ctrl + D'); await r.idle(0.6); });
  await r.segment('move', async () => {
    const copy = await r.ev(`(() => { const s = window.__workbench.editor._test.selectedShapes()[0]; return { x: s.cx, y: s.cy }; })()`);
    await r.moveTo(await W2S(copy.x, copy.y), 0.6);
    await r.press(); await r.moveTo(await W2S(3000, 0), 1.4); await r.release(); await r.idle(0.2);
  });
  await r.segment('repeat', async () => { await r.idle(1.2); for (let k = 0; k < 4; k++) { await r.keyCombo('d', 'Ctrl + D'); await r.idle(0.85); } });
  await r.segment('lasso', async () => {
    const loop = [[-600, -6200], [8000, -6000], [17000, -6400], [17200, -11400], [8000, -11800], [-600, -11300]];
    await r.moveTo(await W2S(...loop[0]), 1.6);
    r.setMods(2); r.badge('Ctrl + drag', 3.6);
    await r.press();
    for (const p of [...loop.slice(1), loop[0]]) await r.moveTo(await W2S(...p), 0.45);
    await r.release(); r.setMods(0); await r.idle(0.3);
  });
  await r.segment('menu', async () => {
    await r.moveTo(await shapeAt(2), 0.7); await r.idle(0.2); await r.click('right'); await r.idle(0.4);
    for (const label of ['Align left', 'Align top', 'Distribute horizontally', 'Flip horizontally', 'Rotate 90° anticlockwise']) { const p = await r.at('#ctxMenu .item', label); if (p) await r.moveTo(p, 0.55); }
  });
  await r.segment('aligntop', async () => { const p = await r.at('#ctxMenu .item', 'Align top'); if (p) { await r.moveTo(p, 0.6); await r.idle(0.2); await r.click(); } });
  await r.segment('dist', async () => {
    await r.moveTo(await shapeAt(2), 0.6); await r.click('right'); await r.idle(0.3);
    const p = await r.at('#ctxMenu .item', 'Distribute horizontally'); if (p) { await r.moveTo(p, 0.7); await r.idle(0.2); await r.click(); }
  });
  await r.segment('outro', async () => { await r.idle(1.2); await r.keyCombo('z', 'Ctrl + Z'); await r.idle(1.0); await r.keyCombo('y', 'Ctrl + Y'); });
}
