// Pattern Studio — Draw your first pattern.
export const segments = [
  { id: 'intro', text: "Pattern Studio is where the layout is drawn. Let's start on an empty field." },
  { id: 'rect', text: 'Pick the Rectangle tool, and drag on empty space.' },
  { id: 'snap', text: 'Turn on Snap to grid, or press G, and every corner lands on the grid. The spacing is set under Drawing aids, on the left.' },
  { id: 'circle', text: 'The Circle tool draws from the centre outwards.' },
  { id: 'poly', text: 'For a polygon, click corner by corner, and click the first corner again to close it.' },
  { id: 'dose', text: 'Click a shape to select it. Its target dose is the dose the pattern asks for. Here, two hundred and fifty.' },
  { id: 'fuse', text: 'Shapes that overlap can be fused into one object. Shift click both, then Fuse. One outline, one dose, exposed once.' },
  { id: 'outro', text: 'That is a pattern. Next, the Exposure tab shows what the beam actually delivers to it.' },
];

export async function run(r) {
  await r.ev(`(() => {
    const E = window.__workbench.editor, T = E._test, S = E.state;
    T.shapes().length = 0; T.refs().length = 0; S.selection.clear(); S.snap = false;
    const cb = document.getElementById('snapEnable'); if (cb.checked) { cb.checked = false; cb.dispatchEvent(new Event('change')); }
    T.changed('tutorial scene');
    const wN = 30000, hN = 17000, s = Math.max(wN / S.W, hN / S.H);
    E.setView({ s, ox: -S.W * s / 2, oy: S.H * s / 2 });
    T.setTool('select');
  })()`);
  const W2S = (x, y) => r.ev(`(() => { const p = window.__workbench.editor._test.w2s(${x}, ${y}), b = document.getElementById('layoutCanvas').getBoundingClientRect(); return { x: b.left + p.x, y: b.top + p.y }; })()`);
  const drag = async (a, b, sec = 1.0) => { await r.moveTo(await W2S(...a), 0.6); await r.press(); await r.moveTo(await W2S(...b), sec); await r.release(); await r.idle(0.25); };

  r.titleCard('Draw your first pattern<small>Pattern Studio · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => { await r.moveTo(await r.at('#tabs button', 'Pattern Studio'), 1.0); await r.idle(0.8); await r.moveTo(await W2S(0, 0), 1.0); });
  await r.segment('rect', async () => {
    await r.clickEl('#toolRect'); await r.idle(0.4);
    await drag([-11230, 5370], [-4410, -1580]);
  });
  await r.segment('snap', async () => {
    await r.clickEl('#snapEnable'); r.badge('G', 1.0); await r.idle(0.5);
    r.highlight('#gridUm', 2.4); await r.idle(1.4);
    await r.clickEl('#toolRect', null, 0.4);
    await drag([-6200, 1150], [-830, -4300]);
  });
  await r.segment('circle', async () => {
    await r.clickEl('#toolCircle'); await r.idle(0.3);
    await drag([5000, 3000], [7600, 3000], 0.9);
  });
  await r.segment('poly', async () => {
    await r.clickEl('#toolPoly'); await r.idle(0.3);
    const tri = [[3000, -2000], [10000, -2000], [6000, -6500]];
    for (const p of tri) { await r.moveTo(await W2S(...p), 0.55); await r.click(); await r.idle(0.15); }
    await r.moveTo(await W2S(...tri[0]), 0.55); await r.click(); await r.idle(0.3);
  });
  await r.segment('dose', async () => {
    await r.clickEl('#toolSelect', null, 0.4);
    await r.moveTo(await W2S(5000, 3000), 0.7); await r.click(); await r.idle(0.4);
    r.highlight('#selDose', 2.2);
    await r.type('#selDose', '250');
  });
  await r.segment('fuse', async () => {
    await r.moveTo(await W2S(-9500, 3500), 0.7); await r.click(); await r.idle(0.3);
    r.setMods(8); r.badge('Shift + click', 1.4); await r.moveTo(await W2S(-2000, -3000), 0.7); await r.click(); r.setMods(0); await r.idle(0.3);
    await r.clickEl('#btnFuse'); r.badge('Fuse → OK', 1.4); await r.idle(0.6);
  });
  await r.segment('outro', async () => { await r.moveTo(await r.at('#tabs button', 'Exposure'), 1.2); await r.idle(0.6); });
}
