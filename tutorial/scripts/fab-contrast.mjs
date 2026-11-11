// Fab Studio — the resist contrast curve: gamma, D100, kink rounding, and how the layout dose
// sits on the curve (max and half-nominal marks; the suggested scale puts half-nominal at D100).
export const segments = [
  { id: 'intro', text: "Whether a feature clears depends on the resist as much as on the dose. In Fab Studio, the resist is described by its contrast curve." },
  { id: 'curve', text: "Spin P M M A. The curve shows the thickness left after development against the dose, on a log axis: flat at full thickness, then falling to zero at D one hundred." },
  { id: 'd100', text: "D one hundred marks where the curve's steep fall reaches zero. With the corners rounded, as here, the last tenth of the film clears a little above it. Raise D one hundred, and the whole curve moves to the right: the resist needs more dose.", sub: "D₁₀₀ marks where the curve's steep fall reaches zero. With rounded corners, as here, the last tenth of the film clears a little above it. Raise D₁₀₀ and the curve moves right: more dose needed." },
  { id: 'gamma', text: "Gamma is the contrast: the steepness of the fall. A high gamma gives sharp, vertical edges. A low gamma turns small dose differences into partial thickness, and sloping walls." },
  { id: 'soft', text: "Kink rounding softens the two corners of the curve, as real resists do, without changing gamma." },
  { id: 'back', text: "Back to the P M M A preset, and run the spin." },
  { id: 'expose', text: "In the exposure step, the curve marks where the layout dose lands: the maximum, and half the nominal dose, which is the dose at a feature edge." },
  { id: 'scale', text: "The suggested scale puts the half-nominal mark exactly on D one hundred, so the edges clear where the design says. Change the scale, and the marks slide along the curve." },
  { id: 'outro', text: "Develop, and the profile follows from the curve: every point gets the thickness the curve gives for its dose." },
];

export async function run(r) {
  const F = '__workbench.fabTab';
  const cs = (fx, fy) => r.ev(`(() => { const b = document.getElementById('fabCanvas2d').getBoundingClientRect(); return { x: b.left + b.width * ${fx}, y: b.top + b.height * ${fy} }; })()`);
  r.titleCard('The resist contrast curve<small>Fab Studio · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => {
    await r.clickEl('#tabs button[data-tab="fab"]', null, 1.0);
    const v = await r.ev(`[...document.getElementById('fabSource').options].find((o) => /Grating cut/.test(o.textContent)).value`);
    await r.choose('#fabSource', v, 'Grating cut (2D)'); await r.choose('#fabMode', '2d');
    await r.clickEl('#fabBuild'); await r.waitFor(`${F}.engine.state.W > 0`, 20); await r.idle(0.3);
  });
  await r.segment('curve', async () => {
    await r.choose('#fabStep', 'spinresist', 'Spin resist'); await r.choose('#fpPreset', 'PMMA', 'PMMA');
    await r.ensureVisible('#fpCurve'); r.highlight('#fpCurve', 3.5); await r.moveTo(await r.at('#fpCurve', null, -60, -10), 1.0); await r.moveTo(await r.at('#fpCurve', null, 60, 10), 1.6);
  });
  await r.segment('d100', async () => { await r.type('#fpD100', '700', 0.5); r.highlight('#fpCurve', 2.4); await r.moveTo(await r.at('#fpCurve'), 0.8); await r.idle(0.6); await r.type('#fpD100', '450', 0.4); });
  await r.segment('gamma', async () => {
    await r.type('#fpGamma', '2', 0.5); r.highlight('#fpCurve', 2.0); await r.moveTo(await r.at('#fpCurve'), 0.7); await r.idle(0.8);
    await r.type('#fpGamma', '15', 0.4); await r.idle(0.8);
  });
  await r.segment('soft', async () => { await r.type('#fpSoft', '60', 0.5); r.highlight('#fpCurve', 2.0); await r.moveTo(await r.at('#fpCurve'), 0.7); await r.idle(0.6); });
  await r.segment('back', async () => {
    await r.choose('#fpPreset', 'CSAR'); await r.choose('#fpPreset', 'PMMA', 'PMMA preset'); await r.type('#fpRThick', '80', 0.4);
    await r.clickEl('#fabRun'); await r.waitFor(`${F}.state.flow.length === 1`, 20); await r.idle(0.3);
  });
  await r.segment('expose', async () => {
    await r.choose('#fpSource', 'layout', 'Dose from the layout');
    await r.waitFor(`${F}.state.pendingMaps`, 30); await r.idle(0.4);
    await r.ensureVisible('#fpCurve'); r.highlight('#fpCurve', 3.2); await r.moveTo(await r.at('#fpCurve'), 1.0);
  });
  await r.segment('scale', async () => {
    r.highlight('#fpScale', 1.6); await r.moveTo(await r.at('#fpScale'), 0.8); await r.idle(0.4);
    const s = await r.ev(`document.getElementById('fpScale').value`);
    await r.type('#fpScale', String(Math.round(+s * 0.6 * 100) / 100), 0.5); await r.moveTo(await r.at('#fpCurve'), 0.8); await r.idle(1.0);
    await r.type('#fpScale', String(s), 0.5); await r.idle(0.6);
  });
  await r.segment('outro', async () => {
    await r.clickEl('#fabRun'); await r.waitFor(`${F}.state.flow.length === 2`, 40); await r.idle(0.3);
    await r.clickEl('#fabRun'); await r.waitFor(`${F}.state.flow.length === 3`, 40); await r.idle(0.3);
    await r.scrollTop(0.5); await r.moveTo(await cs(0.4, 0.45), 1.0);
  });
}
