// Resists — warnings, common mistakes and pitfalls.
export const segments = [
  { id: 'intro', text: "The resist library gives you a contrast curve for the conditions you plan. Here is what to watch out for, so that a number on the screen does not promise more than it can." },
  { id: 'cond', text: "First: a contrast curve belongs to its conditions. Acceleration voltage, film thickness, developer, development time and temperature. A clearing dose without them means very little. Every curve in the library carries them, and a curve without them is refused.",
    sub: "First: a contrast curve belongs to its conditions — kV, film thickness, developer, development time and temperature. A clearing dose without them means very little. Every curve in the library carries them; a curve without them is refused." },
  { id: 'badge', text: "Second: read the badge, every time. Green means a curve exists for these conditions. Blue means the model moved a curve, inside the process window. Amber means extrapolated: some condition is outside the window, and the excursion is named. Here, developing at five degrees.",
    sub: "Second: read the badge, every time. Green: a curve exists for these conditions. Blue: the model moved a curve, inside the process window. Amber: EXTRAPOLATED — the excursion is named. Here: developing at 5 °C." },
  { id: 'range', text: "Third: thin film or thick film matters with voltage. At ten kilovolts, four hundred nanometres of resist is a large part of the electron range: the dose is not uniform through the film, and the library says so.",
    sub: "Third: at low voltage, a thick film is not exposed uniformly. At 10 kV, 400 nm of resist is a large part of the electron range — the library says so." },
  { id: 'guess', text: "Fourth: a best guess is not a measurement. There is no D T U contrast curve for P M M A, H S Q or m r E B L yet. Their numbers are analytical best guesses from the literature, with an uncertainty of thirty five to fifty percent. Plan with them, but measure before you trust them.",
    sub: "Fourth: a best guess is not a measurement. PMMA, HSQ and mr-EBL have no DTU contrast curve yet: their numbers are analytical best guesses from the literature, ±35–50 %. Plan with them; measure before you trust them." },
  { id: 'labs', text: "Fifth: labs disagree, often by a factor of two, for what looks like the same process. At D T U's reference conditions for C SAR, a published curve also matches, and gives half the dose. The library uses the curve measured here, and tells you that the two disagree.",
    sub: "Fifth: labs disagree — often by 2× for what looks like the same process. At DTU's CSAR reference, a published curve also matches and gives half the dose. The library uses the curve measured here, and says that they disagree." },
  { id: 'gamma', text: "Sixth: contrast is defined differently from paper to paper. A datasheet may say fourteen, where the same curve fitted the Workbench's way gives seven. Compare the Workbench's gamma with the Workbench's gamma, not with the headline number of a paper.",
    sub: "Sixth: contrast (γ) is defined differently from paper to paper. A datasheet may say 14 where the same curve, fitted the Workbench's way, gives 7. Compare like with like." },
  { id: 'dev', text: "Seventh: developers are never interpolated. Each developer the model knows has its own factor from data. A developer it does not know gets the reference developer's curve, marked unsupported, with a very wide uncertainty.",
    sub: "Seventh: developers are never interpolated. Each known developer has its own factor from data; an unknown one is marked UNSUPPORTED, with a very wide uncertainty." },
  { id: 'notmod', text: "Eighth: some things are not in the model at all. The prebake, the substrate, the age of the developer, agitation, and the time between coating, exposure and development. For H S Q and the chemically amplified m r E B L, these delays matter a lot. One extra condition is modelled: the post-exposure bake of Medusa eighty-two, which sets its dose.",
    sub: "Eighth: not in the model at all — prebake, substrate, developer age, agitation, and the delays between coating, exposure and development (they matter a lot for HSQ and the chemically amplified mr-EBL). One extra condition is modelled: Medusa 82’s post-exposure bake." },
  { id: 'kv', text: "Ninth: in the Analysis tab, the voltage is the P S F's. The kilovolts you type here are for exploring; the Analysis always uses the voltage the P S F was made for.",
    sub: "Ninth: in the Analysis tab, the voltage is the PSF's. The kV you type here is for exploring; Analysis uses the voltage the PSF was made for." },
  { id: 'keep', text: "And last: your own curves are kept in this browser and in the project file. Clearing the browser's data removes them from the browser. Export them as a pack, to keep them and to share them with the shared library.",
    sub: "Last: your own curves live in this browser and in the project file. Clearing the browser's data removes them from the browser — export them as a pack to keep and share them." },
  { id: 'outro', text: "In short: keep the conditions with the curve, read the badge, and let a dose test have the last word." },
];

const item = (name) => `[...document.querySelectorAll('#rsList .rs-item')].find((x) => x.innerText.startsWith(${JSON.stringify(name)}))`;

export async function run(r) {
  const pick = async (name) => { const p = await r.ev(`(() => { const e = ${item(name)}; const b = e.getBoundingClientRect(); return { x: b.left + 60, y: b.top + b.height / 2 }; })()`); await r.moveTo(p, 0.7); await r.click(); await r.idle(0.3); };
  r.titleCard('⚠ Warnings, common mistakes and pitfalls<small>Resists · EBL Workbench tutorial</small>', 2.6);
  await r.idle(2.6);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="resists"]', null, 1.0); await r.idle(0.5); r.highlight('#rsPred', 3); await r.moveTo(await r.at('#rsPred'), 1.0); });
  await r.segment('cond', async () => {
    await r.scrollTo('#rsData', 0.9, 0.3); r.highlight('#rsData', 6); await r.moveTo(await r.at('#rsData', null, 150, -40), 1.0); await r.idle(1.5); await r.moveTo(await r.at('#rsData', null, 150, 20), 1.0);
    await r.scrollTop(0.8);
  });
  await r.segment('badge', async () => {
    r.highlight('#rsPred .rs-badge', 2.5); await r.moveTo(await r.at('#rsPred .rs-badge'), 0.8); await r.idle(1.2);
    await r.type('#rsKV', '50', 0.6); r.highlight('#rsPred .rs-badge', 2); await r.moveTo(await r.at('#rsPred .rs-badge'), 0.6); await r.idle(1.0);
    await r.type('#rsC', '5', 0.6); r.highlight('#rsPred', 3.5); await r.moveTo(await r.at('#rsPred .rs-badge'), 0.6); await r.idle(2.0);
  });
  await r.segment('range', async () => { await r.clickEl('#rsReset'); await r.type('#rsKV', '10', 0.5); await r.type('#rsTh', '400', 0.5); r.highlight('#rsPred', 4); await r.moveTo(await r.at('#rsPred', null, 120, 60), 0.8); await r.idle(1.5); });
  await r.segment('guess', async () => {
    await r.clickEl('#rsReset'); await pick('PMMA'); r.highlight('#rsPred', 3); await r.moveTo(await r.at('#rsPred', null, 100, 20), 0.8); await r.idle(0.6);
    await r.scrollTo('#rsModel', 0.8, 0.3); r.highlight('#rsModel', 4); await r.moveTo(await r.at('#rsModel', null, 200, -30), 0.8); await r.idle(1.0); await r.scrollTop(0.6);
  });
  await r.segment('labs', async () => { await pick('AR-P 6200'); await r.clickEl('#rsReset'); r.highlight('#rsPred', 6); await r.moveTo(await r.at('#rsPred', null, 140, 70), 1.0); await r.idle(2.0); });
  await r.segment('gamma', async () => {
    await r.scrollTo('#rsData', 0.9, 0.2);
    const row = await r.ev(`(() => { const tr = [...document.querySelectorAll('#rsData tr')].find((t) => /allresist-30kV/.test(t.innerText)); if (!tr) return null; tr.id = 'tutRow'; const b = tr.getBoundingClientRect(); return { x: b.left + b.width * 0.55, y: b.top + b.height / 2 }; })()`);
    r.highlight('#tutRow', 5); await r.moveTo(row, 1.0); await r.idle(2.0);
  });
  await r.segment('dev', async () => { await r.scrollTop(0.7); await r.choose('#rsDev', 'AR600_549', 'AR 600-549'); await r.idle(0.6); r.highlight('#rsPred', 3); await r.idle(1.5); await r.clickEl('#rsReset'); });
  await r.segment('notmod', async () => { await pick('HSQ'); await r.scrollTo('#rsAdvice', 0.9, 0.25); r.highlight('#rsAdvice', 6); await r.moveTo(await r.at('#rsAdvice', null, 200, 0), 1.0); await r.idle(2.0); await r.scrollTop(0.6); });
  await r.segment('kv', async () => { await pick('AR-P 6200'); r.highlight('#rsKV', 3); await r.moveTo(await r.at('#rsKV'), 0.8); await r.idle(0.8); r.highlight('#rsToAnalysis', 2.5); await r.moveTo(await r.at('#rsToAnalysis'), 0.8); });
  await r.segment('keep', async () => { r.highlight('#rsExport', 3.5); await r.moveTo(await r.at('#rsExport'), 0.9); await r.idle(1.0); r.highlight('#rsAdd', 2.5); await r.moveTo(await r.at('#rsAdd'), 0.8); });
  await r.segment('outro', async () => { r.highlight('#rsPred', 3.5); await r.moveTo(await r.at('#rsPred .rs-badge'), 1.0); });
}
