// Analysis — the process window: each feature's dose window, the common window, before and after a
// fractured proximity correction; best common dose; hand-over to the JEOL tab.
export const segments = [
  { id: 'intro', text: "A pattern prints when one dose prints every feature within tolerance. The process window shows whether such a dose exists." },
  { id: 'win', text: "Each bar is one feature's dose window: the doses that keep its width within ten percent of the target. Where all bars overlap is the common process window. Without correction, the four lines barely overlap: their windows sit at very different doses.",
    sub: "Each bar is one feature's dose window — the doses that keep its width within ±10 %. Where all overlap is the common window. Uncorrected, the four lines barely overlap." },
  { id: 'tol', text: "Ask for five percent instead, and there is no common dose at all: no single dose prints them all." },
  { id: 'corr', text: "That is what proximity correction is for. In the Exposure tab, run the fractured correction, edges, corners and interior, and use it as writing data.",
    sub: "That is what proximity correction is for: in the Exposure tab, run the fractured correction (edges, corners, interior) and use it as writing data." },
  { id: 'compare', text: "Back in the Analysis, every probe now has two columns: as written, with the correction, and without it, for comparison. The windows line up: the common window opens from almost nothing to tens of percent.",
    sub: "Back in Analysis: two columns per probe — as written (corrected) and without correction. The windows line up: the common window opens from almost nothing to tens of percent." },
  { id: 'best', text: "The dose is not chosen again after a correction. Press Best common dose: it moves to the middle of the shared window." },
  { id: 'jeol', text: "Use in J E O L tab sends this dose to the machine module as RESIST, the absolute dose at which the nominal is written.",
    sub: "'Use in JEOL tab' sends this dose to the machine module as RESIST — the absolute dose at which the nominal is written." },
  { id: 'outro', text: "These doses rest on the P S F and the contrast curve. The next tutorial calibrates them against a real dose test.",
    sub: "These doses rest on the PSF and the contrast curve. The next tutorial calibrates them against a real dose test." },
];

const S = `__workbench.app.project.settings.analysis`;
const allDone = `(() => { const s = ${S}; return s && s.probes.length > 0 && __workbench.analysisTab._test.results().size === s.probes.length && [...__workbench.analysisTab._test.results().values()].every((r) => r.R) && document.getElementById('anStatus').textContent === ''; })()`;

export async function run(r) {
  r.titleCard('One dose for everything: the process window<small>Analysis · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="analysis"]', null, 1.0); await r.clickEl('#anExample', null, 0.8); await r.skipUntil(allDone, '⏩ computing the probes — skipped'); });
  await r.segment('win', async () => { await r.ensureVisible('#anWin'); r.highlight('#anWin', 7); await r.moveTo(await r.at('#anWin', null, 0, 0), 0.9); await r.moveTo(await r.at('#anWin', null, 140, 20), 1.6); r.highlight('#anWinText', 3); await r.moveTo(await r.at('#anWinText'), 0.9); });
  await r.segment('tol', async () => { await r.type('#anTol', '5', 0.6); await r.idle(0.4); await r.ensureVisible('#anWinText'); r.highlight('#anWinText', 3); await r.moveTo(await r.at('#anWinText'), 0.8); await r.idle(1.0); await r.type('#anTol', '10', 0.5); });
  await r.segment('corr', async () => {
    await r.clickEl('#tabs button[data-tab="exposure"]', null, 0.9); await r.idle(0.4);
    await r.choose('#exPcMethod', 'frac', 'Fractured — edges, corners, interior'); await r.clickEl('#exFrRun', null, 0.7);
    await r.skipUntil(`!document.getElementById('exFrApply').disabled`, '⏩ correcting — a few minutes, skipped');
    await r.clickEl('#exFrApply', null, 0.7); await r.idle(0.5); r.highlight('#exFrStatus', 2); await r.moveTo(await r.at('#exFrStatus'), 0.6);
  });
  await r.segment('compare', async () => {
    await r.clickEl('#tabs button[data-tab="analysis"]', null, 0.9);
    await r.skipUntil(`${allDone} && /as written/.test(document.getElementById('anTable').innerText)`, '⏩ recomputing the probes — skipped');
    await r.ensureVisible('#anTable'); r.highlight('#anTable', 3.5); await r.moveTo(await r.at('#anTable', null, 160, 0), 0.9); await r.idle(0.8);
    await r.ensureVisible('#anWin'); r.highlight('#anWin', 4); await r.moveTo(await r.at('#anWin', null, 100, 0), 0.9); await r.idle(0.8); r.highlight('#anWinText', 2.5); await r.moveTo(await r.at('#anWinText'), 0.7);
  });
  await r.segment('best', async () => { await r.clickEl('#anBest', null, 0.8); await r.idle(0.6); r.highlight('#anDose', 2.5); await r.moveTo(await r.at('#anDose'), 0.7); await r.ensureVisible('#anWin'); r.highlight('#anWin', 2.5); await r.moveTo(await r.at('#anWin'), 0.7); });
  await r.segment('jeol', async () => { await r.clickEl('#anToJeol', null, 0.8); await r.idle(0.8); await r.clickEl('#tabs button[data-tab="jeol"]', null, 0.8); await r.idle(0.5); r.highlight('#jlBase', 2.5); await r.moveTo(await r.at('#jlBase'), 0.8); });
  await r.segment('outro', async () => { await r.clickEl('#tabs button[data-tab="analysis"]', null, 0.9); await r.idle(0.4); });
}
