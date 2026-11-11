// Resists — use a library resist in the Analysis tab and in a Fab Studio process flow.
export const segments = [
  { id: 'intro', text: "A resist from the library can be used directly in the Analysis tab and in Fab Studio, with the regime following it there." },
  { id: 'pick', text: "Choose C SAR, a hundred and eighty eight nanometres, sixty seconds in A R six hundred five forty six at room temperature: D T U's own measured conditions. Use in Analysis.",
    sub: "Choose CSAR, 188 nm, 60 s in AR 600-546 at room temperature — DTU's measured conditions — and 'Use in Analysis'." },
  { id: 'an', text: "In the Analysis tab, the resist is now the library's C SAR. The banner says where its curve comes from and its regime: calibrated. The contrast curve is the library's, at the voltage of the P S F.",
    sub: "In Analysis, the resist is now the library's CSAR. The banner says where its curve comes from, and its regime: calibrated. The curve is the library's, at the PSF's voltage." },
  { id: 'dev', text: "Plan a longer development, ninety seconds. The model moves the curve: less dose, and the regime is now inside the process window, with its uncertainty.",
    sub: "Plan a longer development, 90 s: the model moves the curve — less dose — and the regime becomes 'inside the process window', with its uncertainty." },
  { id: 'cold', text: "Develop at five degrees, and the Analysis warns: extrapolated. Every width and every dose on this page now rests on an extrapolation.",
    sub: "Develop at 5 °C and Analysis warns: EXTRAPOLATED. Every width and dose on this page now rests on an extrapolation." },
  { id: 'back', text: "Open in Resists goes back to the library at these very conditions, where the calculation can be inspected step by step.",
    sub: "'Open in Resists' goes back to the library at these conditions, where the calculation can be inspected step by step." },
  { id: 'fab', text: "Now Fab Studio. Choose Z E P, with two minutes of development, and Use in Fab Studio.",
    sub: "Now Fab Studio: choose ZEP, with 2 minutes of development, and 'Use in Fab Studio'." },
  { id: 'spin', text: "Build a sample, and add a spin step: it opens with Z E P, its thickness, the library's curve for those conditions, and the development the curve belongs to. The line below gives the regime.",
    sub: "Build a sample and add a spin step: it opens with ZEP, its thickness, the library's curve, and the development the curve belongs to. The line below gives the regime." },
  { id: 'expose', text: "Spin, and expose a grating." },
  { id: 'develop', text: "Develop for four minutes instead of two. Because Z E P is a library resist, the model moves the curve to the longer development, and says so: inside the process window, with its uncertainty.",
    sub: "Develop for 4 minutes instead of 2. ZEP is a library resist, so the model moves the curve to the longer development and says so: inside the process window, with its uncertainty." },
  { id: 'flow', text: "The step in the process flow carries the note too. Had the development left the window, it would carry a warning: extrapolated." },
  { id: 'outro', text: "The same resist, the same conditions, the same honesty about them, in every tab." },
];

const item = (name) => `[...document.querySelectorAll('#rsList .rs-item')].find((x) => x.innerText.startsWith(${JSON.stringify(name)}))`;

export async function run(r) {
  const F = '__workbench.fabTab';
  const pick = async (name) => { await r.scrollTop(0.4); await r.ev(`${item(name)}.scrollIntoView({ block: 'center' })`); await r.idle(0.2); const p = await r.ev(`(() => { const e = ${item(name)}; const b = e.getBoundingClientRect(); return { x: b.left + 60, y: b.top + b.height / 2 }; })()`); await r.moveTo(p, 0.7); await r.click(); await r.idle(0.3); };
  r.titleCard('From the library to Analysis and Fab Studio<small>Resists · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="resists"]', null, 1.0); await r.idle(0.5); });
  await r.segment('pick', async () => { await pick('AR-P 6200'); await r.clickEl('#rsReset'); r.highlight('#rsPred .rs-badge', 2); await r.idle(0.6); await r.clickEl('#rsToAnalysis', null, 0.8); await r.idle(0.8); });
  await r.segment('an', async () => { await r.clickEl('#tabs button[data-tab="analysis"]', null, 0.9); await r.idle(0.6); r.highlight('#anInputs', 5); await r.moveTo(await r.at('#anInputs .an-reg'), 1.0); await r.idle(1.0); r.highlight('#anD100', 2); await r.moveTo(await r.at('#anD100'), 0.8); });
  await r.segment('dev', async () => { await r.type('#anDevT', '90', 0.7); await r.idle(0.4); r.highlight('#anDevNote', 3); await r.moveTo(await r.at('#anDevNote'), 0.7); await r.idle(0.8); r.highlight('#anD100', 1.8); await r.moveTo(await r.at('#anD100'), 0.6); });
  await r.segment('cold', async () => { await r.type('#anDevC', '5', 0.6); await r.idle(0.4); r.highlight('#anInputs', 3.5); await r.moveTo(await r.at('#anInputs .an-reg'), 0.9); await r.idle(0.8); r.highlight('#anDevNote', 2); });
  await r.segment('back', async () => { await r.clickEl('#anToLib', null, 0.8); await r.idle(0.8); r.highlight('#rsPred', 3); await r.moveTo(await r.at('#rsPred .rs-badge'), 0.8); });
  await r.segment('fab', async () => { await pick('ZEP'); await r.clickEl('#rsReset'); r.highlight('#rsPred', 2); await r.idle(0.5); await r.clickEl('#rsToFab', null, 0.8); await r.idle(0.6); });
  await r.segment('spin', async () => {
    await r.clickEl('#tabs button[data-tab="fab"]', null, 0.9);
    const v = await r.ev(`[...document.getElementById('fabSource').options].find((o) => /Grating cut/.test(o.textContent)).value`);
    await r.choose('#fabSource', v, 'Grating cut (2D)'); await r.choose('#fabMode', '2d');
    await r.clickEl('#fabBuild'); await r.waitFor(`${F}.engine.state.W > 0`, 20); await r.idle(0.3);
    await r.choose('#fabStep', 'spinresist', 'Spin resist'); await r.idle(0.4);
    r.highlight('#fpPreset', 1.5); await r.moveTo(await r.at('#fpPreset'), 0.6); await r.idle(0.3);
    await r.ensureVisible('#fpFromLib'); r.highlight('#fpFromLib', 3.5); await r.moveTo(await r.at('#fpFromLib'), 0.8); await r.idle(0.8);
  });
  await r.segment('expose', async () => {
    await r.clickEl('#fabRun'); await r.waitFor(`${F}.state.flow.length === 1`, 20); await r.idle(0.3);
    await r.choose('#fabStep', 'expose', 'Expose'); await r.choose('#fpSource', 'pattern', 'Built-in pattern'); await r.type('#fpDose', '400', 0.4);
    await r.clickEl('#fabRun'); await r.waitFor(`${F}.state.flow.length === 2`, 30); await r.idle(0.3);
  });
  await r.segment('develop', async () => {
    await r.choose('#fabStep', 'develop', 'Develop'); await r.choose('#fpTarget', 'ZEP'); await r.choose('#fpChem', 'ZEDN50', 'ZED-N50');
    await r.type('#fpTime', '240', 0.5); await r.idle(0.3);
    await r.ensureVisible('#fpDevHint'); r.highlight('#fpDevHint', 4.5); await r.moveTo(await r.at('#fpDevHint'), 0.8); await r.idle(1.2);
  });
  await r.segment('flow', async () => {
    await r.clickEl('#fabRun'); await r.waitFor(`${F}.state.flow.length === 3`, 40); await r.idle(0.5);
    await r.ev(`(() => { const e = document.querySelector('.flow .finfo'); if (e) e.id = 'tutInfo'; })()`);
    await r.ensureVisible('#tutInfo'); r.highlight('#tutInfo', 3.5); await r.moveTo(await r.at('#tutInfo'), 0.9); await r.idle(1.0);
  });
  await r.segment('outro', async () => { await r.scrollTop(0.6); });
}
