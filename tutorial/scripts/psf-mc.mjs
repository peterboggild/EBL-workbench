// PSF — Monte Carlo. Defaults: 100 keV, 100 nm PMMA on Si, 200 k electrons, stop at 1 % tail
// error; ~6 s. Measured 2026-10-02: fit TG α 8.2 nm, β 29.2 µm, η 0.56; η by history 0.554.
// Revised 2026-10-06: Monte Carlo is the default source; the trajectory view beside the plots.
export const segments = [
  { id: 'intro', text: 'The P S F tab has a Monte Carlo simulator built in, and a new project starts on it. It follows electrons through the resist and the substrate, one at a time, and records where their energy ends up.' },
  { id: 'setup', text: 'Set the energy, the resist and its thickness, and the substrate. Here: a hundred kilovolts, and a hundred nanometres of P M M A on silicon.' },
  { id: 'run', text: 'Press Run. It stops when the backscatter tail is known to one percent, or at the electron limit.' },
  { id: 'curve', text: 'The simulated P S F is drawn in the plot, with its fit dotted on top: the forward peak, and the long backscatter tail.' },
  { id: 'tracks', text: 'Beside the plots, the trajectory view draws the first electrons of the run, in a side view at equal scale. Orange tracks left through the surface: they are the backscattered electrons. Blue ones stayed in the substrate.' },
  { id: 'deposit', text: 'Energy deposition adds where the energy was left, on a log scale. Resist zooms in on the resist layer, where the forward scattering widens the beam.' },
  { id: 'result', text: 'The result is a radial table, with a fit for each model. The fit table gives alpha, beta and eta, and how closely each model follows the simulation.' },
  { id: 'eta', text: 'Look at eta: about point five five here, where the scaling laws take point seven. That is a general value for silicon; the simulation follows this exact stack, resist included.' },
  { id: 'use', text: 'Tick Use the fit for a closed form that is fast everywhere, or keep the table as it is.' },
  { id: 'outro', text: 'The Monte Carlo P S F is then the one in use, for exposure, correction, and Fab Studio.' },
];

export async function run(r) {
  const plot = (fx, fy) => r.ev(`(() => { const b = document.getElementById('psfPlot').getBoundingClientRect(); return { x: b.left + b.width * ${fx}, y: b.top + b.height * ${fy} }; })()`);
  const tv = (fx, fy) => r.ev(`(() => { const b = document.getElementById('trajPlot').getBoundingClientRect(); return { x: b.left + b.width * ${fx}, y: b.top + b.height * ${fy} }; })()`);
  r.titleCard('Monte Carlo PSF<small>PSF · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => {
    await r.clickEl('#tabs button[data-tab="psf"]', null, 1.0); await r.idle(0.5);
    await r.choose('#psfMode', 'mc', 'Monte Carlo (built in)'); await r.moveTo(await plot(0.5, 0.4), 1.0);
  });
  await r.segment('setup', async () => {
    for (const id of ['#mcKeV', '#mcResist', '#mcResistNm', '#mcSub']) { r.highlight(id, 1.4); await r.moveTo(await r.at(id), 0.6); await r.idle(0.5); }
  });
  await r.segment('run', async () => {
    await r.clickEl('#mcRun'); r.highlight('#mcProgress', 6);
    await r.waitFor(`document.getElementById('mcStop').disabled && /electrons/.test(document.getElementById('mcInfo').textContent)`, 60);
    await r.idle(0.4);
  });
  await r.segment('curve', async () => { await r.scrollTop(0.7); await r.moveTo(await plot(0.25, 0.2), 1.0); await r.idle(0.6); await r.moveTo(await plot(0.8, 0.55), 1.4); });
  await r.segment('tracks', async () => {
    await r.ensureVisible('#trajOn');
    if (!(await r.ev(`document.getElementById('trajOn').checked`))) await r.clickEl('#trajOn', null, 0.8);
    await r.waitFor(`!/…|running|tracing/i.test(document.getElementById('trajStatus').textContent)`, 20);
    await r.ensureVisible('#trajPlot'); await r.moveTo(await tv(0.5, 0.15), 1.0); await r.idle(0.8); await r.moveTo(await tv(0.5, 0.55), 1.2);
  });
  await r.segment('deposit', async () => {
    await r.ensureVisible('#trajDep');
    if (!(await r.ev(`document.getElementById('trajDep').checked`))) await r.clickEl('#trajDep', null, 0.8);
    await r.waitFor(`/energy deposition:/.test(document.getElementById('trajStatus').textContent)`, 30);
    await r.idle(0.8); await r.clickEl('#trajResist', null, 0.8); await r.idle(1.0);
    await r.ensureVisible('#trajPlot'); await r.moveTo(await tv(0.5, 0.3), 0.9);
  });
  await r.segment('result', async () => { await r.ensureVisible('#mcFitTable'); r.highlight('#mcFitTable', 3.5); await r.moveTo(await r.at('#mcFitTable'), 1.0); });
  await r.segment('eta', async () => { await r.ensureVisible('#mcInfo'); r.highlight('#mcInfo', 4); await r.moveTo(await r.at('#mcInfo'), 1.0); });
  await r.segment('use', async () => { await r.clickEl('#mcUseFit'); await r.idle(0.6); });
  await r.segment('outro', async () => { await r.ensureVisible('#psfSummary'); r.highlight('#psfSummary', 3); await r.moveTo(await r.at('#psfSummary'), 1.0); });
}
