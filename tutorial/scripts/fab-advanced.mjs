// Fab Studio — Advanced: the resist library's resists and their curves; the curve's conditions; the model
// moving the curve when the film, the voltage or the development differ.
export const segments = [
  { id: 'intro', text: "Fab Studio has two levels. Learning, the default, uses generic teaching resists. Advanced uses the real resists of the D T U Nanolab cleanroom, from the resist library, with the contrast curves measured for them.",
    sub: "Fab Studio has two levels: Learning (default) — generic teaching resists; Advanced — the real resists of the DTU Nanolab cleanroom, from the resist library, with their measured curves." },
  { id: 'switch', text: "Switch to Advanced, and add a spin step." },
  { id: 'resist', text: "The resist list is now the library's: positive and negative resists. Choose C SAR.", sub: "The resist list is now the library's — positive and negative. Choose CSAR." },
  { id: 'curves', text: "Each resist has its own curves: the library's reference, curves measured at D T U, from datasheets and from the literature, best guesses, and your own. Each is listed with the conditions it was measured at.",
    sub: "Each resist has its own curves — the library reference, DTU measurements, datasheets, literature, best guesses, and your own — each with the conditions it was measured at." },
  { id: 'filled', text: "Choosing a curve fills in its film thickness, and the development and voltage it was measured with. The line below confirms it: this film and the P S F's voltage match the curve.",
    sub: "Choosing a curve fills in its film thickness, development and voltage. The line below confirms: this film and the PSF's voltage match the curve." },
  { id: 'thick', text: "A contrast curve strictly holds for one film thickness. Spin four hundred nanometres instead, and the step warns you, and shows what the develop step will do: move the curve with the library's model, with its uncertainty, and say whether that is inside the process window.",
    sub: "A curve strictly holds for one film thickness. Spin 400 nm instead and the step warns, and shows what develop will do: move the curve with the library's model, with its uncertainty and regime." },
  { id: 'run', text: "Back to the curve's thickness. Spin, and expose a grating." },
  { id: 'dev', text: "The develop step lists the developers this resist is known for, and starts at the curve's own development. Develop ninety seconds instead of sixty: the model moves the curve to less dose, inside the process window, and says so.",
    sub: "Develop lists this resist's known developers and starts at the curve's own development. 90 s instead of 60 s: the model moves the curve to less dose — inside the process window — and says so." },
  { id: 'cold', text: "At five degrees, it would be extrapolated: outside the conditions this resist is normally used at. The hint says so before you run the step.",
    sub: "At 5 °C it would be EXTRAPOLATED — outside the conditions this resist is normally used at. The hint says so before you run." },
  { id: 'flow', text: "Run it at ninety seconds. The step in the flow carries the note: the curve moved by the resist library, inside the process window." },
  { id: 'outro', text: "Advanced keeps the physics honest: every curve with its conditions, and every step away from them named." },
];

export async function run(r) {
  const F = '__workbench.fabTab';
  r.titleCard('Advanced: real resists and their curves<small>Fab Studio · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => {
    await r.clickEl('#tabs button[data-tab="fab"]', null, 1.0);
    const v = await r.ev(`[...document.getElementById('fabSource').options].find((o) => /Grating cut/.test(o.textContent)).value`);
    await r.choose('#fabSource', v, 'Grating cut (2D)'); await r.choose('#fabMode', '2d');
    await r.clickEl('#fabBuild'); await r.waitFor(`${F}.engine.state.W > 0`, 20); await r.idle(0.3);
    r.highlight('#fabLevel', 3); await r.moveTo(await r.at('#fabLevel button[data-level="learning"]'), 0.8);
  });
  await r.segment('switch', async () => { await r.clickEl('#fabLevel button[data-level="advanced"]', null, 0.7); await r.idle(0.4); await r.choose('#fabStep', 'spinresist', 'Spin resist'); });
  await r.segment('resist', async () => { await r.choose('#fpPreset', 'CSAR', 'AR-P 6200 (CSAR 62)'); r.highlight('#fpPreset', 2); });
  await r.segment('curves', async () => { await r.ensureVisible('#fpCurveSel'); r.highlight('#fpCurveSel', 6); await r.moveTo(await r.at('#fpCurveSel'), 0.9); await r.idle(2.0); });
  await r.segment('filled', async () => {
    for (const id of ['#fpRThick', '#fpCalDev', '#fpDevT', '#fpCalT', '#fpCalTh', '#fpCalKV']) { await r.ensureVisible(id); r.highlight(id, 1.0); await r.moveTo(await r.at(id), 0.45); await r.idle(0.2); }
    await r.ensureVisible('#fpCurveNote'); r.highlight('#fpCurveNote', 3); await r.moveTo(await r.at('#fpCurveNote'), 0.7);
  });
  await r.segment('thick', async () => { await r.type('#fpRThick', '400', 0.6); await r.idle(0.3); await r.ensureVisible('#fpCurveNote'); r.highlight('#fpCurveNote', 6); await r.moveTo(await r.at('#fpCurveNote', null, 60, 0), 0.8); await r.moveTo(await r.at('#fpCurveNote', null, 200, 10), 2.0); });
  await r.segment('run', async () => {
    await r.type('#fpRThick', '188', 0.5); await r.clickEl('#fabRun'); await r.waitFor(`${F}.state.flow.length === 1`, 20); await r.idle(0.3);
    await r.choose('#fabStep', 'expose', 'Expose'); await r.choose('#fpSource', 'pattern', 'Built-in pattern'); await r.type('#fpDose', '500', 0.4);
    await r.clickEl('#fabRun'); await r.waitFor(`${F}.state.flow.length === 2`, 30); await r.idle(0.3);
  });
  await r.segment('dev', async () => {
    await r.choose('#fabStep', 'develop', 'Develop'); await r.ensureVisible('#fpChem'); r.highlight('#fpChem', 2); await r.moveTo(await r.at('#fpChem'), 0.7); await r.idle(0.4);
    await r.type('#fpTime', '90', 0.6); await r.idle(0.3); await r.ensureVisible('#fpDevHint'); r.highlight('#fpDevHint', 4.5); await r.moveTo(await r.at('#fpDevHint'), 0.8); await r.idle(1.2);
  });
  await r.segment('cold', async () => { await r.type('#fpTemp', '5', 0.6); await r.idle(0.3); await r.ensureVisible('#fpDevHint'); r.highlight('#fpDevHint', 3.5); await r.moveTo(await r.at('#fpDevHint'), 0.7); await r.idle(1.0); await r.type('#fpTemp', '21', 0.5); });
  await r.segment('flow', async () => {
    await r.clickEl('#fabRun'); await r.waitFor(`${F}.state.flow.length === 3`, 40); await r.idle(0.5);
    await r.ev(`(() => { const e = document.querySelector('.flow .finfo'); if (e) e.id = 'tutInfo'; })()`); await r.ensureVisible('#tutInfo'); r.highlight('#tutInfo', 3.5); await r.moveTo(await r.at('#tutInfo'), 0.9); await r.idle(1.0);
  });
  await r.segment('outro', async () => { await r.scrollTop(0.6); await r.moveTo(await r.at('#fabWrap'), 0.9); await r.clickEl('#fabLevel button[data-level="learning"]', null, 0.6); });
}
