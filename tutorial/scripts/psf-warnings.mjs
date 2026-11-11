// PSF — warnings, common mistakes and pitfalls (verified against the code 2026-10-07).
export const segments = [
  { id: 'intro', text: "The point spread function decides every dose the Workbench computes. A wrong P S F gives answers that look just as convincing as right ones. Here is what to watch.",
    sub: "The point spread function decides every dose the Workbench computes. A wrong PSF gives answers that look just as convincing. Here is what to watch." },
  { id: 'notrun', text: "First: a new project shows the Monte Carlo panel, but until a run has finished, the P S F in use comes from the beam energy and substrate model, not from the Monte Carlo fields. The line under the panel says so. Set thirty kilovolts here without running, and nothing changes.",
    sub: "First: a new project shows the Monte Carlo panel, but until a run finishes, the PSF in use comes from the energy-and-substrate model — the line says so. Set 30 kV here without running, and nothing changes." },
  { id: 'stale', text: "Second: after a run, changing the energy, the resist or the substrate does not change the P S F. The old result stays in use until you run again. Watch for the orange note.",
    sub: "Second: after a run, changing energy, resist or substrate does not change the PSF — the old result stays in use until you run again. Watch for the orange note." },
  { id: 'stack', text: "Third: a P S F belongs to one voltage and one stack. Make it for your machine's voltage and your real resist, its thickness, any metal film and the substrate. Nothing checks this against the sample in Fab Studio. And the Resists and Analysis tabs take their voltage from here.",
    sub: "Third: a PSF belongs to one voltage and one stack — your machine's kV, your resist and thickness, any film, the substrate. Nothing checks it against Fab Studio's sample; Resists and Analysis take their kV from here." },
  { id: 'conv', text: "Fourth: alpha and beta here are the widths in e to the minus r squared over alpha squared. Papers and older programs often give the Gaussian sigma: multiply sigma by the square root of two before you type it in.",
    sub: "Fourth: α and β here are the widths in exp(−r²/α²). Papers and older programs often give Gaussian σ: multiply σ by √2 before typing it in." },
  { id: 'units', text: "Fifth: in Manual, alpha is in nanometres but beta is in micrometres. Type thirty one, not thirty one thousand.",
    sub: "Fifth: in Manual, α is in nanometres but β in micrometres — type 31, not 31 000." },
  { id: 'eta', text: "Sixth: there are several etas, and they are not interchangeable. The scaling laws take point seven for silicon, the Monte Carlo about point five five for a thin resist at a hundred kilovolts, and measurements often about point four. The fraction of electrons that come back, eta B S E, is a different number again.",
    sub: "Sixth: several η's, not interchangeable — scaling laws 0.7 for Si, Monte Carlo ≈ 0.55 (thin resist, 100 kV), measurements often ≈ 0.4. The fraction of electrons that come back (η_BSE) is a different number again." },
  { id: 'fit', text: "Seventh: for a Monte Carlo or a table, the alpha, beta and eta shown are a fit to it. The table itself is used, unless you tick Use the fit. Then the model replaces it: check its error first.",
    sub: "Seventh: for a Monte Carlo or table PSF, the α, β, η shown are a fit. The table itself is used unless you tick 'Use the fit' — then check the fit's error first." },
  { id: 'mc', text: "Eighth: the Monte Carlo needs enough electrons. Stop it early and the backscatter tail is noisy, and so are beta and eta. And its alpha is mostly the beam blur you typed in: secondary electrons are not tracked.",
    sub: "Eighth: the Monte Carlo needs enough electrons — stop early and the tail, β and η are noisy. Its α is mostly the beam blur you typed: secondary electrons are not tracked." },
  { id: 'table', text: "Ninth: an imported table needs its units set right: the radius unit, and whether values are per area, per radius or per annulus. The program only guesses. A table that stops too early silently loses backscatter.",
    sub: "Ninth: an imported table needs its units right — radius unit, and per area / per radius / per annulus. The program only guesses. A table that stops too early silently loses backscatter." },
  { id: 'after', text: "Last: changing the P S F after a fractured correction takes that correction out of use; run it again. Per-shape doses already applied are not touched, so run those again too.",
    sub: "Last: changing the PSF after a fractured correction takes it out of use — run it again. Applied per-shape doses are not touched: run those again too." },
  { id: 'outro', text: "A P S F for the right voltage and stack, with a fit you have looked at, is the foundation of everything else.",
    sub: "A PSF for the right voltage and stack, with a fit you have looked at, is the foundation of everything else." },
];

export async function run(r) {
  r.titleCard('⚠ Warnings, common mistakes and pitfalls<small>PSF · EBL Workbench tutorial</small>', 2.6);
  await r.idle(2.6);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="psf"]', null, 1.0); await r.idle(0.6); });
  await r.segment('notrun', async () => {
    r.highlight('#mcInfo', 3.5); await r.ensureVisible('#mcInfo'); await r.moveTo(await r.at('#mcInfo'), 0.9); await r.idle(1.0);
    await r.type('#mcKeV', '30', 0.7); r.highlight('#psfSummary', 3); await r.ensureVisible('#psfSummary'); await r.moveTo(await r.at('#psfSummary'), 0.8); await r.idle(1.0);
    await r.type('#mcKeV', '100', 0.5);
  });
  await r.segment('stale', async () => { await r.ensureVisible('#mcProgress'); r.highlight('#mcRun', 2.5); await r.moveTo(await r.at('#mcRun'), 0.9); await r.idle(0.6); r.highlight('#mcProgress', 2.5); await r.moveTo(await r.at('#mcProgress'), 0.7); });
  await r.segment('stack', async () => { r.highlight('#mcKeV', 1.5); await r.moveTo(await r.at('#mcKeV'), 0.7); await r.idle(0.5); r.highlight('#tabs button[data-tab="resists"]', 2); await r.moveTo(await r.at('#tabs button[data-tab="resists"]'), 0.8); await r.moveTo(await r.at('#tabs button[data-tab="analysis"]'), 0.6); });
  await r.segment('conv', async () => { await r.ensureVisible('#psfSummary'); r.highlight('#psfSummary', 5); await r.moveTo(await r.at('#psfSummary', null, 60, 20), 1.0); await r.idle(1.5); });
  await r.segment('units', async () => {
    await r.scrollTop(0.5); await r.choose('#psfMode', 'manual', 'Manual'); await r.idle(0.4);
    r.highlight('#psfA', 1.5); await r.moveTo(await r.at('#psfA'), 0.6); await r.idle(0.4); r.highlight('#psfB', 2); await r.moveTo(await r.at('#psfB'), 0.6); await r.idle(0.6);
  });
  await r.segment('eta', async () => { await r.choose('#psfMode', 'mc', 'Monte Carlo'); await r.idle(0.4); await r.ensureVisible('#psfSummary'); r.highlight('#psfSummary', 4); await r.moveTo(await r.at('#psfSummary', null, 40, 0), 0.9); await r.idle(1.5); });
  await r.segment('fit', async () => { await r.ensureVisible('#mcUseFit'); r.highlight('#mcUseFit', 2.5); await r.moveTo(await r.at('#mcUseFit'), 0.9); await r.idle(0.6); await r.ensureVisible('#mcFitTable'); r.highlight('#mcFitTable', 3); await r.moveTo(await r.at('#mcFitTable'), 0.8); });
  await r.segment('mc', async () => { await r.ensureVisible('#mcRun'); r.highlight('#mcRun', 2); await r.moveTo(await r.at('#mcRun'), 0.8); await r.idle(0.6); await r.ensureVisible('#mcBeamA'); r.highlight('#mcBeamA', 2.5); await r.moveTo(await r.at('#mcBeamA'), 0.8); });
  await r.segment('table', async () => { await r.scrollTop(0.5); await r.choose('#psfMode', 'table', 'Table'); await r.idle(0.5); await r.ensureVisible('#psfRUnit'); r.highlight('#psfRUnit', 3); await r.moveTo(await r.at('#psfRUnit'), 0.9); await r.idle(1.0); await r.choose('#psfMode', 'mc'); });
  await r.segment('after', async () => { await r.scrollTop(0.5); r.highlight('#tabs button[data-tab="exposure"]', 3); await r.moveTo(await r.at('#tabs button[data-tab="exposure"]'), 0.9); });
  await r.segment('outro', async () => { await r.ensureVisible('#psfSummary'); await r.moveTo(await r.at('#psfSummary'), 1.0); });
}
