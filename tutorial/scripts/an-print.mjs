// Analysis — will it print? Probes, the dose along them, width against dose, the developed resist.
export const segments = [
  { id: 'intro', text: "Before writing a pattern, you want to know: will every feature print at the width I drew, and at which dose? The Analysis tab answers that from the dose the resist actually receives." },
  { id: 'example', text: "The proximity example makes it concrete: the same fifty nanometre line, in four surroundings. Inside a dense grating, in a sparse one, isolated, and beside a large pad.",
    sub: "The proximity example: the same 50 nm line in four surroundings — inside a dense grating, a sparse one, isolated, and beside a large pad." },
  { id: 'probes', text: "Each feature gets a probe: a cut-line across it. The list on the left names them, with the width they aim for." },
  { id: 'profile', text: "Choose the line in the dense grating. The chart shows the dose along the probe. The grey band is the drawn line. The red line is the resist's clearing dose, and the darker one where it is fully cleared. Where the dose is above it, the resist clears: the coloured bar is the developed width.",
    sub: "The dense line: the dose along the probe. Grey: the drawn line. Red: the clearing dose (darker: fully cleared). Above it the resist clears — the coloured bar is the developed width." },
  { id: 'cd', text: "Exposure is linear: double the dose, and the profile doubles. So the width at every dose follows from this one profile. Width against dose: the green band is the target, plus or minus the tolerance, and the dot is the dose to size.",
    sub: "Exposure is linear: double the dose, the profile doubles — so the width at every dose follows from one profile. Width vs dose: green band = target ± tolerance, the dot = the dose to size." },
  { id: 'iso', text: "Now the isolated line. It needs far more dose to reach the same width. In the grating, every line receives backscatter from its neighbours; alone, it receives almost none. That is the proximity effect, in one picture.",
    sub: "Now the isolated line: it needs far more dose for the same width. In the grating each line gets backscatter from its neighbours; alone, almost none. The proximity effect, in one picture." },
  { id: 'dev', text: "Below, the developed resist along the probe, read point by point from the contrast curve, and the verdict: does it clear, is it to size, are the walls steep, how much resist is left beside it.",
    sub: "Below: the developed resist along the probe, read point by point from the contrast curve — and the verdict: clears? to size? steep walls? resist left beside it?" },
  { id: 'table', text: "The table sums it up for every probe: the width at this dose, the dose to size, the dose window that keeps the width within tolerance, and how many nanometres the width moves per percent of dose.",
    sub: "The table, per probe: width at this dose, dose to size, the dose window (EL) within tolerance, and nm of width per % of dose." },
  { id: 'outro', text: "Different doses to size for the same line: no single dose prints them all. The next tutorial shows the process window, and what a proximity correction does to it." },
];

const S = `__workbench.app.project.settings.analysis`;
const allDone = `(() => { const s = ${S}; return s && s.probes.length > 0 && __workbench.analysisTab._test.results().size === s.probes.length && [...__workbench.analysisTab._test.results().values()].every((r) => r.R) && document.getElementById('anStatus').textContent === ''; })()`;

export async function run(r) {
  const probe = async (word) => { const p = await r.ev(`(() => { const e = [...document.querySelectorAll('#anProbeList .an-probe')].find((q) => q.innerText.includes(${JSON.stringify(word)})); const b = e.getBoundingClientRect(); return { x: b.left + 80, y: b.top + b.height / 2 }; })()`); await r.ensureVisible('#anProbeList'); await r.moveTo(p, 0.7); await r.click(); await r.idle(0.4); };
  r.titleCard('Will it print?<small>Analysis · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="analysis"]', null, 1.0); await r.idle(0.5); });
  await r.segment('example', async () => { await r.clickEl('#anExample', null, 0.8); await r.skipUntil(allDone, '⏩ computing the probes — skipped'); await r.ensureVisible('#anMap'); r.highlight('#anMap', 4); await r.moveTo(await r.at('#anMap', null, 60, 0), 1.0); });
  await r.segment('probes', async () => { await r.ensureVisible('#anProbeList'); r.highlight('#anProbeList', 4); await r.moveTo(await r.at('#anProbeList .an-probe'), 0.9); await r.idle(1.0); });
  await r.segment('profile', async () => { await probe('dense'); await r.ensureVisible('#anProf'); r.highlight('#anProf', 9); await r.moveTo(await r.at('#anProf', null, 0, 0), 0.9); await r.moveTo(await r.at('#anProf', null, 120, -30), 1.6); await r.moveTo(await r.at('#anProf', null, 60, 30), 1.4); });
  await r.segment('cd', async () => { await r.ensureVisible('#anCd'); r.highlight('#anCd', 8); await r.moveTo(await r.at('#anCd', null, 0, 0), 0.9); await r.moveTo(await r.at('#anCd', null, 100, -20), 1.6); r.highlight('#anCdTitle', 2.5); });
  await r.segment('iso', async () => { await probe('isolated'); await r.ensureVisible('#anCd'); r.highlight('#anCdTitle', 3); await r.moveTo(await r.at('#anCdTitle'), 0.8); await r.idle(1.0); r.highlight('#anProf', 3); await r.moveTo(await r.at('#anProf'), 0.8); });
  await r.segment('dev', async () => { await r.ensureVisible('#anDevCut'); r.highlight('#anDevCut', 3.5); await r.moveTo(await r.at('#anDevCut'), 0.9); await r.idle(1.2); await r.ensureVisible('#anVerdict'); r.highlight('#anVerdict', 4); await r.moveTo(await r.at('#anVerdict', null, 0, 20), 0.9); });
  await r.segment('table', async () => { await r.ensureVisible('#anTable'); r.highlight('#anTable', 7); await r.moveTo(await r.at('#anTable', null, 60, 0), 0.9); await r.moveTo(await r.at('#anTable', null, 200, 30), 2.0); });
  await r.segment('outro', async () => { await r.ensureVisible('#anWin'); r.highlight('#anWin', 3); await r.moveTo(await r.at('#anWin'), 1.0); });
}
