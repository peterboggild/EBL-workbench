// Gate G10B — the Analysis tab in the browser (built file), through the real buttons, mouse and
// keyboard: the proximity example and its probes, the process window before and after a fractured
// correction, a probe drawn on the map, dose to size, a kept PSF compared, a calibration from typed
// widths, the hand-over to the JEOL tab, CSV, and the settings in the project file.
import { pageUrl, check, section, summary, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';
import { existsSync } from 'node:fs';
import path from 'node:path';

const HTML = path.join(SIMS_DIR, 'EBL Workbench.html');
if (!existsSync(HTML)) { console.error('build first: node build.js'); process.exit(1); }
const page = await launch({ width: 1600, height: 1300 });
const ev = (e) => page.eval(e);
const txt = (id) => ev(`document.getElementById('${id}').innerText`);
const waitFor = async (expr, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(`!!(${expr})`)) return true; await page.sleep(150); } return false; };
const S = `__workbench.app.project.settings.analysis`;
const allDone = `(() => { const s = ${S}; return s && s.probes.length > 0 && __workbench.analysisTab._test.results().size === s.probes.length && [...__workbench.analysisTab._test.results().values()].every((r) => r.R) && document.getElementById('anStatus').textContent === ''; })()`;
const numbers = (sc) => ev(`JSON.stringify(${S}.probes.map((p) => { const s = ${S}, P = __workbench.analysisTab._test.probeNumbers(p, s, __workbench.analysisTab._test.threshold(), s.baseDose ?? 100); const q = P && P.per['${sc}']; return q ? { name: p.name, toSize: q.win.toSize, lo: q.win.lo, hi: q.win.hi } : null; }))`).then(JSON.parse);
const setVal = (id, v) => ev(`(() => { const e = document.getElementById('${id}'); e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })()`);

try {
  await page.goto(pageUrl('?fresh=1'));
  await ev(`window.confirm = () => true; window.__blobs = []; const o = URL.createObjectURL; URL.createObjectURL = (b) => { window.__blobs.push(b); return o(b); }`);

  section('The proximity example');
  await page.clickEl('#tabs button[data-tab="analysis"]');
  check('the tab explains itself (no "not built yet")', /Will it print\?/.test(await txt('tab-analysis')) && !/Not built yet/.test(await txt('tab-analysis')));
  await page.clickEl('#anExample');
  check('the example opens and its features are probed', await waitFor(allDone, 60000));
  const names = JSON.parse(await ev(`JSON.stringify(${S}.probes.map((p) => p.name))`));
  check('one probe per feature and surroundings: dense, sparse, isolated, beside a large shape', ['dense', 'sparse', 'isolated', 'beside a large shape'].every((w) => names.some((n) => n.includes('50 nm, ' + w))), names.join(' | '));
  check('the explanation is open', !(await ev(`document.getElementById('anExplain').hidden`)));
  const un = await numbers('w');
  const by = (w) => un.find((q) => q.name.includes('50 nm, ' + w));
  check('without correction the dense line needs far less dose than the isolated one', by('dense').toSize < 0.7 * by('isolated').toSize, `${by('dense').toSize.toFixed(0)} vs ${by('isolated').toSize.toFixed(0)} µC/cm²`);
  check('the tab starts at a dose that prints (inside the shared window)', await ev(`${S}.baseDose > 0`) && /one dose prints all 5/.test(await txt('anWinText')), (await txt('anWinText')).split('\n')[0]);
  await setVal('anTol', 5);
  check('at ±5 % no single dose prints them all', await waitFor(`/no single dose prints all/.test(document.getElementById('anWinText').innerText)`));
  await setVal('anTol', 10);

  section('Correct, and compare');
  await page.clickEl('#tabs button[data-tab="exposure"]');
  await ev(`document.getElementById('exPcMethod').value = 'frac'; document.getElementById('exPcMethod').dispatchEvent(new Event('change', { bubbles: true }))`);
  await page.clickEl('#exFrRun');
  check('fractured correction finishes', await waitFor(`!document.getElementById('exFrApply').disabled`, 240000));
  await page.clickEl('#exFrApply');
  await page.clickEl('#tabs button[data-tab="analysis"]');
  check('as written and without correction side by side', await waitFor(`${allDone} && /as written/.test(document.getElementById('anTable').innerText) && /without correction/.test(document.getElementById('anTable').innerText)`, 60000));
  const co = await numbers('w');
  const spread = (a) => { const v = a.filter((q) => q.name.includes('50 nm')).map((q) => q.toSize); return Math.max(...v) / Math.min(...v) - 1; };
  check('corrected, the four 50 nm lines print to size at nearly one dose', spread(co) < 0.03, `spread ${(100 * spread(co)).toFixed(1)} % (uncorrected ${(100 * spread(un)).toFixed(0)} %)`);
  const wt = await txt('anWinText');
  const lat = (label) => { const m = new RegExp(`${label}: one dose prints all 5 — [\\d.]+–[\\d.]+ µC/cm² \\(latitude (\\d+) %\\)`).exec(wt); return m ? +m[1] : 0; };
  check('the shared window opens from a sliver to tens of %', lat('as written') > 30 && lat('without correction') < 5, wt.replace(/\n/g, ' | '));
  await page.clickEl('#anBest');
  const best = await ev(`${S}.baseDose`);
  check('"Best common dose" picks the middle of the shared window', /as written: one dose prints all 5/.test(await txt('anWinText')) && best > 800 && best < 1600, `${best} µC/cm²`);

  section('Probes by hand');
  const n0 = await ev(`${S}.probes.length`);
  await page.clickEl('#anDraw');
  const r = await page.rect('#anMap');
  await page.drag(r.x + r.w * 0.30, r.y + r.h * 0.5, r.x + r.w * 0.36, r.y + r.h * 0.5, { steps: 10 });
  check('a probe drawn with the mouse', await waitFor(`${S}.probes.length === ${n0 + 1}`), `${await ev(`${S}.probes.length`)} probes`);
  await page.clickEl('#anFromEx');
  check('… and one from the Exposure cut-line', await waitFor(`${S}.probes.length === ${n0 + 2} && /Exposure cut-line/.test(${S}.probes[${n0 + 1}].name)`));
  await ev(`document.querySelectorAll('#anProbeList [data-del]')[${n0 + 1}].click()`);
  await ev(`document.querySelectorAll('#anProbeList [data-del]')[${n0}].click()`);
  check('removed again with ×', await waitFor(`${S}.probes.length === ${n0}`));
  await ev(`document.querySelector('#anProbeList .an-probe').click()`);
  await page.clickEl('#anToSize');
  const sel0 = await ev(`(() => { const s = ${S}, p = s.probes[0]; return __workbench.analysisTab._test.probeNumbers(p, s, __workbench.analysisTab._test.threshold(), s.baseDose).per.w.win.toSize; })()`);
  check('"Dose to size" sets the dose to the selected probe\'s', Math.abs((await ev(`${S}.baseDose`)) / sel0 - 1) < 1e-3, `${await ev(`${S}.baseDose`)} vs ${sel0.toFixed(1)}`);
  await page.clickEl('#anDoseTargets [data-dose-target]');
  check('"Use in JEOL 9500" sets RESIST there', Math.abs((await ev(`__workbench.app.project.settings.jeol.baseDose`)) / sel0 - 1) < 1e-3);

  section('Calibration from typed widths');
  // widths "measured" on the dense and the isolated line: the model's own, at D₁₀₀ = 380 and the PSF in use
  const meas = JSON.parse(await ev(`JSON.stringify(${S}.probes.slice(0, 4).map((p) => { const R = __workbench.analysisTab._test.results().get(p.id).R, cd = __workbench.analysisTab._test.cdAt; return [600, 700, 800, 950, 1100].map((B) => [B, +cd(R.s, R.profiles.w, B, 380, R.ref, R.others).cd.toFixed(2)]).filter((q) => q[1] > 0); }))`));
  for (const k of [0, 2]) {
    await ev(`document.querySelectorAll('#anProbeList .an-probe')[${k}].click()`);
    await setVal('anMeas', meas[k].map((q) => q.join(', ')).join('\n'));
  }
  check('typed widths are kept per probe', await ev(`Object.keys(${S}.measured).length === 2`));
  await setVal('anFitEta', ''); await ev(`document.getElementById('anFitEta').checked = true`);
  await page.clickEl('#anFit');
  check('the fit gets the clearing dose back (η as in the PSF, and determined)', await waitFor(`/D₁₀₀ = /.test(document.getElementById('anFitOut').innerText)`, 60000) && Math.abs((await ev(`__workbench.analysisTab._test.fit().Dclear`)) / 380 - 1) < 0.01 && /η = 0\.(69|70|71)/.test(await txt('anFitOut')) && /η is determined/.test(await txt('anFitOut')), (await txt('anFitOut')).replace(/\n/g, ' | '));
  await page.clickEl('#anUseD100');
  check('"Use D₁₀₀" sets the D₁₀₀ whose (rounded) curve clears fully at 380', Math.abs((await ev(`__workbench.analysisTab._test.threshold()`)) / 380 - 1) < 0.01, `D₁₀₀ ${await ev(`${S}.D100`)}, fully cleared at ${(await ev(`__workbench.analysisTab._test.threshold()`)).toFixed(1)}`);

  section('Inputs, development and the verdict');
  check('the tab says it is only as good as its inputs, and lists them', /Only as good as its inputs/.test(await txt('anInputs')) && /PSF:/.test(await txt('anInputs')) && /Development: MIBK:IPA 1:3, 60 s, 21 °C — as the curve was measured/.test(await txt('anInputs')), (await txt('anInputs')).split('\n').slice(-1)[0]);
  check('a verdict for the selected probe, with its facts', /Prints|Does not print/.test(await txt('anVerdict')) && /Bottom width/.test(await txt('anVerdict')));
  check('the rounded preset curve is read where it is fully cleared', /fully cleared only from/.test(await txt('anClearNote')), await txt('anClearNote'));
  await setVal('anDevT', 90);
  check('developing 90 s instead of 60 s: a warning beside it, in the inputs line, and in the verdict', await waitFor(`/90 s instead of 60 s/.test(document.getElementById('anDevNote').innerText) && /⚠ curve measured for/.test(document.getElementById('anInputs').innerText)`) && /calibration: uncertain/.test(await txt('anVerdict')), (await txt('anDevNote')).slice(0, 100));
  await setVal('anCalT', 90);
  check('a curve measured for 90 s (typed in): as calibrated again', await waitFor(`/as the curve was measured/.test(document.getElementById('anInputs').innerText)`));
  await setVal('anThick', 50);
  check('the thickness reaches the developed cross-section', await waitFor(`/of 50 nm/.test(document.getElementById('anVerdict').innerText)`), (await txt('anVerdict')).match(/Resist beside it[^\n]*/)?.[0]);

  section('Fab Studio: the develop step knows its curve\'s calibration');
  await page.clickEl('#tabs button[data-tab="fab"]');
  await setVal('fabSource', 'free');
  await page.clickEl('#fabBuild'); await page.sleep(300);
  await setVal('fabStep', 'spinresist');
  await setVal('fpPreset', 'PMMA');
  check('the spin step shows the curve\'s calibration (preset: MIBK:IPA, 60 s, 21 °C)', (await ev(`document.getElementById('fpCalDev').value`)) === 'MIBK_IPA' && +(await ev(`document.getElementById('fpDevT').value`)) === 60 && +(await ev(`document.getElementById('fpCalT').value`)) === 21);
  await ev(`__workbench.fabTab._test.runStep()`); await page.sleep(300);
  await setVal('fabStep', 'expose'); await setVal('fpSource', 'pattern'); await setVal('fpDose', 600);
  await ev(`__workbench.fabTab._test.runStep()`); await page.sleep(300);
  await setVal('fabStep', 'develop');
  check('a new develop step starts at the calibration, and says so', +(await ev(`document.getElementById('fpTime').value`)) === 60 && /As calibrated/.test(await txt('fpDevHint')), await txt('fpDevHint'));
  await setVal('fpTime', 120);
  check('120 s: the form warns before it runs', /120 s instead of 60 s/.test(await txt('fpDevHint')));
  await ev(`__workbench.fabTab._test.runStep()`); await page.sleep(400);
  check('the step runs, and its result and its card in the flow say "outside the calibration"', /⚠ Outside the contrast curve's calibration/.test(await txt('fabStatus')) && /outside the contrast curve's calibration/.test(await ev(`document.getElementById('fabFlow').innerText`)), (await txt('fabStatus')).slice(0, 90));
  await page.clickEl('#tabs button[data-tab="analysis"]');

  section('A kept PSF, CSV, the project file');
  await page.clickEl('#tabs button[data-tab="psf"]');
  await page.clickEl('#psfKeep');
  await page.clickEl('#tabs button[data-tab="analysis"]');
  const tKeep = Date.now();
  check('a PSF kept in the PSF tab becomes a third scenario', await waitFor(`${allDone} && /PSF: /.test(document.getElementById('anTable').innerText)`, 60000) && console.log(`    (third scenario after ${((Date.now() - tKeep) / 1000).toFixed(1)} s)`) === undefined,
    await ev(`(document.getElementById('anTable').innerText || '').replace(/\\s+/g, ' ').slice(0, 400) + ' | status: ' + JSON.stringify(document.getElementById('anStatus').textContent) + ' | results: ' + __workbench.analysisTab._test.results().size + ' all R: ' + [...__workbench.analysisTab._test.results().values()].every((r) => r.R)`));
  const nb = await ev(`window.__blobs.length`);
  await page.clickEl('#anCsv');
  check('CSV exported', await waitFor(`window.__blobs.length === ${nb + 1}`));
  const csv = await ev(`window.__blobs[${nb}].text()`);
  check('the CSV has a row per probe and scenario', csv.split('\n').filter((l) => /^"/.test(l)).length === 5 * 3 && /dose_to_size/.test(csv), `${csv.split('\n').length} lines`);
  const saved = JSON.parse(await ev(`__workbench.saveText()`));
  check('the probes, resist, development and measurements travel with the project file', saved.settings.analysis.probes.length === 5 && Object.keys(saved.settings.analysis.measured).length === 2 && saved.settings.analysis.D100 > 250 && saved.settings.analysis.dev.timeS === 90 && saved.settings.analysis.thickNm === 50);
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | '));
} catch (e) {
  check('browser run completed', false, e.stack || e.message);
} finally { await page.close(); }
process.exit(summary('G10B analysis browser') ? 1 : 0);
