// Resists — the library: what is in it, a resist's page, the prediction and its regime.
export const segments = [
  { id: 'intro', text: "The Resists tab is a library of the electron beam resists in the D T U Nanolab cleanroom. For each: its contrast curves, with the conditions they were measured at and where they come from, advice on processing, and a model for other conditions.",
    sub: "The Resists tab is a library of the e-beam resists in the DTU Nanolab cleanroom: contrast curves with their conditions and sources, processing advice, and a model for other conditions." },
  { id: 'list', text: "Four positive resists: C SAR, which is D T U's default, Z E P, P M M A, and low molecular weight P M M A for double layers. Four negative: H S Q, m r E B L, A R N seventy-five twenty, and Medusa eighty-two. Each says how many curves the library holds for it.",
    sub: "Four positive resists — CSAR (DTU's default), ZEP, PMMA and low-MW PMMA (double layers) — and four negative — HSQ, mr-EBL, AR-N 7520 and Medusa 82. Each shows how many curves the library holds." },
  { id: 'head', text: "Choose C SAR. At the top: what it is, and a short summary." },
  { id: 'cond', text: "Your conditions: acceleration voltage, film thickness, developer, development time and temperature. They start at the resist's reference, at the voltage of your P S F.",
    sub: "Your conditions: kV, film thickness, developer, development time and temperature. They start at the resist's reference, at the voltage of your PSF." },
  { id: 'pred', text: "The answer: the clearing dose, D one hundred, with its range, the onset dose D zero, and the contrast gamma. Above it, the badge. Here it is green: D T U has measured a curve at exactly these conditions, and the line below says which one.",
    sub: "The answer: the clearing dose D₁₀₀ with its range, the onset D₀, and the contrast γ. The badge is green: DTU measured a curve at exactly these conditions — the line below says which." },
  { id: 'chart', text: "The chart shows the curve for your conditions as a thick line, with its uncertainty as a band. The dashed lines are the curves in the library: purple at your voltage and developer, grey at others.",
    sub: "The chart: the curve for your conditions (thick), its uncertainty (band), and the library's curves (dashed — purple at your kV and developer, grey otherwise)." },
  { id: 'window', text: "Change the conditions, and the model moves the curve. At fifty kilovolts and a thinner film, no curve was measured: the badge turns blue, inside the process window. The band widens: the further from the data, the less certain.",
    sub: "Change the conditions and the model moves the curve. At 50 kV and a thinner film, no curve was measured: blue, inside the process window. The band widens with the distance from the data." },
  { id: 'ext', text: "Develop at five degrees, outside the window where this resist is normally used, and the badge turns amber: extrapolated, and it says why.",
    sub: "Develop at 5 °C — outside the window where this resist is normally used — and the badge turns amber: EXTRAPOLATED, with the reason." },
  { id: 'data', text: "Further down: every curve in the library, with its conditions, its D zero, D one hundred and gamma, its quality, measured, datasheet, literature or estimate, and its source.",
    sub: "Further down: every curve, with its conditions, D₀ / D₁₀₀ / γ, its quality (measured, datasheet, literature, estimate) and its source." },
  { id: 'advice', text: "Then advice for processing, from LabAdviser and the manufacturers: coating, dose, development, lift-off and etching. And the sources, with links.",
    sub: "Then processing advice from LabAdviser and the manufacturers — coating, dose, development, lift-off, etch — and the sources, with links." },
  { id: 'neg', text: "A negative resist works the other way round. H S Q stays where it is exposed; its D one hundred is the dose for full height. And its anchor is an analytical best guess: no D T U curve exists yet, so the uncertainty is large.",
    sub: "A negative resist works the other way round: HSQ stays where exposed, and D₁₀₀ is the dose for full height. Its anchor is an analytical best guess — no DTU curve yet — so the uncertainty is large." },
  { id: 'outro', text: "The next tutorials show how the model works, how to add your own curves, and how to use a resist in the Analysis and in Fab Studio." },
];

const item = (name) => `[...document.querySelectorAll('#rsList .rs-item')].find((x) => x.innerText.startsWith(${JSON.stringify(name)}))`;

export async function run(r) {
  const pick = async (name) => { const p = await r.ev(`(() => { const e = ${item(name)}; const b = e.getBoundingClientRect(); return { x: b.left + 60, y: b.top + b.height / 2 }; })()`); await r.moveTo(p, 0.7); await r.click(); await r.idle(0.3); };
  r.titleCard('The resist library<small>Resists · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="resists"]', null, 1.0); await r.idle(0.6); r.highlight('.rs-intro', 4); await r.moveTo(await r.at('.rs-intro', null, 200), 1.0); });
  await r.segment('list', async () => { r.highlight('#rsList', 6); await r.moveTo(await r.at('#rsList .rs-item'), 0.9); for (const n of ['ZEP', 'PMMA 950K', 'PMMA 50K', 'HSQ', 'mr-EBL', 'AR-N', 'Medusa']) { const p = await r.ev(`(() => { const b = ${item(n)}.getBoundingClientRect(); return { x: b.left + 60, y: b.top + b.height / 2 }; })()`); await r.moveTo(p, 0.55); } });
  await r.segment('head', async () => { await pick('AR-P 6200'); r.highlight('#rsHead', 3); await r.moveTo(await r.at('#rsHead', null, 100), 0.8); });
  await r.segment('cond', async () => { for (const id of ['#rsKV', '#rsTh', '#rsDev', '#rsT', '#rsC']) { r.highlight(id, 1.2); await r.moveTo(await r.at(id), 0.55); await r.idle(0.25); } });
  await r.segment('pred', async () => { r.highlight('#rsPred table', 3.5); await r.moveTo(await r.at('#rsPred table', null, 60, -20), 0.8); await r.idle(1.6); r.highlight('#rsPred .rs-badge', 2.5); await r.moveTo(await r.at('#rsPred .rs-badge'), 0.7); await r.idle(1.0); });
  await r.segment('chart', async () => { r.highlight('#rsChart', 5); await r.moveTo(await r.at('#rsChart', null, 40, 0), 1.0); await r.moveTo(await r.at('#rsChart', null, 160, 30), 1.4); });
  await r.segment('window', async () => { await r.type('#rsKV', '50', 0.6); await r.type('#rsTh', '120', 0.5); r.highlight('#rsPred .rs-badge', 2.5); await r.moveTo(await r.at('#rsPred .rs-badge'), 0.6); await r.idle(0.6); r.highlight('#rsChart', 2.5); await r.moveTo(await r.at('#rsChart'), 0.7); });
  await r.segment('ext', async () => { await r.type('#rsC', '5', 0.6); r.highlight('#rsPred', 3.5); await r.moveTo(await r.at('#rsPred', null, 140, 80), 0.8); await r.idle(1.0); });
  await r.segment('data', async () => { await r.clickEl('#rsReset'); await r.scrollTo('#rsData', 1.0, 0.25); r.highlight('#rsData', 7); await r.moveTo(await r.at('#rsData', null, 100, -60), 0.9); await r.moveTo(await r.at('#rsData', null, 260, 40), 2.0); });
  await r.segment('advice', async () => { await r.scrollTo('#rsAdvice', 1.0, 0.25); r.highlight('#rsAdvice', 4); await r.moveTo(await r.at('#rsAdvice', null, 200, 0), 0.9); await r.idle(1.0); await r.scrollTo('#rsSources', 0.8, 0.4); r.highlight('#rsSources', 2.5); await r.moveTo(await r.at('#rsSources a'), 0.8); });
  await r.segment('neg', async () => { await r.scrollTop(0.8); await pick('HSQ'); r.highlight('#rsPred', 3); await r.moveTo(await r.at('#rsPred', null, 100, 20), 0.8); await r.idle(0.6); r.highlight('#rsChart', 3); await r.moveTo(await r.at('#rsChart'), 0.8); });
  await r.segment('outro', async () => { await r.moveTo(await r.at('#rsList'), 1.0); });
}
