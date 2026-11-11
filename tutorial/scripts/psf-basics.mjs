// PSF — what the PSF is, and where it comes from. Numbers read off the panel (2026-10-02):
// 100 kV on Si: α 8.05 nm, β 31.2 µm, η 0.70, forward share 0.59; 30 kV: α 9.70 nm, β 3.99 µm.
export const segments = [
  { id: 'intro', text: 'The P S F tab defines the point spread function: how the energy of one electron spreads out in the resist. Every other module uses it.' },
  { id: 'source', text: 'The source list says where it comes from. A new project starts on the built-in Monte Carlo simulator, and until a simulation has run, it follows from the beam energy and the substrate, through published scaling laws. Choose that source to see and set them directly.' },
  { id: 'alpha', text: 'The upper plot shows the dose against the distance from where the beam lands, on log axes. The high plateau on the left is the forward scattering. It falls off at alpha: about eight nanometres.' },
  { id: 'beta', text: 'The long, low plateau is the backscatter. It reaches beta, about thirty micrometres at a hundred kilovolts on silicon.' },
  { id: 'eta', text: 'Eta is how much energy comes back as backscatter, compared with the forward part. Point seven, for silicon. So only about sixty percent stays near the beam.' },
  { id: 'cum', text: 'The lower plot adds the energy up with distance, and shows that split directly.' },
  { id: 'compare', text: 'Keep this one for comparison, then lower the energy to thirty kilovolts.' },
  { id: 'effect', text: 'Beta shrinks to about four micrometres, and the forward step moves out a little. A lower energy keeps the backscatter close, but blurs the beam.' },
  { id: 'outro', text: 'The summary shows the P S F in use. Exposure, correction, and Fab Studio all take it from here.' },
];

export async function run(r) {
  const plot = async (fx, fy, sel = '#psfPlot') => r.ev(`(() => { const b = document.querySelector('${sel}').getBoundingClientRect(); return { x: b.left + b.width * ${fx}, y: b.top + b.height * ${fy} }; })()`);
  r.titleCard('What the PSF is, and where it comes from<small>PSF · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="psf"]', null, 1.0); await r.idle(0.6); await r.moveTo(await plot(0.5, 0.4), 1.0); });
  await r.segment('source', async () => { r.highlight('#psfMode', 3.0); await r.moveTo(await r.at('#psfMode'), 0.8); await r.idle(3.2); await r.choose('#psfMode', 'scaling', 'From beam energy & substrate'); r.highlight('#psfScaling', 2.4); await r.moveTo(await r.at('#psfKeV'), 0.7); });
  await r.segment('alpha', async () => { await r.moveTo(await plot(0.14, 0.08), 1.0); await r.idle(1.0); await r.moveTo(await plot(0.27, 0.22), 1.0); });
  await r.segment('beta', async () => { await r.moveTo(await plot(0.55, 0.36), 1.2); await r.idle(0.8); await r.moveTo(await plot(0.86, 0.6), 1.0); });
  await r.segment('eta', async () => { r.highlight('#psfSummary', 3.2); await r.moveTo(await r.at('#psfSummary'), 1.0); });
  await r.segment('cum', async () => { await r.moveTo(await plot(0.2, 0.5, '#psfCum'), 1.0); await r.idle(0.6); await r.moveTo(await plot(0.7, 0.3, '#psfCum'), 1.0); });
  await r.segment('compare', async () => { await r.clickEl('#psfKeep'); r.badge('Keep for comparison', 1.4); await r.idle(0.6); await r.type('#psfKeV', '30'); });
  await r.segment('effect', async () => { await r.moveTo(await plot(0.7, 0.6), 1.0); await r.idle(0.8); r.highlight('#psfSummary', 2.6); await r.moveTo(await r.at('#psfSummary'), 1.0); });
  await r.segment('outro', async () => { await r.moveTo(await r.at('#tabs button', 'Exposure'), 1.2); await r.idle(0.5); });
}
