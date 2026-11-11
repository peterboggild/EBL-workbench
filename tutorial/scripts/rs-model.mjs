// Resists — how the model extrapolates, step by step, and how far to trust it.
export const segments = [
  { id: 'intro', text: "When no curve was measured at your conditions, the library moves the nearest curve with a model. This tutorial opens the model up: what it assumes, how it computes, and how much to trust the result." },
  { id: 'table', text: "The panel What moves the curve lists the model for this resist. First the process window: the voltages, thicknesses, developers, times and temperatures where the resist is normally used. Inside it the model interpolates; outside, it extrapolates.",
    sub: "'What moves the curve' lists this resist's model. First the process window — kV, thickness, developers, time and temperature where the resist is normally used. Inside: interpolation. Outside: extrapolation." },
  { id: 'laws', text: "Then the laws. The clearing dose scales as a power of the voltage, of the development time, and of the film thickness, and exponentially with the developer temperature. Each exponent has a value, a spread, and its sources.",
    sub: "Then the laws: D₁₀₀ ∝ E^nE · t^−p · h^q · exp[(E_D/k)(1/T − 1/T_ref)]. Each parameter has a value, a spread and its sources." },
  { id: 'devs', text: "Developers are factors measured against the reference developer, never interpolated between developers." },
  { id: 'set', text: "Now plan something no one measured: fifty kilovolts, a hundred and twenty nanometres, ninety seconds in the developer.",
    sub: "Now plan something no one measured: 50 kV, 120 nm, 90 s in the developer." },
  { id: 'steps', text: "Open How this number was made. It starts from the anchor, the nearest curve, and its own uncertainty. Then one line per change: voltage, time, thickness, each with its law, the factor it multiplies the dose by, and the uncertainty it adds. The factors multiply to the result; the uncertainties add in quadrature.",
    sub: "'How this number was made': the anchor (the nearest curve) with its uncertainty, then one line per change — its law, the factor on D₁₀₀, the σ it adds. The factors multiply; the σs add in quadrature." },
  { id: 'cold', text: "Develop colder, at sixteen degrees. A temperature line appears, and the contrast line: cold development needs more dose, and sharpens this resist. Still inside the window.",
    sub: "Develop colder, at 16 °C: a temperature line appears, and a contrast line — cold development needs more dose and sharpens this resist. Still inside the window." },
  { id: 'far', text: "Go to five degrees: outside the window. The arithmetic is the same, but the result is now marked extrapolated. The model has no data out there, only the law's assumption that nothing new happens.",
    sub: "At 5 °C — outside the window — the arithmetic is the same, but the result is marked EXTRAPOLATED: there is no data out there, only the law's assumption that nothing new happens." },
  { id: 'doc', text: "The model, explained, gives the whole description: what is predicted, how the anchor is chosen, the equations, how the uncertainty is built, how the regime is decided, and the limits. At the end, this resist's values.",
    sub: "'The model, explained': what is predicted, how the anchor is chosen, the equations, the uncertainty, the regimes and the limits — and this resist's own values." },
  { id: 'trust', text: "How far to trust it? Within the window and close to a measured curve, typically ten to twenty percent. Far away, or from a best guess, much less. Lab-to-lab differences are often larger than the model's own error." },
  { id: 'outro', text: "Use the model to plan your dose test. Then add your measured curve: at its conditions the badge turns green, and the model starts from your data." },
];

export async function run(r) {
  r.titleCard('How the model extrapolates<small>Resists · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="resists"]', null, 1.0); await r.idle(0.5); r.highlight('#rsPred', 3); await r.moveTo(await r.at('#rsPred'), 0.9); });
  await r.segment('table', async () => {
    await r.scrollTo('#rsModel', 1.0, 0.18);
    const row = await r.ev(`(() => { const tr = document.querySelector('#rsModel tr'); tr.id = 'tutWin'; const b = tr.getBoundingClientRect(); return { x: b.left + 260, y: b.top + b.height / 2 }; })()`);
    r.highlight('#tutWin', 6); await r.moveTo(row, 1.0); await r.idle(2.0);
  });
  await r.segment('laws', async () => {
    const rows = await r.ev(`[...document.querySelectorAll('#rsModel tr')].slice(2, 7).map((tr, i) => { tr.id = 'tutLaw' + i; const b = tr.getBoundingClientRect(); return { x: b.left + 200, y: b.top + b.height / 2 }; })`);
    for (let i = 0; i < rows.length; i++) { r.highlight('#tutLaw' + i, 1.6); await r.moveTo(rows[i], 0.6); await r.idle(0.7); }
  });
  await r.segment('devs', async () => {
    const p = await r.ev(`(() => { const tr = [...document.querySelectorAll('#rsModel tr')].find((t) => /^Developer/.test(t.innerText)); if (!tr) return null; tr.id = 'tutDev'; const b = tr.getBoundingClientRect(); return { x: b.left + 200, y: b.top + b.height / 2 }; })()`);
    r.highlight('#tutDev', 3); await r.moveTo(p, 0.8);
  });
  await r.segment('set', async () => { await r.scrollTop(0.8); await r.type('#rsKV', '50', 0.5); await r.type('#rsTh', '120', 0.5); await r.type('#rsT', '90', 0.5); r.highlight('#rsPred .rs-badge', 1.8); });
  await r.segment('steps', async () => {
    await r.clickEl('#rsSteps summary', null, 0.8); await r.idle(0.4); await r.ensureVisible('#rsSteps');
    r.highlight('#rsSteps', 10);
    const rows = await r.ev(`[...document.querySelectorAll('#rsSteps tr')].map((tr) => { const b = tr.getBoundingClientRect(); return { x: b.left + 220, y: b.top + b.height / 2 }; })`);
    for (const p of rows.slice(1)) { await r.moveTo(p, 0.7); await r.idle(0.9); }
  });
  await r.segment('cold', async () => { await r.type('#rsC', '16', 0.6); await r.ensureVisible('#rsSteps'); r.highlight('#rsSteps', 4); const n = await r.ev(`document.querySelectorAll('#rsSteps tr').length`); const p = await r.ev(`(() => { const t = document.querySelectorAll('#rsSteps tr'); const b = t[t.length - 2].getBoundingClientRect(); return { x: b.left + 220, y: b.top + b.height / 2 }; })()`); await r.moveTo(p, 0.8); await r.idle(1.2); r.highlight('#rsPred .rs-badge', 1.5); });
  await r.segment('far', async () => { await r.type('#rsC', '5', 0.6); r.highlight('#rsPred', 4); await r.moveTo(await r.at('#rsPred .rs-badge'), 0.8); await r.idle(1.2); });
  await r.segment('doc', async () => {
    await r.clickEl('#rsSteps .rs-doc', null, 0.8); await r.idle(0.8);
    for (let k = 0; k < 6; k++) { await r.ev(`document.querySelector('.rs-doc-body').scrollBy(0, 160)`); await r.idle(0.9); }
    await r.ev(`document.querySelector('.rs-doc-body').scrollBy(0, 2000)`); await r.idle(1.2);
  });
  await r.segment('trust', async () => { await r.clickEl('#modal [data-primary]', null, 0.6); await r.idle(0.3); await r.clickEl('#rsReset'); r.highlight('#rsPred', 3); await r.moveTo(await r.at('#rsPred', null, 80, 20), 0.8); });
  await r.segment('outro', async () => { r.highlight('#rsAdd', 3); await r.moveTo(await r.at('#rsAdd'), 0.9); });
}
