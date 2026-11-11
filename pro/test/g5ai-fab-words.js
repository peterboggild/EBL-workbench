// Gate G5AI — Fab Studio: a process written in words, with a stand-in model (window.__ebwAiMock). The
// steps must get the same parameters the step form gives a hand-made step (resist presets), be
// simulated as a new flow (Keep keeps it, Discard removes it and returns to the flow before) or
// appended to the flow on screen (Discard replays it as it was); unknown names go back to the model
// once; loose names ("MIBK:IPA 1:3", "gold") are understood. Screenshot test/out/g5ai-*.png.
import { pageUrl, check, section, summary, SIMS_DIR, SRC_ROOT } from './lib.js';
import { launch } from './cdp.js';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const HTML = path.join(SIMS_DIR, 'EBL Workbench.html');
if (!existsSync(HTML)) { console.error('build first: node build.js'); process.exit(1); }
const OUT = path.join(SRC_ROOT, 'test', 'out'); mkdirSync(OUT, { recursive: true });
const page = await launch({ width: 1600, height: 1000 });
const ev = (e) => page.eval(e);
const J = async (e) => JSON.parse(await ev(`JSON.stringify(${e})`));
const mock = (answers) => ev(`(() => { window.__aiCalls = []; const q = ${JSON.stringify(answers)}; window.__ebwAiMock = async (r) => { window.__aiCalls.push(r); await new Promise((s) => setTimeout(s, 100)); const a = q.length > 1 ? q.shift() : q[0]; return { text: JSON.stringify(a), usage: { input: 2500, output: 300 } }; }; return true; })()`);
const write = async (text) => { await ev(`(() => { const t = document.getElementById('fabAiPrompt'); t.value = ${JSON.stringify(text)}; })()`); await ev(`document.getElementById('fabAiGo').click()`); for (let k = 0; k < 150 && (await ev(`!!__workbench.fabAi.state.busy`)); k++) await page.sleep(100); await page.sleep(300); };
const fabState = () => J(`(() => { const f = __workbench.app.project.fab; const t = __workbench.fabTab; return { flows: f.flows.map((x) => x.name), active: f.flows.find((x) => x.id === f.active)?.name, steps: t.state.flow.map((s) => ({ type: s.type, ok: s.ok !== false, params: s.params })) }; })()`);
const card = () => ev(`document.querySelector('#fabAiOut .card')?.innerText || ''`);

const LIFTOFF = { reply: 'PMMA lift-off of Cr/Au.', name: 'PMMA lift-off Cr/Au', steps: [
  { type: 'spinresist', resist: 'PMMA 950K', thickness_nm: 100 },
  { type: 'expose', source: 'pattern', pattern: 'grating', dose: 500, pitch_nm: 300, duty_percent: 50 },
  { type: 'develop', resist: 'PMMA', developer: 'MIBK:IPA 1:3', time_s: 60 },
  { type: 'descum', time_s: 10 },
  { type: 'deposit', material: 'chromium', thickness_nm: 5 },
  { type: 'deposit', material: 'gold', thickness_nm: 50, method: 'evaporation' },
  { type: 'liftoff' }] };

try {
  await page.goto(pageUrl('?fresh=1'));
  await ev(`window.confirm = () => true`);
  await ev(`document.getElementById('btnNew').click()`); await page.sleep(300);
  await ev(`document.querySelector('#tabs [data-tab=fab]').click()`); await page.sleep(400);
  await ev(`document.getElementById('fabBuild').click()`); await page.sleep(300);

  section('The panel');
  check('"✦ Describe a process in words" sits at the top of the flow column, folded', await ev(`!!document.getElementById('fabAi') && !document.getElementById('fabAi').classList.contains('open') && document.querySelector('#tab-fab .flowcol').firstElementChild.id === 'fabAi'`));
  await ev(`document.getElementById('fabAiToggle').click()`); await page.sleep(100);
  check('a click opens it, with the text box focused and examples', await ev(`document.getElementById('fabAi').classList.contains('open') && document.activeElement.id === 'fabAiPrompt' && document.querySelectorAll('#fabAiEx button').length >= 4`));

  section('A new flow from words');
  const before = await fabState();
  await mock([LIFTOFF]);
  await write('PMMA lift-off of 5 nm Cr and 50 nm Au');
  let s = await fabState();
  const ctx = await ev(`window.__aiCalls[0].messages[0].content`);
  check('the model is told the sample, the substrate and the names it may use', /Request: PMMA lift-off/.test(ctx) && /A NEW flow/.test(ctx) && /Substrate: Si/.test(ctx) && /MIBK_IPA = MIBK:IPA 1:3/.test(ctx) && /PMMA = PMMA/.test(ctx));
  check('a new flow appears beside the old one, and is on screen', s.flows.length === before.flows.length + 1 && s.active === 'PMMA lift-off Cr/Au', JSON.stringify(s.flows));
  check('all seven steps ran', s.steps.length === 7 && s.steps.every((x) => x.ok), s.steps.map((x) => x.type + (x.ok ? '' : '✗')).join(' '));
  const spin = s.steps[0].params, dev = s.steps[2].params, dep = s.steps[5].params;
  check('the spin step got the PMMA preset (γ 7, D₁₀₀ 450) and the 100 nm asked for', spin.resist === 'PMMA' && spin.contrast === 7 && spin.D100 === 450 && spin.thickness === 100, JSON.stringify({ r: spin.resist, g: spin.contrast, d: spin.D100, t: spin.thickness }));
  check('"MIBK:IPA 1:3" is the developer MIBK_IPA, 60 s', dev.developer === 'MIBK_IPA' && dev.devTime === 60);
  check('"gold" is Au, "evaporation" is directional', dep.material === 'AU' && dep.method === 'directional' && s.steps[4].params.material === 'CR');
  check('the card lists the steps with Keep and Discard', /Spin 100 nm PMMA/.test(await card()) && /Lift-off/.test(await card()) && await ev(`!!document.querySelector('#fabAiOut [data-act=keep]')`));
  await page.screenshot(path.join(OUT, 'g5ai-flow.png'));
  await ev(`document.querySelector('#fabAiOut [data-act=keep]').click()`); await page.sleep(200);
  s = await fabState();
  check('Keep: the flow stays, named', s.active === 'PMMA lift-off Cr/Au' && !(await ev(`__workbench.fabTab.words.previewing()`)) && /Kept as the flow/.test(await card()));
  check('…and saved with the project', (await ev(`__workbench.saveText()`)).includes('PMMA lift-off Cr/Au'));

  section('Discard');
  const kept = await fabState();
  await mock([{ ...LIFTOFF, name: 'Second try' }]);
  await write('the same again');
  check('a second request makes another new flow', (await fabState()).flows.length === kept.flows.length + 1);
  await ev(`document.querySelector('#fabAiOut [data-act=discard]').click()`); await page.sleep(400);
  s = await fabState();
  check('Discard removes it and returns to the flow before', s.flows.length === kept.flows.length && s.active === kept.active && s.steps.length === 7, JSON.stringify({ n: s.flows.length, a: s.active }));

  section('Adding to the flow on screen');
  await ev(`document.querySelector('#fabAi .modes [data-m=append]').click()`);
  await mock([{ reply: 'A thin SiO₂ cap.', steps: [{ type: 'deposit', material: 'SiO2', thickness_nm: 20, method: 'conformal' }] }]);
  await write('then a 20 nm conformal oxide cap');
  check('the request says CONTINUE and gives the flow so far', /CONTINUE the existing flow/.test(await ev(`window.__aiCalls[0].messages[0].content`)) && /1\. Spin 100 nm PMMA/.test(await ev(`window.__aiCalls[0].messages[0].content`)));
  s = await fabState();
  check('the step is appended (8 steps) in the same flow', s.steps.length === 8 && s.steps[7].params.material === 'SIO2' && s.flows.length === kept.flows.length);
  await ev(`document.querySelector('#fabAiOut [data-act=discard]').click()`); await page.sleep(400);
  check('Discard: the flow is as it was (7 steps)', (await fabState()).steps.length === 7);

  section('Repair and questions');
  await ev(`document.querySelector('#fabAi .modes [data-m=new]').click()`);
  await mock([{ reply: 'x', steps: [{ type: 'spinresist', resist: 'FOO-9000' }] }, { reply: 'CSAR then.', name: 'CSAR test', steps: [{ type: 'spinresist', resist: 'CSAR', thickness_nm: 80 }, { type: 'expose', pattern: 'dots', dose: 300 }, { type: 'develop', resist: 'CSAR' }] }]);
  await write('spin FOO-9000');
  const calls = await J(`window.__aiCalls.map((c) => c.messages[c.messages.length - 1].content)`);
  check('an unknown resist goes back to the model, with the list of resists', calls.length === 2 && /FOO-9000/.test(calls[1]) && /CSAR/.test(calls[1]));
  check('…and the corrected flow runs', (await fabState()).active === 'CSAR test' && (await fabState()).steps.every((x) => x.ok));
  await ev(`document.querySelector('#fabAiOut [data-act=discard]').click()`); await page.sleep(300);
  await mock([{ reply: '', question: 'Which metal should be deposited?', steps: [] }]);
  await write('a lift-off');
  check('a question is shown as a question, nothing is simulated', /Which metal/.test(await card()) && !(await ev(`__workbench.fabTab.words.previewing()`)));
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | '));
} catch (e) {
  check('browser run completed', false, e.stack || e.message);
} finally { await page.close(); }
process.exitCode = summary('G5AI Fab process in words') ? 1 : 0;
