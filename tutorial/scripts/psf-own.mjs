// PSF — your own PSF: manual models, started from the Monte Carlo suggestions (30 keV, 100 nm PMMA on Si),
// compared with the default; the power-Gaussian and spline models; the table route.
export const segments = [
  { id: 'intro', text: 'Until a Monte Carlo run has finished, the P S F follows from the beam energy and the substrate, through published scaling laws. If you have measured values, or a writer’s own, enter them directly.' },
  { id: 'keep', text: 'First, keep the default for comparison.' },
  { id: 'manual', text: 'Choose Manual, and pick a model. A double Gaussian is alpha, beta and eta. A triple Gaussian adds a mid-range term, gamma, with its weight, nu.' },
  { id: 'suggest', text: 'Every model starts from suggested values: fits to the Workbench’s own Monte Carlo, for a hundred nanometres of P M M A on silicon, at thirty, fifty, a hundred and a hundred and twenty kilovolts. Pick thirty, and press Use.' },
  { id: 'values', text: 'Any value can still be changed by hand. Here, a little more backscatter: eta point seven.' },
  { id: 'compare', text: 'Against the default at a hundred kilovolts, this P S F keeps its backscatter within a few micrometres, where the default reaches thirty. Both curves stay on the plot, so the difference is easy to see.' },
  { id: 'models', text: 'Two more models are not sums of Gaussians. The power-Gaussian has a power-law core, with an exponent p: a sharp centre and a long tail. The spline-based model follows the Monte Carlo curve itself, through knots.' },
  { id: 'table', text: 'A P S F can also come from a table. Import table reads one radius and one value per line, in the units you choose here, and can fit a model to it.' },
  { id: 'outro', text: 'Whatever the source, the summary shows what is in use, and every module takes it from there.' },
];

export async function run(r) {
  const plot = (fx, fy) => r.ev(`(() => { const b = document.getElementById('psfPlot').getBoundingClientRect(); return { x: b.left + b.width * ${fx}, y: b.top + b.height * ${fy} }; })()`);
  r.titleCard('Your own PSF<small>PSF · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="psf"]', null, 1.0); await r.idle(0.5); await r.moveTo(await plot(0.5, 0.4), 1.0); });
  await r.segment('keep', async () => { await r.clickEl('#psfKeep'); r.badge('Keep for comparison', 1.4); await r.idle(0.4); });
  await r.segment('manual', async () => { await r.choose('#psfMode', 'manual', 'Manual α, β, η'); await r.idle(0.8); await r.choose('#psfModel', 'triple', 'Triple Gaussian'); });
  await r.segment('suggest', async () => {
    r.highlight('#psfSugE', 3.0); await r.choose('#psfSugE', '30', '30 keV'); await r.idle(0.4);
    await r.clickEl('#psfSugUse', null, 0.8); r.badge('Use the suggestion', 1.4); await r.idle(0.6);
  });
  await r.segment('values', async () => { await r.type('#psfE', '0.7', 0.5); });
  await r.segment('compare', async () => { await r.moveTo(await plot(0.55, 0.45), 1.0); await r.idle(0.8); await r.moveTo(await plot(0.85, 0.62), 1.2); });
  await r.segment('models', async () => {
    await r.choose('#psfModel', 'plg', 'Power-Gaussian'); r.highlight('#psfPBox', 2.4); await r.moveTo(await r.at('#psfP'), 0.8); await r.idle(1.4);
    await r.choose('#psfModel', 'spline', 'Spline-based'); r.highlight('#psfSplineInfo', 2.6); await r.moveTo(await r.at('#psfSplineInfo'), 0.8);
  });
  await r.segment('table', async () => {
    await r.choose('#psfMode', 'table', 'Imported table'); await r.idle(0.4);
    r.highlight('#psfImport', 2.2); await r.moveTo(await r.at('#psfImport'), 0.8); await r.idle(1.2);
    r.highlight('#psfRUnit', 2.0); await r.moveTo(await r.at('#psfRUnit'), 0.7);
  });
  await r.segment('outro', async () => { await r.choose('#psfMode', 'manual'); r.highlight('#psfSummary', 3); await r.moveTo(await r.at('#psfSummary'), 1.0); });
}
