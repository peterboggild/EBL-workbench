// Resists — add your own measured contrast curve, and share it.
export const segments = [
  { id: 'intro', text: "The library gets better with every curve measured here. Adding yours takes a minute, and from then on its conditions are calibrated." },
  { id: 'measure', text: "First, the measurement: a dose test on blank pads, developed, and the remaining thickness of each pad measured with a profilometer, ellipsometer or A F M. Note everything: voltage, initial thickness, developer, time, temperature, prebake and substrate.",
    sub: "First, the measurement: a dose test on blank pads, developed; the remaining thickness of each pad (profilometer, ellipsometer, AFM). Note kV, initial thickness, developer, time, temperature, prebake and substrate." },
  { id: 'open', text: "Choose the resist, set the conditions of your measurement here, and press Add a measured curve.",
    sub: "Choose the resist, set the conditions of your measurement, and press 'Add a measured curve…'." },
  { id: 'fields', text: "The conditions are filled in from the panel; check them. They are part of the curve: without them, it is not accepted. Add the prebake, the substrate, who measured it, and how.",
    sub: "The conditions come from the panel — check them; they are part of the curve and it is refused without them. Add prebake, substrate, who measured it, and how." },
  { id: 'struct', text: "And the test structure. A proper contrast curve is measured at the centre of pads much larger than the backscatter range, at least three times beta: about a hundred micrometres at a hundred kilovolts. Only then does the centre receive its full backscatter. On lines or small pads, the clearing dose comes out too high, and the library will say so.",
    sub: "And the test structure. A proper contrast curve is read at the centre of pads ≫ β — at least 3β, about 100 µm at 100 kV — so the centre gets its full backscatter. On lines or small pads the clearing dose comes out too high, and the library says so." },
  { id: 'points', text: "Then the points: one line per pad, the dose in micro coulombs per square centimetre, a comma, and the thickness left after development, in nanometres.",
    sub: "Then the points: one line per pad — dose (µC/cm²), thickness left after development (nm)." },
  { id: 'fit', text: "Fit. The Workbench fits its own curve to your points: D zero, D one hundred, gamma and the rounding, and the misfit, in percent of the thickness. A misfit of a few percent is normal; a large one means a point is wrong, or the pads were too small.",
    sub: "Fit: the Workbench's curve through your points — D₀, D₁₀₀, γ, rounding — and the misfit in % of the thickness. A few % is normal; a large misfit means a bad point or pads that were too small." },
  { id: 'save', text: "Save it to your library. The badge turns green: these conditions are now calibrated by your curve, and nearby conditions are moved from it, rather than from the reference.",
    sub: "Save it. The badge turns green: these conditions are calibrated by your curve, and nearby conditions now start from it." },
  { id: 'table', text: "Your curve appears in the table, with its conditions and your name. It is kept in this browser, and in the project file." },
  { id: 'export', text: "To share it: Export my additions writes a resist pack, a small file. Put it in the shared D T U resist library on GitHub, as a pull request; it is checked automatically, and a curator merges it. Colleagues then import the pack, and your curve calibrates their Workbench too.",
    sub: "To share it: 'Export my additions…' writes a resist pack. Add it to the shared DTU resist library on GitHub (a pull request — checked automatically, merged by a curator). Colleagues import it, and your curve calibrates their Workbench too." },
  { id: 'rules', text: "Packs only ever add. A curve is never overwritten: a correction is a new curve that supersedes the old one, and both stay visible." },
  { id: 'outro', text: "Three measured curves at different development times, or two voltages, already pin down most of what the model has to guess today." },
];

export async function run(r) {
  r.titleCard('Add your own curve, and share it<small>Resists · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="resists"]', null, 1.0); await r.idle(0.6); });
  await r.segment('measure', async () => { r.highlight('#rsChart', 5); await r.moveTo(await r.at('#rsChart', null, 60, 0), 1.0); await r.moveTo(await r.at('#rsChart', null, 160, 20), 2.0); });
  await r.segment('open', async () => { await r.type('#rsTh', '300', 0.6); await r.idle(0.3); await r.clickEl('#rsAdd', null, 0.8); await r.idle(0.6); });
  await r.segment('fields', async () => {
    for (const id of ['#adKV', '#adTh', '#adDev', '#adT', '#adC']) { r.highlight(id, 0.9); await r.moveTo(await r.at(id), 0.4); await r.idle(0.15); }
    await r.type('#adPre', '180 °C 2 min', 0.5); await r.type('#adSub', 'Si', 0.4); await r.type('#adWho', 'A. Student', 0.4); await r.type('#adHow', 'profilometer, 200 µm pads', 0.4);
  });
  await r.segment('struct', async () => { await r.choose('#adSt', 'pads', 'pads'); await r.type('#adStSize', '200', 0.5); r.highlight('#adStSize', 2.5); await r.moveTo(await r.at('#adStSize'), 0.6); await r.idle(0.8); });
  await r.segment('points', async () => { await r.type('#adPts', '150, 300\n200, 291\n250, 238\n300, 152\n350, 64\n400, 6\n450, 0', 0.6); });
  await r.segment('fit', async () => { await r.clickEl('#adFit', null, 0.6); await r.idle(0.4); r.highlight('#adOut', 5); await r.moveTo(await r.at('#adOut'), 0.8); await r.idle(1.5); });
  await r.segment('save', async () => { await r.clickEl('#modal [data-primary]', null, 0.8); await r.idle(0.6); r.highlight('#rsPred', 4); await r.moveTo(await r.at('#rsPred .rs-badge'), 0.8); await r.idle(0.8); r.highlight('#rsChart', 2); await r.moveTo(await r.at('#rsChart'), 0.7); });
  await r.segment('table', async () => {
    await r.scrollTo('#rsData', 1.0, 0.2);
    const p = await r.ev(`(() => { const tr = [...document.querySelectorAll('#rsData tr')].find((t) => /from /.test(t.innerText)); if (!tr) return null; tr.id = 'tutMine'; tr.scrollIntoView({ block: 'center' }); const b = tr.getBoundingClientRect(); return { x: b.left + 200, y: b.top + b.height / 2 }; })()`);
    await r.idle(0.3); r.highlight('#tutMine', 4); await r.moveTo(p, 0.9); await r.idle(1.0);
  });
  await r.segment('export', async () => { await r.scrollTop(0.8); r.highlight('#rsExport', 3); await r.clickEl('#rsExport', null, 0.8); await r.idle(1.5); r.highlight('#rsImport', 2.5); await r.moveTo(await r.at('#rsImport'), 0.8); });
  await r.segment('rules', async () => { r.highlight('#rsPacks', 3); await r.moveTo(await r.at('#rsPacks'), 0.8); });
  await r.segment('outro', async () => { await r.moveTo(await r.at('#rsPred'), 1.0); });
}
