// Gate G11B — the Resists tab in the browser (built file), and the library in the Analysis tab:
// the nine resists, the regime badge following the conditions (calibrated → inside the window →
// extrapolated → unsupported), the curve chart, a measured curve added through the dialog (which then
// calibrates its conditions, in this browser and in the project), export as a pack, import of a pack,
// and the hand-over to Analysis — whose banner, development note and verdict carry the regime.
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
const setVal = (id, v) => ev(`(() => { const e = document.getElementById('${id}'); e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
const badge = () => ev(`document.querySelector('#rsPred .rs-badge').className + ' | ' + document.querySelector('#rsPred .rs-badge').innerText`);

try {
  await page.goto(pageUrl('?fresh=1'));
  await ev(`window.confirm = () => true; window.alert = (m) => { window.__alerts = (window.__alerts || []).concat(m); }; window.__blobs = []; const o = URL.createObjectURL; URL.createObjectURL = (b) => { window.__blobs.push(b); return o(b); }; localStorage.removeItem('ebw-resists-my-pack-v1')`);

  section('The library');
  check('a Resists tab after PSF, general (not machine-coloured)', await ev(`(() => { const b = [...document.querySelectorAll('#tabs button[data-tab]')].map((x) => x.dataset.tab); return b.indexOf('resists') === b.indexOf('psf') + 1 && !document.querySelector('#tabs button[data-tab="resists"]').classList.contains('machine'); })()`));
  await page.clickEl('#tabs button[data-tab="resists"]');
  check('nine resists, positive and negative, all marked DTU', await ev(`document.querySelectorAll('#rsList .rs-item').length === 9 && document.querySelectorAll('#rsList .rs-dtu').length === 9`));
  await ev(`[...document.querySelectorAll('#rsList .rs-item')].find((x) => x.innerText.startsWith('Medusa')).click()`);
  check('Medusa 82: a PEB field among the conditions; 150 °C is calibrated by DTU’s curve', await waitFor(`!!document.getElementById('rsX_pebC')`) && (await setVal('rsX_pebC', 150), await waitFor(`/rs-ok/.test(document.querySelector('#rsPred .rs-badge').className) && /peb150/.test(document.getElementById('rsPred').innerText)`)));
  await page.clickEl('#rsReset');
  await ev(`[...document.querySelectorAll('#rsList .rs-item')].find((x) => x.innerText.startsWith('AR-P 6200')).click()`);
  const t0 = await txt('tab-resists');
  check('CSAR first: summary, process window, laws with sources, datasets, advice, sources', ['AR-P 6200', 'Process window', 'Acceleration voltage', 'Development time', 'Developer temperature', 'dtu-100kV-188nm', 'AR 600-546', 'LabAdviser'].every((w) => t0.includes(w)));
  check('at the reference (100 kV, 188 nm, AR 600-546 60 s): calibrated, from DTU\'s curve', /rs-ok/.test(await badge()) && /dtu-100kV-188nm/.test(await txt('rsPred')), (await badge()));
  await setVal('rsKV', 50);
  check('50 kV: inside the process window, from the model', await waitFor(`/rs-win/.test(document.querySelector('#rsPred .rs-badge').className)`));
  await setVal('rsC', 5);
  check('5 °C: EXTRAPOLATED, with the excursion named', await waitFor(`/rs-ext/.test(document.querySelector('#rsPred .rs-badge').className)`) && /5 °C is outside/.test(await txt('rsPred')));
  await page.clickEl('#rsReset');
  check('"Reference" returns to calibrated', await waitFor(`/rs-ok/.test(document.querySelector('#rsPred .rs-badge').className)`));
  check('the contrast-curve chart is drawn', await ev(`(() => { const c = document.getElementById('rsChart'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0) n++; return n > 2000; })()`));
  for (const [name, pat] of [['HSQ', /hotter development needs MORE dose/], ['PMMA', /no DTU dose data/i], ['ZEP 520A', /no longer buys/]]) {
    const kind = name === 'ZEP 520A' ? /literature \(Georgia Tech/ : /best guess/;
    await ev(`[...document.querySelectorAll('#rsList .rs-item')].find((x) => x.innerText.startsWith('${name}')).click()`);
    check(`${name}: its own page (${pat.source.slice(0, 30)}…), ${name === 'ZEP 520A' ? 'anchored on the literature' : 'a best guess'}`, pat.test(await txt('tab-resists')) && kind.test(await txt('rsModel')));
  }
  await ev(`[...document.querySelectorAll('#rsList .rs-item')].find((x) => x.innerText.startsWith('HSQ')).click()`);
  await ev(`(() => { const s = document.getElementById('rsDev'); s.innerHTML += '<option value="WATER">water</option>'; })()`);
  await setVal('rsDev', 'WATER');
  check('a developer the library does not know: UNSUPPORTED', await waitFor(`/rs-bad/.test(document.querySelector('#rsPred .rs-badge').className)`));
  await page.clickEl('#rsReset');

  section('Adding a measured curve');
  await ev(`[...document.querySelectorAll('#rsList .rs-item')].find((x) => x.innerText.startsWith('AR-P 6200')).click()`);
  await setVal('rsTh', 300);
  await page.clickEl('#rsAdd');
  check('the dialog opens with the conditions filled in', await waitFor(`document.getElementById('adTh') && document.getElementById('adTh').value === '300'`));
  await ev(`document.getElementById('adPts').value = '150, 300\\n200, 290\\n250, 230\\n300, 150\\n350, 60\\n400, 5\\n450, 0'; document.getElementById('adWho').value = 'gate';`);
  await ev(`document.getElementById('adFit').click()`);
  check('Fit gives D₁₀₀ and γ', /D₁₀₀ [\d.]+ µC\/cm², γ/.test(await txt('adOut')), await txt('adOut'));
  await ev(`document.querySelector('#modal [data-primary]').click()`);
  check('saved: the conditions are now calibrated by the user\'s curve', await waitFor(`/rs-ok/.test(document.querySelector('#rsPred .rs-badge').className) && /measured curve CSAR-/.test(document.getElementById('rsPred').innerText)`));
  check('kept in this browser and with the project', await ev(`JSON.parse(localStorage.getItem('ebw-resists-my-pack-v1')).resists[0].datasets.length === 1 && __workbench.app.project.settings.resistPacks.length === 1`));
  await ev(`window.__blobs = []`);
  await page.clickEl('#rsExport');
  const exported = await waitFor(`window.__blobs.length === 1`) ? JSON.parse(await ev(`window.__blobs[0].text()`)) : null;
  check('exported as a resist pack', exported?.format === 'ebw-resist-pack' && exported.resists[0].datasets[0].provenance.who === 'gate');
  // an incomplete pack is refused
  await ev(`window.__alerts = []`);
  await ev(`(() => { const inp = document.getElementById('fileInput'); inp.click = () => {}; })()`);
  await page.clickEl('#rsImport');
  const send = await page.eval(`(async () => { const inp = document.getElementById('fileInput'); const f = new File([${JSON.stringify(JSON.stringify({ format: 'ebw-resist-pack', resists: [{ id: 'CSAR', datasets: [{ id: 'x', quality: 'measured', conditions: { kV: 100 }, fit: { D100: 100, gamma: 3 }, provenance: { who: 'x' } }] }] }))}], 'bad.json'); const dt = new DataTransfer(); dt.items.add(f); inp.files = dt.files; inp.onchange(); return true; })()`);
  check('a pack whose curve lacks its conditions is refused, saying why', send && await waitFor(`(window.__alerts || []).some((m) => /missing condition/.test(m))`));

  section('Use in Analysis');
  await ev(`[...document.querySelectorAll('#rsList .rs-item')].find((x) => x.innerText.startsWith('AR-P 6200')).click()`);
  await page.clickEl('#rsReset');
  await page.clickEl('#rsToAnalysis');
  await page.clickEl('#tabs button[data-tab="analysis"]');
  check('Analysis takes the library resist', await waitFor(`document.getElementById('anResist').value === 'lib:CSAR'`));
  check('the banner says where the curve comes from, and its regime (calibrated)', /from the resist library/.test(await txt('anInputs')) && await ev(`!!document.querySelector('#anInputs .an-reg-ok')`), (await txt('anInputs')).replace(/\n/g, ' | '));
  check('the "curve measured with" row gives way to the library (it knows)', await ev(`document.getElementById('anCalBox').hidden`));
  check('the development list is the resist\'s developers', await ev(`[...document.getElementById('anDevDev').options].map((o) => o.value).includes('AR600_548') && ![...document.getElementById('anDevDev').options].map((o) => o.value).includes('MIBK_IPA_13')`));
  const D1 = +(await ev(`document.getElementById('anD100').value`));
  check('D₁₀₀ is the library\'s (DTU: ≈ 270 µC/cm² at 188 nm)', D1 > 250 && D1 < 290, `${D1}`);
  await setVal('anDevC', 5);
  check('developing at 5 °C: extrapolated, in the banner and the development note', await waitFor(`!!document.querySelector('#anInputs .an-reg-ext') && /EXTRAPOLATED/.test(document.getElementById('anDevNote').innerText)`));
  check('and the curve moved: more dose when colder', +(await ev(`document.getElementById('anD100').value`)) > D1 * 1.3);
  await setVal('anDevC', 21); await setVal('anDevT', 90);
  check('90 s at 21 °C: inside the process window, less dose', await waitFor(`!!document.querySelector('#anInputs .an-reg-win')`) && +(await ev(`document.getElementById('anD100').value`)) < D1);
  await setVal('anResist', 'lib:HSQ');
  check('HSQ from the library: a best guess, with its uncertainty', await waitFor(`/HSQ/.test(document.getElementById('anInputs').innerText) && /analytical best guess/.test(document.getElementById('anInputs').innerText)`) && /±\d+ %/.test(await txt('anInputs')));
  await setVal('anResist', 'PMMA');
  check('an illustrative preset still works the old way', await waitFor(`!document.getElementById('anCalBox').hidden && /preset values/.test(document.getElementById('anInputs').innerText)`));
  await setVal('anResist', 'lib:CSAR');
  await ev(`document.getElementById('anToLib').click()`);
  check('"Open in Resists" goes to the resist at these conditions', await waitFor(`__workbench.app.tab === 'resists' && /AR-P 6200/.test(document.getElementById('rsHead').innerText)`));

  section('Use in Fab Studio');
  await ev(`[...document.querySelectorAll('#rsList .rs-item')].find((x) => x.innerText.startsWith('ZEP')).click()`);
  await page.clickEl('#rsReset'); await setVal('rsT', 60);
  check('Fab Studio starts in Learning (a new project)', await ev(`__workbench.app.project.settings.fabLevel === undefined && document.querySelector('#fabLevel button.on').dataset.level === 'learning'`));
  await page.clickEl('#rsToFab');
  await page.clickEl('#tabs button[data-tab="fab"]');
  await page.sleep(300);
  await setVal('fabStep', 'spinresist');
  check('the next spin step opens with ZEP and the library\'s curve for those conditions', await waitFor(`document.getElementById('fpPreset').value === 'ZEP' && !!document.getElementById('fpFromLib')`) && /inside the process window|calibrated/.test(await txt('fpFromLib')), await txt('fpFromLib').catch(() => ''));
  check('ZEP is a Fab material with its own name', await ev(`[...document.getElementById('fpPreset').options].some((o) => o.value === 'HSQ') && [...document.getElementById('fpPreset').options].some((o) => o.value === 'ARN7520')`));
  check('the hand-over waits for the spin step to run (rebuilding the form does not lose it)', await ev(`!!__workbench.app.project.settings.fabResist`));
  await setVal('fabStep', 'expose'); await setVal('fabStep', 'spinresist');
  check('shown again, the spin step still opens with the handed-over resist', await waitFor(`document.getElementById('fpPreset').value === 'ZEP' && !!document.getElementById('fpFromLib')`));
  check('the hand-over switched Fab Studio to Advanced: a curve submenu with that resist\'s curves', await ev(`__workbench.app.project.settings.fabLevel === 'advanced' && !!document.getElementById('fpCurveSel') && document.getElementById('fpCurveSel').querySelectorAll('optgroup').length >= 1`));
  await setVal('fpPreset', 'CSAR');
  check('Advanced CSAR: DTU\'s measured curve first, its film and development filled in', await ev(`document.getElementById('fpCurveSel').value === 'dtu-100kV-188nm' && document.getElementById('fpRThick').value === '188' && document.getElementById('fpCalDev').value === 'AR600_546' && document.getElementById('fpCalTh').value === '188'`));
  check('matching film and voltage: ✓', /match the curve/.test(await txt('fpCurveNote')));
  await setVal('fpRThick', 400);
  check('another film thickness: a warning, and how the develop step will move the curve', await waitFor(`!!document.getElementById('fpCurveWarn')`) && /400 nm film instead of 188 nm/.test(await txt('fpCurveNote')) && /moves the curve/.test(await txt('fpCurveNote')), await txt('fpCurveNote'));
  await ev(`document.querySelector('#fabLevel button[data-level="learning"]').click()`);
  check('Learning: the studio\'s teaching resists, no curve submenu', await waitFor(`!document.getElementById('fpCurveSel') && [...document.getElementById('fpPreset').options].some((o) => o.value === 'MEDUSA') && ![...document.getElementById('fpPreset').options].some((o) => o.value === 'HSQ')`));

  await page.clickEl('#tabs button[data-tab="resists"]');

  section('Saved with the project');
  const snap = JSON.parse(await ev(`__workbench.saveText()`));
  const st = snap.settings || snap.project?.settings || {};
  check('the analysis resist, the packs and the tab state travel in the project file', st.analysis?.resist === 'lib:CSAR' && st.resistPacks?.length === 1 && st.resistsTab?.selected === 'ZEP', Object.keys(st).join(','));
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | '));
} catch (e) {
  check('browser run completed', false, e.stack || e.message);
} finally { await page.close(); }
process.exit(summary('G11B resists browser') ? 1 : 0);
