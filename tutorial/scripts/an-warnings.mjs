// Analysis — warnings, common mistakes and pitfalls (verified against the code 2026-10-07).
export const segments = [
  { id: 'intro', text: "The Analysis tab answers the question: will it print? It is easy to read more into its answers than they contain. Here is what to keep in mind." },
  { id: 'example', text: "One practical point first: the proximity example replaces the project you have open. Save your own work before you open it." },
  { id: 'inputs', text: "Every answer here follows from three inputs: the P S F, the resist's contrast curve with its thickness, and the development. Not from the machine. With an illustrative preset resist, an absolute dose is a teaching number. Calibrate with a dose test before you trust it.",
    sub: "Every answer follows from three inputs — the PSF, the resist's contrast curve and thickness, and the development — not from the machine. With an illustrative preset, an absolute dose is a teaching number: calibrate with a dose test first." },
  { id: 'dose', text: "The dose here is absolute, in micro coulombs per square centimetre, and it is the dose of Pattern Studio's nominal dose, one hundred. A shape at dose three hundred gets three times this. It is the same number as RESIST in the JEOL tab.",
    sub: "The dose here is absolute (µC/cm²): the dose of Pattern Studio's nominal 100. A shape at dose 300 gets 3× this. It is the same number as RESIST in the JEOL tab." },
  { id: 'clear', text: "Widths are read where the resist is fully cleared, not at D one hundred. A rounded contrast curve still leaves some resist at D one hundred: this preset clears fully only about a quarter higher. The note says so, and the profile shows both lines.",
    sub: "Widths are read where the resist is fully cleared — not at D₁₀₀. A rounded curve still leaves resist at D₁₀₀; this preset clears fully ~27 % higher. The note says so; the profile shows both lines." },
  { id: 'probe', text: "A probe must cross the feature across its narrow side, and reach past both edges into the resist beside it. If an opening runs to the end of the probe, the verdict says so: it may merge with its neighbour, or the probe may simply be too short. A probe laid along a line measures its length, not its width.",
    sub: "A probe must cross the feature across its narrow side and reach past both edges. If an opening runs to the probe's end, the verdict says so — a merge, or a probe that is too short. Along a line, a probe measures its length." },
  { id: 'target', text: "The target width is the drawn width, unless you type another. The dose to size is the dose that gives the target, so a wrong target gives a wrong dose." },
  { id: 'dev', text: "A contrast curve holds only for the development it was measured with. Develop for ninety seconds instead of sixty, and every answer is marked uncertain: the curve was never measured there. A resist from the library is moved by its model instead, and marked accordingly.",
    sub: "A contrast curve holds only for its own development. Develop 90 s instead of 60 s and every answer is marked uncertain. A library resist is moved by its model instead, and marked accordingly." },
  { id: 'corr', text: "As written and without correction can only differ when a correction is in use; until then, the hint says so. And after you correct, the dose is not chosen again: press Best common dose.",
    sub: "'As written' and 'without correction' only differ when a correction is in use — the hint says so. After you correct, the dose is not re-chosen: press 'Best common dose'." },
  { id: 'eta', text: "Calibration from measured widths fixes the clearing dose. The backscatter ratio eta is only pinned down when the features collect different amounts of backscatter. With widths on one dense line alone, the fit says so: eta is not determined.",
    sub: "Calibration from measured widths fixes the clearing dose. η is pinned down only when the features collect different backscatter. With one dense line alone, the fit says: η is not determined." },
  { id: 'eta2', text: "Add the same line measured where it is isolated, and the fit can tell eta apart." },
  { id: 'useeta', text: "Careful with Use eta in the P S F: it replaces your P S F with a double Gaussian. A Monte Carlo or an imported P S F is replaced. And your dose test must have been written the way the pattern is written here, with or without correction.",
    sub: "Careful with 'Use η in the PSF': it replaces your PSF with a double Gaussian — a Monte Carlo or imported PSF is gone. And the dose test must have been written as the pattern is here, with or without correction." },
  { id: 'dev1d', text: "Last: the development is one-dimensional, point by point. No undercut, no lateral dissolution, no collapse of thin walls. A tick can still fall over in the lab. Look at how much resist is left beside the opening.",
    sub: "Last: the development is 1D, point by point — no undercut, no lateral dissolution, no collapse of thin walls. A ✓ can still fall over in the lab: look at the resist left beside the opening." },
  { id: 'outro', text: "Used with these in mind, the tab tells you before the write which features will fail, and why." },
];

const S = `__workbench.app.project.settings.analysis`;
const allDone = `(() => { const s = ${S}; return s && s.probes.length > 0 && __workbench.analysisTab._test.results().size === s.probes.length && [...__workbench.analysisTab._test.results().values()].every((r) => r.R) && document.getElementById('anStatus').textContent === ''; })()`;

export async function run(r) {
  const probeRow = (k) => r.ev(`(() => { const e = document.querySelectorAll('#anProbeList .an-probe')[${k}]; e.id = 'tutP${k}'; const b = e.getBoundingClientRect(); return { x: b.left + 60, y: b.top + b.height / 2 }; })()`);
  r.titleCard('⚠ Warnings, common mistakes and pitfalls<small>Analysis · EBL Workbench tutorial</small>', 2.6);
  await r.idle(2.6);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="analysis"]', null, 1.0); await r.idle(0.5); });
  await r.segment('example', async () => { r.highlight('#anExample', 2.5); await r.clickEl('#anExample', null, 0.8); await r.skipUntil(allDone, '⏩ computing the probes — skipped'); });
  await r.segment('inputs', async () => { await r.scrollTop(0.4); r.highlight('#anInputs', 7); await r.moveTo(await r.at('#anInputs', null, 200, -10), 1.0); await r.moveTo(await r.at('#anInputs', null, 300, 25), 2.0); });
  await r.segment('dose', async () => { await r.ensureVisible('#anDose'); r.highlight('#anDose', 4); await r.moveTo(await r.at('#anDose'), 0.9); await r.idle(1.5); });
  await r.segment('clear', async () => {
    await r.ensureVisible('#anClearNote'); r.highlight('#anClearNote', 3.5); await r.moveTo(await r.at('#anClearNote'), 0.8); await r.idle(1.0);
    await probeRow(0).then((p) => r.moveTo(p, 0.6)); await r.click(); await r.idle(0.4);
    await r.ensureVisible('#anProf'); r.highlight('#anProf', 3); await r.moveTo(await r.at('#anProf', null, 80, -20), 0.8); await r.idle(0.8);
  });
  await r.segment('probe', async () => { await r.ensureVisible('#anMap'); r.highlight('#anMap', 6); await r.moveTo(await r.at('#anMap', null, 30, 0), 1.0); await r.moveTo(await r.at('#anMap', null, 120, 30), 1.6); r.highlight('#anVerdict', 3); await r.ensureVisible('#anVerdict'); await r.moveTo(await r.at('#anVerdict'), 0.8); });
  await r.segment('target', async () => {
    await r.ensureVisible('#anProbeList'); await r.type('#anProbeList .an-target', '60', 0.7);
    await r.ev(`document.querySelector('#anProbeList .an-target').dispatchEvent(new Event('change', { bubbles: true }))`); await r.waitFor(allDone, 30); await r.idle(0.3);
    await r.ensureVisible('#anCd'); r.highlight('#anCd', 3); await r.moveTo(await r.at('#anCd'), 0.8); await r.idle(0.8);
    await r.ensureVisible('#anProbeList'); await r.moveTo(await r.at('#anProbeList .an-target'), 0.5); await r.click();
    await r.ev(`(() => { const e = document.querySelector('#anProbeList .an-target'); e.value = ''; e.dispatchEvent(new Event('change', { bubbles: true })); })()`); await r.waitFor(allDone, 30);
  });
  await r.segment('dev', async () => { await r.type('#anDevT', '90', 0.6); await r.idle(0.4); r.highlight('#anDevNote', 3.5); await r.moveTo(await r.at('#anDevNote'), 0.7); await r.idle(1.0); await r.ensureVisible('#anVerdict'); r.highlight('#anVerdict', 2.5); await r.moveTo(await r.at('#anVerdict'), 0.7); await r.type('#anDevT', '60', 0.5); });
  await r.segment('corr', async () => { await r.ensureVisible('#anUnc'); r.highlight('#anUncHint', 3); await r.moveTo(await r.at('#anUnc'), 0.8); await r.idle(1.2); r.highlight('#anBest', 2.5); await r.moveTo(await r.at('#anBest'), 0.8); });
  await r.segment('eta', async () => {
    const meas = JSON.parse(await r.ev(`JSON.stringify(${S}.probes.slice(0, 3).map((p) => { const R = __workbench.analysisTab._test.results().get(p.id).R, cd = __workbench.analysisTab._test.cdAt; return [600, 700, 800, 950, 1100].map((B) => [B, +cd(R.s, R.profiles.w, B, 380, R.ref, R.others).cd.toFixed(1)]).filter((q) => q[1] > 0); }))`));
    r.state = meas;
    await probeRow(0).then((p) => r.moveTo(p, 0.6)); await r.click(); await r.idle(0.3);
    await r.type('#anMeas', meas[0].map((q) => q.join(', ')).join('\n'), 0.6);
    await r.ev(`document.getElementById('anFitEta').checked = true`);
    await r.clickEl('#anFit', null, 0.6); await r.waitFor(`/D₁₀₀ = /.test(document.getElementById('anFitOut').innerText)`, 30); await r.idle(0.3);
    await r.ensureVisible('#anFitOut'); r.highlight('#anFitOut', 4); await r.moveTo(await r.at('#anFitOut', null, 100, 10), 0.8); await r.idle(1.0);
  });
  await r.segment('eta2', async () => {
    await probeRow(2).then((p) => r.moveTo(p, 0.6)); await r.click(); await r.idle(0.3);
    await r.type('#anMeas', r.state[2].map((q) => q.join(', ')).join('\n'), 0.4);
    await r.clickEl('#anFit', null, 0.6); await r.waitFor(`/is determined/.test(document.getElementById('anFitOut').innerText)`, 30); await r.idle(0.3);
    await r.ensureVisible('#anFitOut'); r.highlight('#anFitOut', 3); await r.moveTo(await r.at('#anFitOut', null, 100, 10), 0.7);
  });
  await r.segment('useeta', async () => { r.highlight('#anUseEta', 4); await r.moveTo(await r.at('#anUseEta'), 0.8); await r.idle(1.5); });
  await r.segment('dev1d', async () => { await r.ensureVisible('#anDevCut'); r.highlight('#anDevCut', 3.5); await r.moveTo(await r.at('#anDevCut'), 0.8); await r.idle(1.0); await r.ensureVisible('#anVerdict'); r.highlight('#anVerdict', 3); await r.moveTo(await r.at('#anVerdict', null, 0, 40), 0.8); });
  await r.segment('outro', async () => { await r.scrollTop(0.6); });
}
