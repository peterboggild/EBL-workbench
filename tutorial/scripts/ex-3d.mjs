// Exposure — read the 3D view: update on demand, rotate, clearing level, ceiling + red lamp, what it
// shows, the developed view.
export const segments = [
  { id: 'intro', text: 'Below the map, the 3D view draws the dose over the map\'s view as a surface. It only computes when you ask: press Update now.' },
  { id: 'rotate', text: 'Drag to turn it, and scroll to zoom. Height is dose, and the contour lines mark equal steps of dose.' },
  { id: 'clear', text: 'The red plane is the clearing level, in percent of the nominal dose. Where the surface rises through it, the resist clears, and the red line is the developed outline.' },
  { id: 'ceiling', text: 'The ceiling cuts the surface flat. With auto off, a red lamp shows how much is cut. Click it, and auto is back on.' },
  { id: 'shows', text: 'Shows picks what is drawn: the design, the delivered dose, or, after a correction, the corrected dose and the correction itself.' },
  { id: 'developed', text: 'Developed goes one step further. It applies a resist\'s contrast curve, point by point, and the height becomes the resist that is left.' },
  { id: 'outro', text: 'When the inputs change, the old surface is greyed out with a refresh button. It never recomputes behind your back.' },
];

export async function run(r) {
  const cv = (fx, fy) => r.ev(`(() => { const b = document.getElementById('ex3Canvas').getBoundingClientRect(); return { x: b.left + b.width * ${fx}, y: b.top + b.height * ${fy} }; })()`);
  const computed = `/points/.test(document.getElementById('ex3Status').textContent)`;
  r.titleCard('Read the 3D view<small>Exposure · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => {
    await r.clickEl('#tabs button[data-tab="exposure"]', null, 1.0);
    await r.waitFor(`/cells of/.test(document.getElementById('exStatus').textContent)`, 20);
    await r.scrollTo('#ex3Update', 1.0, 0.18);
    await r.clickEl('#ex3Update'); await r.waitFor(computed, 40); await r.idle(0.4);
  });
  await r.segment('rotate', async () => {
    const c = await cv(0.5, 0.55); await r.moveTo(c, 0.8); await r.press(); await r.moveTo({ x: c.x + 180, y: c.y - 30 }, 1.4); await r.release(); await r.idle(0.3);
  });
  await r.segment('clear', async () => { r.highlight('#ex3Clear', 2.4); await r.moveTo(await r.at('#ex3Clear'), 0.8); await r.idle(1.0); await r.moveTo(await cv(0.45, 0.5), 1.0); });
  await r.segment('ceiling', async () => {
    await r.clickEl('#ex3Auto', null, 0.7); await r.type('#ex3Max', '60');
    await r.waitFor(`document.getElementById('ex3CutLamp').style.display !== 'none'`, 6);
    r.highlight('#ex3CutLamp', 2.4); await r.moveTo(await r.at('#ex3CutLamp'), 0.8); await r.idle(1.0); await r.click(); await r.idle(0.6);
  });
  await r.segment('shows', async () => { r.highlight('#ex3Field', 2.4); await r.moveTo(await r.at('#ex3Field'), 0.8); await r.idle(0.8); r.highlight('#ex3Src', 1.4); });
  await r.segment('developed', async () => {
    await r.choose('#ex3Field', 'developed', 'Developed'); await r.idle(0.3);
    await r.clickEl('#ex3Update'); await r.waitFor(computed, 40); await r.idle(0.3);
    const c = await cv(0.5, 0.55); await r.moveTo(c, 0.8);
  });
  await r.segment('outro', async () => { await r.choose('#ex3Res', '1024'); await r.idle(0.4); await r.moveTo(await cv(0.5, 0.5), 0.8); await r.idle(0.6); });
}
