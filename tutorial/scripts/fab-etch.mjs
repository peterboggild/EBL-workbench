// Fab Studio — etching: an oxide hard mask opened with an isotropic wet etch (BHF on SiO₂, the
// undercut equals the depth), then KOH on (100) silicon: a 54.7° V-groove that stops on {111},
// and the same opening turned 45° on the wafer, which etches straight down and undercuts instead.
// Written 2026-10-06 (realistic etching, DESIGN.md §5.10).
export const segments = [
  { id: 'intro', text: 'Fab Studio etches the way real etchants do. A wet etch is isotropic, and K O H follows the silicon crystal. Start with a free sample: six hundred nanometres of silicon under forty of oxide.' },
  { id: 'resist', text: 'Spin a hundred and twenty nanometres of P M M A, and expose one line, four hundred nanometres wide, well above the clearing dose. Develop.' },
  { id: 'descum', text: 'P M M A leaves a few nanometres of scum in the opening, and the panel says so. That scum would protect the oxide from the etch, so clean the opening with a short oxygen plasma first.' },
  { id: 'wet', text: 'Now open the oxide with a wet etch, as buffered H F would. Every exposed face recedes by the same depth, so the oxide is undercut under the resist edge by as much as it is etched down.' },
  { id: 'strip', text: 'Strip the resist. The oxide is now the mask for the silicon.' },
  { id: 'koh', text: 'Add a K O H step. Concentration, temperature and time set the rates, and the hint below gives them for each crystal plane: the one one one planes are around a hundred times slower than the one zero zero.' },
  { id: 'groove', text: 'Run it. The opening becomes a V groove. Its walls are one one one planes, at fifty four point seven degrees, and once they meet, the etch practically stops, however long it runs.' },
  { id: 'wafer', text: 'The wafer orientation belongs to the whole project. Here the line runs along the primary flat, a one one zero direction. Turn the layout forty-five degrees against the flat.' },
  { id: 'turned', text: 'The flow is replayed on the turned wafer. Now the mask edges lie along one zero zero directions: the walls come out vertical, and the etch undercuts the mask instead of stopping.' },
  { id: 'outro', text: 'The same rules hold in 3D: a square opening becomes a pyramid pit, and convex corners are undercut.' },
];

export async function run(r) {
  const F = '__workbench.fabTab';
  const nm = async (x, y) => r.ev(`(() => { const s = ${F}.engine.state, b = document.querySelector('#fpMaskHost .me-canvas').getBoundingClientRect(); return { x: b.left + (${x} / s.wfW) * b.width, y: b.top + (${y} / s.wfD) * b.height }; })()`);
  const steps = (n, sec = 60) => r.waitFor(`${F}.state.flow.length === ${n}`, sec);
  const view = (fx, fy) => r.ev(`(() => { const b = document.getElementById('fabCanvas2d').getBoundingClientRect(); return { x: b.left + b.width * ${fx}, y: b.top + b.height * ${fy} }; })()`);
  r.titleCard('Etching: wet and KOH<small>Fab Studio · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => {
    await r.clickEl('#tabs button[data-tab="fab"]', null, 1.0);
    await r.choose('#fabSource', 'free', 'Free sample'); await r.choose('#fabMode', '2d', '2D cut');
    await r.type('#fabFreeW', '2000', 0.4); await r.type('#fabSi', '600', 0.4); await r.type('#fabOx', '40', 0.4);
    await r.clickEl('#fabBuild'); await r.waitFor(`${F}.engine.state.W > 0`, 20); await r.idle(0.3);
  });
  await r.segment('resist', async () => {
    await r.choose('#fabStep', 'spinresist', 'Spin resist'); await r.choose('#fpPreset', 'PMMA'); await r.type('#fpRThick', '120', 0.4);
    await r.clickEl('#fabRun'); await steps(1, 20);
    await r.choose('#fabStep', 'expose', 'Expose (EBL)'); await r.choose('#fpSource', 'custom', 'Shapes drawn here'); await r.idle(0.3);
    await r.ensureVisible('#fpMaskHost .me-canvas');
    await r.type('#fpMaskHost .me-dose', '550', 0.4); await r.moveTo(await nm(800, 300), 0.8); await r.dragTo(await nm(1200, 700), 1.0);
    await r.clickEl('#fabRun'); await steps(2, 30);
    await r.choose('#fabStep', 'develop', 'Develop'); await r.clickEl('#fabRun'); await steps(3, 30);
  });
  await r.segment('descum', async () => {
    await r.ensureVisible('#fabStatus'); r.highlight('#fabStatus', 3); await r.moveTo(await r.at('#fabStatus'), 0.8); await r.idle(0.8);
    await r.choose('#fabStep', 'descum', 'O₂ plasma (descum)'); await r.clickEl('#fabRun'); await steps(4, 30);
    await r.scrollTop(0.5);
  });
  await r.segment('wet', async () => {
    await r.choose('#fabStep', 'etch_wet', 'Etch — wet / isotropic'); await r.choose('#fpWTarget', 'SIO2', 'SiO₂'); await r.type('#fpWDepth', '50', 0.4);
    await r.clickEl('#fabRun'); await steps(5, 30); await r.scrollTop(0.5); await r.moveTo(await view(0.5, 0.45), 1.0);
  });
  await r.segment('strip', async () => { await r.choose('#fabStep', 'strip', 'Strip resist'); await r.clickEl('#fabRun'); await steps(6, 30); await r.scrollTop(0.5); await r.moveTo(await view(0.5, 0.45), 0.8); });
  await r.segment('koh', async () => {
    await r.choose('#fabStep', 'etch_koh', 'Etch — KOH (anisotropic Si)');
    await r.choose('#fpKConc', '30', '30 %'); await r.type('#fpKTemp', '80', 0.4); await r.type('#fpKTime', '25', 0.4);
    await r.ensureVisible('#fpKHint'); r.highlight('#fpKHint', 4); await r.moveTo(await r.at('#fpKHint'), 0.9);
  });
  await r.segment('groove', async () => {
    await r.clickEl('#fabRun'); await steps(7, 90); await r.idle(0.3);
    await r.scrollTop(0.5); await r.moveTo(await view(0.45, 0.6), 1.0); await r.idle(0.6); await r.moveTo(await view(0.55, 0.6), 1.0);
  });
  await r.segment('wafer', async () => {
    await r.ensureVisible('#fabWSurf'); r.highlight('#fabWSurf', 1.8); await r.moveTo(await r.at('#fabWSurf'), 0.7); await r.idle(0.4);
    r.highlight('#fabWFlat', 1.8); await r.moveTo(await r.at('#fabWFlat'), 0.6); await r.idle(0.4);
    await r.type('#fabWRot', '45', 0.6);
  });
  await r.segment('turned', async () => {
    await r.idle(0.5); await r.waitFor(`!/Replaying/.test(document.getElementById('fabStatus').textContent)`, 90); await r.idle(0.4);
    await r.scrollTop(0.5); await r.moveTo(await view(0.45, 0.6), 1.0); await r.idle(0.6); await r.moveTo(await view(0.6, 0.55), 1.0);
  });
  await r.segment('outro', async () => { await r.idle(1.0); });
}
