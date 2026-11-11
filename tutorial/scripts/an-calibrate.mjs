// Analysis — calibrate the clearing dose (and η) from widths measured on a dose test.
export const segments = [
  { id: 'intro', text: "An absolute dose from a model is a starting point. A dose test calibrates it: write the pattern at a range of doses, measure the widths in the S E M, and type them in here.",
    sub: "An absolute dose from a model is a starting point. A dose test calibrates it: write the pattern at a range of doses, measure the widths in the SEM, type them in here." },
  { id: 'dense', text: "Choose the probe across the dense line, and type the measured widths: one line per dose, the dose, a comma, and the width in nanometres. Here, numbers that stand in for your measurements.",
    sub: "Choose the dense line's probe and type the measured widths — one line per dose: dose, width (nm). Here, numbers that stand in for your measurements." },
  { id: 'iso', text: "Do the same for the isolated line. A dense and an isolated line collect very different amounts of backscatter, and that difference is what lets the fit tell the backscatter ratio, eta, apart from the clearing dose.",
    sub: "The same for the isolated line. Dense and isolated lines collect very different backscatter — that difference lets the fit tell η apart from the clearing dose." },
  { id: 'fit', text: "Fit. The result: the clearing dose, eta, the misfit in nanometres, and whether eta is really determined by these widths.",
    sub: "Fit: the clearing dose, η, the misfit (nm), and whether η is really determined by these widths." },
  { id: 'use', text: "Use D one hundred: the resist's curve now clears where your dose test says. The measured widths, the black dots, lie on the curves.",
    sub: "'Use D₁₀₀': the curve now clears where your dose test says — the measured widths (black dots) lie on the curves." },
  { id: 'eta', text: "Use eta in the P S F is a bigger step: it replaces your P S F with a double Gaussian with this eta. Do it only if you trust the fit, and only if your dose test was written the way the pattern is written here.",
    sub: "'Use η in the PSF' is a bigger step: it replaces your PSF with a double Gaussian. Do it only if you trust the fit, and if the dose test was written as the pattern is here." },
  { id: 'outro', text: "Calibrated, the Analysis tab predicts your process, not a textbook one. Save the project: the widths are kept with it." },
];

const S = `__workbench.app.project.settings.analysis`;
const allDone = `(() => { const s = ${S}; return s && s.probes.length > 0 && __workbench.analysisTab._test.results().size === s.probes.length && [...__workbench.analysisTab._test.results().values()].every((r) => r.R) && document.getElementById('anStatus').textContent === ''; })()`;

export async function run(r) {
  const probe = async (word) => { const p = await r.ev(`(() => { const e = [...document.querySelectorAll('#anProbeList .an-probe')].find((q) => q.innerText.includes(${JSON.stringify(word)})); const b = e.getBoundingClientRect(); return { x: b.left + 80, y: b.top + b.height / 2 }; })()`); await r.ensureVisible('#anProbeList'); await r.moveTo(p, 0.7); await r.click(); await r.idle(0.4); };
  const widths = (word) => r.ev(`(() => { const s = ${S}, p = s.probes.find((q) => q.name.includes(${JSON.stringify(word)})); const R = __workbench.analysisTab._test.results().get(p.id).R, cd = __workbench.analysisTab._test.cdAt; return [600, 700, 800, 950, 1100].map((B) => [B, +cd(R.s, R.profiles.w, B, 380, R.ref, R.others).cd.toFixed(1)]).filter((q) => q[1] > 0).map((q) => q.join(', ')).join('\\n'); })()`);
  r.titleCard('Calibrate from your dose test<small>Analysis · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="analysis"]', null, 1.0); await r.clickEl('#anExample', null, 0.8); await r.skipUntil(allDone, '⏩ computing the probes — skipped'); await r.ensureVisible('#anMeas'); r.highlight('#anMeas', 3); await r.moveTo(await r.at('#anMeas'), 0.9); });
  await r.segment('dense', async () => { await probe('dense'); await r.type('#anMeas', await widths('dense'), 0.6); });
  await r.segment('iso', async () => { await probe('isolated'); await r.type('#anMeas', await widths('isolated'), 0.6); });
  await r.segment('fit', async () => {
    await r.ev(`document.getElementById('anFitEta').checked = true`);
    await r.clickEl('#anFit', null, 0.7); await r.waitFor(`/D₁₀₀ = /.test(document.getElementById('anFitOut').innerText)`, 40); await r.idle(0.3);
    await r.ensureVisible('#anFitOut'); r.highlight('#anFitOut', 6); await r.moveTo(await r.at('#anFitOut', null, 60, 0), 0.9); await r.moveTo(await r.at('#anFitOut', null, 140, 25), 1.8);
  });
  await r.segment('use', async () => { await r.clickEl('#anUseD100', null, 0.7); await r.idle(0.6); await r.ensureVisible('#anCd'); r.highlight('#anCd', 3.5); await r.moveTo(await r.at('#anCd'), 0.9); await r.idle(1.0); });
  await r.segment('eta', async () => { await r.ensureVisible('#anUseEta'); r.highlight('#anUseEta', 4); await r.moveTo(await r.at('#anUseEta'), 0.9); await r.idle(1.5); });
  await r.segment('outro', async () => { await r.scrollTop(0.6); r.highlight('#btnSave', 2.5); await r.moveTo(await r.at('#btnSave'), 0.9); });
}
