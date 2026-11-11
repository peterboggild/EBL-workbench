// Fab Studio — warnings, common mistakes and pitfalls (verified against the code 2026-10-07).
export const segments = [
  { id: 'intro', text: "Fab Studio turns a dose into a resist profile and a process into a device. It is a model, and it is easy to trust it further than it goes. Here is what to keep in mind." },
  { id: 'levels', text: "First: the two levels. Learning, the default, uses the studio's generic teaching resists: illustrative numbers, not any lab's calibration. Advanced uses the resists of the resist library, with their measured curves and the conditions they belong to. Quote numbers from Advanced, not from Learning.",
    sub: "First: the two levels. Learning (default): generic teaching resists — illustrative numbers. Advanced: the resist library's resists with measured curves and their conditions. Quote numbers from Advanced, not Learning." },
  { id: 'round', text: "Second: with the default rounding of the curve's corners, D one hundred is not yet full clearing. About a tenth of the film is left there; it clears fully about a quarter higher. Set the rounding to zero, and the curve meets zero exactly at D one hundred.",
    sub: "Second: with the curve's rounding, D₁₀₀ is not full clearing — about a tenth of the film is left there; full clearing is ~¼ higher. Rounding 0: the curve meets zero exactly at D₁₀₀." },
  { id: 'scale', text: "Third: the layout's doses are relative, the resist's are absolute. At a scale of one, nothing clears. A new exposure step starts at the suggested scale, which puts the pattern edges at D one hundred. Change the resist later, and the existing exposure step keeps its old scale: check it.",
    sub: "Third: layout doses are relative, the resist's absolute — at ×1 nothing clears. A new exposure starts at the suggested scale (edges at D₁₀₀). Change the resist later and the old exposure keeps its scale: check it." },
  { id: 'layout', text: "Fourth: exposing from the layout uses the Exposure tab's delivered dose, with only the corrections in use. After a change to the layout or the P S F, the view greys out: press the circle arrow to replay with the new dose.",
    sub: "Fourth: exposing from the layout uses the Exposure tab's delivered dose, with only the corrections in use. After a layout or PSF change the view greys out: ↻ replays with the new dose." },
  { id: 'dev', text: "Fifth: a contrast curve belongs to one development. Develop longer or warmer, and in Learning you get a warning, but the curve is not moved: developing longer here barely changes the result, unlike in the lab. In Advanced, the library's model moves the curve, and says whether that is inside the process window or extrapolated.",
    sub: "Fifth: a curve belongs to one development. In Learning, developing longer or warmer gives a warning but the curve is not moved — unlike in the lab. In Advanced, the library's model moves it and says: inside the window, or EXTRAPOLATED." },
  { id: 'adv', text: "Sixth, in Advanced: a curve holds for one film thickness and one voltage too. Spin another thickness than the curve's, and the spin step warns you and shows how the develop step will move the curve. Check in the Resists tab what the curve was measured on: a curve from lines or small pads overstates the clearing dose.",
    sub: "Sixth (Advanced): a curve holds for one film thickness and voltage too. Spin another thickness and the spin step warns, and shows how the curve will be moved. Check in Resists what the curve was measured on — lines or small pads overstate the clearing dose." },
  { id: 'voxel', text: "Seventh: the voxel size limits what the sample can show. Features narrower than about three voxels are not resolved. A two-dimensional cut runs along the device area's long side, through its centre, and a three-dimensional block is capped at a hundred and fifty slices.",
    sub: "Seventh: the voxel size limits what you see — features under ~3 voxels are not resolved. A 2D cut runs along the area's long side through its centre; a 3D block is capped at 150 slices." },
  { id: 'scum', text: "Eighth: P M M A leaves a little scum in the openings. Deposit metal on it, and lift-off takes the metal away too. Add a short oxygen plasma, a descum, first.",
    sub: "Eighth: PMMA leaves scum in the openings — deposit metal on it and lift-off removes the metal too. Add a short O₂ plasma (descum) first." },
  { id: 'dark', text: "Ninth, a quirk kept from the original studio: a dark erosion of zero is read as two nanometres per minute. To switch it off, type a tiny value instead, such as point zero one.",
    sub: "Ninth, a quirk kept from the original studio: a dark erosion of 0 is read as 2 nm/min. Type 0.01 to switch it off." },
  { id: 'onedim', text: "Tenth: development is computed column by column, so it never makes an undercut by itself. The wall angle is the sidewall value you type, and lift-off of sloped walls is not predicted.",
    sub: "Tenth: development is computed column by column — no undercut by itself. The wall angle is the Sidewall you type; lift-off of sloped walls is not predicted." },
  { id: 'undo', text: "Last: Build sample clears the process flow, after asking. Undo remembers thirty steps of the flow you are in, and the recipe is saved with the project file." },
  { id: 'outro', text: "Used with these limits in mind, Fab Studio shows you what a process does, before the cleanroom does." },
];

export async function run(r) {
  const F = '__workbench.fabTab';
  r.titleCard('⚠ Warnings, common mistakes and pitfalls<small>Fab Studio · EBL Workbench tutorial</small>', 2.6);
  await r.idle(2.6);
  await r.segment('intro', async () => {
    await r.clickEl('#tabs button[data-tab="fab"]', null, 1.0);
    const v = await r.ev(`[...document.getElementById('fabSource').options].find((o) => /Grating cut/.test(o.textContent)).value`);
    await r.choose('#fabSource', v, 'Grating cut (2D)'); await r.choose('#fabMode', '2d');
    await r.clickEl('#fabBuild'); await r.waitFor(`${F}.engine.state.W > 0`, 20); await r.idle(0.3);
  });
  await r.segment('levels', async () => {
    r.highlight('#fabLevel', 6); await r.moveTo(await r.at('#fabLevel button[data-level="learning"]'), 0.9); await r.idle(1.2); await r.moveTo(await r.at('#fabLevel button[data-level="advanced"]'), 0.8); await r.idle(1.0);
    await r.choose('#fabStep', 'spinresist', 'Spin resist'); await r.choose('#fpPreset', 'PMMA', 'PMMA (Learning)');
  });
  await r.segment('round', async () => {
    await r.ensureVisible('#fpCurve'); r.highlight('#fpCurve', 3); await r.moveTo(await r.at('#fpCurve', null, 60, 0), 0.9); await r.idle(0.8);
    await r.type('#fpSoft', '0', 0.6); r.highlight('#fpCurve', 2.5); await r.moveTo(await r.at('#fpCurve', null, 60, 0), 0.6); await r.idle(1.0); await r.type('#fpSoft', '100', 0.5);
  });
  await r.segment('scale', async () => {
    await r.clickEl('#fabRun'); await r.waitFor(`${F}.state.flow.length === 1`, 20); await r.idle(0.3);
    await r.choose('#fpSource', 'layout', 'Dose from the layout'); await r.waitFor(`${F}.state.pendingMaps`, 40); await r.idle(0.4);
    await r.ensureVisible('#fpScaleHint'); r.highlight('#fpScaleHint', 3); await r.moveTo(await r.at('#fpScaleHint'), 0.8); await r.idle(0.8);
    const s = await r.ev(`document.getElementById('fpScale').value`); r.state = s;
    await r.type('#fpScale', '1', 0.5); r.highlight('#fpScaleHint', 2.5); await r.moveTo(await r.at('#fpScaleHint'), 0.5); await r.idle(1.0); await r.type('#fpScale', String(s), 0.5);
  });
  await r.segment('layout', async () => {
    await r.clickEl('#fabRun'); await r.waitFor(`${F}.state.flow.length === 2`, 40); await r.idle(0.3);
    await r.scrollTop(0.5); r.highlight('#fabWrap', 3); await r.moveTo(await r.at('#fabWrap'), 0.9); await r.idle(1.0);
  });
  await r.segment('dev', async () => {
    await r.choose('#fabStep', 'develop', 'Develop'); await r.type('#fpTime', '90', 0.6); await r.idle(0.3);
    await r.ensureVisible('#fpDevHint'); r.highlight('#fpDevHint', 4); await r.moveTo(await r.at('#fpDevHint'), 0.8); await r.idle(1.5);
    await r.clickEl('#fabRun'); await r.waitFor(`${F}.state.flow.length === 3`, 40); await r.idle(0.5);
    await r.ev(`(() => { const e = document.querySelector('.flow .fwarn'); if (e) e.id = 'tutWarn'; })()`); await r.ensureVisible('#tutWarn'); r.highlight('#tutWarn', 2.5); await r.moveTo(await r.at('#tutWarn'), 0.7);
  });
  await r.segment('adv', async () => {
    await r.scrollTop(0.5); await r.clickEl('#fabLevel button[data-level="advanced"]', null, 0.8); await r.idle(0.4);
    await r.choose('#fabStep', 'spinresist', 'Spin resist (Advanced)'); await r.choose('#fpPreset', 'CSAR', 'AR-P 6200 (CSAR)');
    await r.ensureVisible('#fpCurveSel'); r.highlight('#fpCurveSel', 2.5); await r.moveTo(await r.at('#fpCurveSel'), 0.7); await r.idle(0.6);
    await r.type('#fpRThick', '400', 0.6); await r.ensureVisible('#fpCurveNote'); r.highlight('#fpCurveNote', 4); await r.moveTo(await r.at('#fpCurveNote'), 0.8); await r.idle(1.5);
  });
  await r.segment('voxel', async () => { await r.scrollTop(0.5); await r.ensureVisible('#fabSampleInfo'); r.highlight('#fabSampleInfo', 4); await r.moveTo(await r.at('#fabSampleInfo'), 0.9); await r.idle(1.5); });
  await r.segment('scum', async () => { await r.ensureVisible('#fabStatus'); r.highlight('#fabStatus', 4); await r.moveTo(await r.at('#fabStatus'), 0.9); await r.idle(1.2); });
  await r.segment('dark', async () => { await r.ensureVisible('#fpDark'); r.highlight('#fpDark', 3.5); await r.moveTo(await r.at('#fpDark'), 0.9); await r.idle(1.2); });
  await r.segment('onedim', async () => { await r.ensureVisible('#fpSide'); r.highlight('#fpSide', 2.5); await r.moveTo(await r.at('#fpSide'), 0.8); await r.idle(0.6); await r.scrollTop(0.5); await r.moveTo(await r.at('#fabWrap'), 0.8); });
  await r.segment('undo', async () => { await r.ensureVisible('#fabUndo'); r.highlight('#fabBuild', 2); await r.moveTo(await r.at('#fabBuild'), 0.7); await r.idle(0.4); r.highlight('#fabUndo', 2); await r.moveTo(await r.at('#fabUndo'), 0.7); await r.clickEl('#fabLevel button[data-level="learning"]', null, 0.6); });
  await r.segment('outro', async () => { await r.scrollTop(0.5); await r.moveTo(await r.at('#fabWrap'), 1.0); });
}
