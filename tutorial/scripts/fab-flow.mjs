// Fab Studio — a whole process flow: spin, expose, develop, descum, deposit Au, lift-off;
// undo/redo; edit an earlier step and replay; export the recipe; several flows in one project.
export const segments = [
  { id: 'intro', text: "Fab Studio is a sequence of process steps. Here is a complete lift-off flow on the grating cut, from resist to metal lines." },
  { id: 'resist', text: "Spin P M M A, expose with the layout dose, and develop. After each step, the next one is chosen for you." },
  { id: 'descum', text: "P M M A leaves a thin scum in the openings. The status line warns about it: a short oxygen plasma takes it away, and thins the resist a little too." },
  { id: 'deposit', text: "Deposit thirty nanometres of gold, by directional evaporation. It lands on the resist and in the openings, but not on the undercut walls." },
  { id: 'liftoff', text: "Lift-off removes the resist, and with it everything that sits on it. The metal lines remain." },
  { id: 'cards', text: "Each step is a card in the process flow, with a thumbnail of the cross-section after it." },
  { id: 'undo', text: "Undo steps back through the flow, and Redo brings the steps back. Control Z and Control Y do the same." },
  { id: 'edit', text: "To change an earlier step, click its card. Here, the gold goes up to fifty nanometres. Apply edit, and every step after it is replayed." },
  { id: 'export', text: "Export recipe saves the flow as a file. Import recipe reads one back as a new flow, here or from the standalone studio." },
  { id: 'flows', text: "A project can keep several flows, for different device areas or as variants of one. Duplicate copies this flow, and the name field renames it. The list switches between them; only the chosen flow is simulated, so switching replays it." },
  { id: 'outro', text: "That is a whole process, from layout to finished metal lines, in a few clicks." },
];

export async function run(r) {
  const F = '__workbench.fabTab';
  const cs = (fx, fy) => r.ev(`(() => { const b = document.getElementById('fabCanvas2d').getBoundingClientRect(); return { x: b.left + b.width * ${fx}, y: b.top + b.height * ${fy} }; })()`);
  const n = (k) => `${F}.state.flow.length === ${k}`;
  r.titleCard('A whole process flow<small>Fab Studio · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => {
    await r.clickEl('#tabs button[data-tab="fab"]', null, 1.0);
    const v = await r.ev(`[...document.getElementById('fabSource').options].find((o) => /Grating cut/.test(o.textContent)).value`);
    await r.choose('#fabSource', v, 'Grating cut (2D)'); await r.choose('#fabMode', '2d');
    await r.clickEl('#fabBuild'); await r.waitFor(`${F}.engine.state.W > 0`, 20); await r.moveTo(await cs(0.5, 0.4), 0.8);
  });
  await r.segment('resist', async () => {
    await r.choose('#fabStep', 'spinresist', 'Spin resist'); await r.choose('#fpPreset', 'PMMA'); await r.type('#fpRThick', '80', 0.3);
    await r.clickEl('#fabRun'); await r.waitFor(n(1), 20);
    await r.choose('#fpSource', 'layout', 'Dose from the layout'); await r.waitFor(`${F}.state.pendingMaps`, 30);
    await r.clickEl('#fabRun'); await r.waitFor(n(2), 40);
    await r.clickEl('#fabRun'); await r.waitFor(n(3), 40); await r.idle(0.3);
  });
  await r.segment('descum', async () => {
    r.highlight('#fabStatus', 2.6); await r.moveTo(await r.at('#fabStatus'), 0.8); await r.idle(0.8);
    await r.choose('#fabStep', 'descum', 'O2 plasma'); await r.type('#fpDTime', '10', 0.4);
    await r.clickEl('#fabRun'); await r.waitFor(n(4), 20); await r.idle(0.3);
  });
  await r.segment('deposit', async () => {
    await r.choose('#fabStep', 'deposit', 'Deposit material'); await r.choose('#fpMat', 'AU', 'Au'); await r.type('#fpThick', '30', 0.3); await r.choose('#fpMethod', 'directional');
    await r.clickEl('#fabRun'); await r.waitFor(n(5), 20); await r.scrollTop(0.5); await r.moveTo(await cs(0.45, 0.45), 1.0);
  });
  await r.segment('liftoff', async () => {
    await r.choose('#fabStep', 'liftoff', 'Lift-off'); await r.clickEl('#fabRun'); await r.waitFor(n(6), 20);
    await r.scrollTop(0.5); await r.moveTo(await cs(0.45, 0.5), 1.0); await r.idle(0.5);
  });
  await r.segment('cards', async () => { await r.ensureVisible('#fabFlow'); r.highlight('#fabFlow', 3); await r.moveTo(await r.at('#fabFlow'), 1.0); });
  await r.segment('undo', async () => {
    await r.clickEl('#fabUndo', null, 0.7); await r.waitFor(n(5), 20); await r.idle(0.3);
    await r.clickEl('#fabUndo', null, 0.4); await r.waitFor(n(4), 20); await r.idle(0.4);
    await r.clickEl('#fabRedo', null, 0.6); await r.waitFor(n(5), 30); await r.clickEl('#fabRedo', null, 0.4); await r.waitFor(n(6), 30); await r.idle(0.3);
  });
  await r.segment('edit', async () => {
    await r.clickEl('#fabFlow .fstep[data-i="4"] .fhead', null, 0.8); await r.waitFor(`document.getElementById('fabApplyEdit').style.display !== 'none'`, 10);
    await r.type('#fpThick', '50', 0.5);
    await r.clickEl('#fabApplyEdit', null, 0.7); await r.waitFor(`document.getElementById('fabApplyEdit').style.display === 'none' && ${F}.state.flow.length === 6`, 60);
    await r.scrollTop(0.5); await r.moveTo(await cs(0.45, 0.5), 0.9);
  });
  await r.segment('export', async () => { await r.ensureVisible('#fabExport'); r.highlight('#fabExport', 1.8); await r.clickEl('#fabExport', null, 0.8); await r.idle(0.6); r.highlight('#fabImport', 1.6); await r.moveTo(await r.at('#fabImport'), 0.6); });
  await r.segment('flows', async () => {
    await r.ensureVisible('#fabFlowSel'); r.highlight('#fabFlowSel', 2.0); await r.moveTo(await r.at('#fabFlowSel'), 0.8);
    const first = await r.ev(`${F}._test.fabStore().flows[0].id`);
    await r.clickEl('#fabFlowDup', null, 0.7); await r.idle(0.4);
    await r.type('#fabFlowName', 'Variant B', 0.5);
    await r.ev(`document.getElementById('fabFlowName').dispatchEvent(new Event('change'))`); await r.idle(0.5);
    await r.choose('#fabFlowSel', first, 'Flow 1'); await r.waitFor(`!document.getElementById('fabFlowSel').disabled && ${F}.state.flow.length === 6`, 60); await r.idle(0.4);
  });
  await r.segment('outro', async () => { await r.scrollTop(0.5); await r.moveTo(await cs(0.5, 0.45), 1.0); await r.idle(0.5); });
}
