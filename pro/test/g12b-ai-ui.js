// Gate G12B — the AI assistant in the page, end to end, with a stand-in model (window.__ebwAiMock):
// opening it, Settings (provider, model, key; the key never in a project file), a request → a
// suggestion on the map → Accept → one undo step; refining; Discard; the automatic repair of an answer
// the engine rejects; a question back; changing the selection; Spec run by hand without any AI; real
// text outlines. Screenshots in test/out/g12b-*.png (look at them).
import { pageUrl, check, section, summary, SIMS_DIR, SRC_ROOT } from './lib.js';
import { launch } from './cdp.js';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const HTML = path.join(SIMS_DIR, 'EBL Workbench.html');
if (!existsSync(HTML)) { console.error('build first: node build.js'); process.exit(1); }
const OUT = path.join(SRC_ROOT, 'test', 'out'); mkdirSync(OUT, { recursive: true });
const W = +(process.env.EBW_W || 1600), H = +(process.env.EBW_H || 1000);
const page = await launch({ width: W, height: H });
const ev = (e) => page.eval(e);
const J = async (e) => JSON.parse(await ev(`JSON.stringify(${e})`));
const shot = (n) => page.screenshot(path.join(OUT, `g12b-${n}${W !== 1600 ? '-' + W : ''}.png`));
// the stand-in model: answers from a queue, records every request
const mock = (answers) => ev(`(() => { window.__aiCalls = []; const q = ${JSON.stringify(answers)}; window.__ebwAiMock = async (r) => { window.__aiCalls.push(r); await new Promise((s) => setTimeout(s, 150)); const a = q.length > 1 ? q.shift() : q[0]; return { text: typeof a === 'string' ? a : JSON.stringify(a), usage: { input: 3000, output: 400 } }; }; return true; })()`);
const ask = async (text) => { await ev(`(() => { const t = document.getElementById('aiPrompt'); t.value = ${JSON.stringify(text)}; t.focus(); })()`); await page.key('Enter', { modifiers: 2 }); for (let k = 0; k < 60 && await ev(`!!__workbench.assistant.state.busy`); k++) await page.sleep(100); await page.sleep(150); };
const nShapes = () => ev(`__workbench.app.project.library.cells[__workbench.app.project.library.top].shapes.length + __workbench.app.project.library.cells[__workbench.app.project.library.top].refs.length`);
const lastMsg = () => ev(`(() => { const m = [...document.querySelectorAll('#aiLog .msg')].pop(); return m ? m.className + ' | ' + m.innerText : ''; })()`);

const HEX = { reply: 'Hexagons 400 nm flat to flat, 300 nm gaps, in a 20 × 10 µm rectangle.', question: '', ops: [{ op: 'add', pattern: { element: { shape: 'hexagon', flat_to_flat_um: 0.4 }, lattice: { type: 'hexagonal', gap_um: 0.3 }, region: { type: 'rect', width_um: 20, height_um: 10 } } }] };
const HEX2 = JSON.parse(JSON.stringify(HEX)); HEX2.ops[0].pattern.lattice.gap_um = 0.15; HEX2.reply = 'Same, gap 150 nm.';

try {
  await page.goto(pageUrl('?fresh=1'));
  await ev(`window.confirm = () => true; localStorage.removeItem('ebw-ai-settings-v1'); localStorage.removeItem('ebw-ai-keys-v1'); sessionStorage.clear()`);
  await ev(`document.getElementById('btnNew').click()`); await page.sleep(300);
  await ev(`__workbench.editor.setView({ s: 40, ox: -20000, oy: 12000 })`);

  section('Opening it');
  check('the ✦ AI assistant button is in the Pattern Studio toolbar', await ev(`!!document.getElementById('btnAi') && document.getElementById('btnAi').getBoundingClientRect().width > 0`));
  await page.clickEl('#btnAi'); await page.sleep(150);
  check('it opens a panel above the map, with the prompt focused', await ev(`document.getElementById('aiPanel').classList.contains('show') && document.activeElement.id === 'aiPrompt'`));
  check('nothing selected: the mode is New pattern; Change selection is greyed', await ev(`document.querySelector('#aiPanel .aimode .on').dataset.m === 'new' && document.getElementById('aiModeMod').disabled`));
  check('examples to click, for a first try', (await ev(`document.querySelectorAll('#aiEx button').length`)) >= 4);
  check('no key: a note says where to put one', await ev(`document.getElementById('aiNoKey').style.display !== 'none'`));
  const mapTop0 = await ev(`document.getElementById('layoutCanvas').getBoundingClientRect().bottom`);
  check('the map shrinks to make room (still inside the window)', mapTop0 <= H + 1, `${mapTop0} px`);
  await shot('open');
  // Generate with no key opens Settings
  await ask('a hexagon');
  check('Generate without a key opens Settings', await ev(`document.getElementById('modalBack').classList.contains('show') && document.querySelector('#modal h2').textContent === 'Settings'`));

  section('Settings');
  check('three providers: Claude, OpenAI, Mistral', (await ev(`[...document.querySelectorAll('#setProv .prov')].map((l) => l.textContent).join('|')`)).match(/Claude.*OpenAI.*Mistral/) !== null);
  check('Claude Opus 5.5 is the default model', (await ev(`document.getElementById('setModel').value`)) === 'claude-opus-5-5');
  check('a model can be typed in (Other model id…)', await ev(`[...document.getElementById('setModel').options].some((o) => o.value === '__other')`));
  await ev(`(() => { const k = document.getElementById('setKey'); k.value = 'sk-ant-TEST-KEY-123'; k.dispatchEvent(new Event('input')); })()`);
  check('the key field hides the key', await ev(`document.getElementById('setKey').type === 'password'`));
  await shot('settings');
  await ev(`(() => { const r = [...document.querySelectorAll('#setProv input')].find((i) => i.value === 'mistral'); r.click(); })()`);
  check('switching provider shows that provider\'s models and an empty key', (await ev(`document.getElementById('setModel').value`)) === 'mistral-medium-3-5' && (await ev(`document.getElementById('setKey').value`)) === '');
  await ev(`(() => { const r = [...document.querySelectorAll('#setProv input')].find((i) => i.value === 'anthropic'); r.click(); })()`);
  check('…and back: the Claude key is still there', (await ev(`document.getElementById('setKey').value`)) === 'sk-ant-TEST-KEY-123');
  await ev(`document.querySelector('#modal button[data-primary]').click()`); await page.sleep(100);
  check('Save: the panel names the model, the no-key note goes', (await ev(`document.getElementById('aiModel').textContent`)).includes('Claude Opus 5.5') && await ev(`document.getElementById('aiNoKey').style.display === 'none'`));
  check('the key is remembered in this browser', (await ev(`localStorage.getItem('ebw-ai-keys-v1') || ''`)).includes('sk-ant-TEST-KEY-123'));
  check('the key is NOT in the project file', !(await ev(`__workbench.saveText()`)).includes('sk-ant-TEST'));

  section('A request → a suggestion → Accept → Undo');
  await mock([HEX]);
  const before = await nShapes();
  await ask('400 nm hexagons, 300 nm gap, in a 20 by 10 µm box');
  const call = await J(`(() => { const c = window.__aiCalls[0]; return { provider: c.provider, model: c.model, key: c.key, sys: c.system.length, user: c.messages[0].content }; })()`);
  check('the model gets the request with the context (mode, layers, dose, view)', /Request: 400 nm hexagons/.test(call.user) && /NEW PATTERN/.test(call.user) && /Active layer: 1\/0/.test(call.user) && /Nominal dose: 100/.test(call.user) && /The user's view/.test(call.user));
  check('…sent to the provider and model chosen, with the key', call.provider === 'anthropic' && call.model === 'claude-opus-5-5' && call.key === 'sk-ant-TEST-KEY-123');
  check('a suggestion is on show: the banner, and the result card with Accept', await ev(`document.getElementById('aiBanner').classList.contains('show') && !!document.querySelector('#aiLog [data-act=accept]')`));
  check('the card reports what was made (count, layer, feature, gap)', /\d+ new objects · layer 1\/0 · 100 µC\/cm² · smallest feature 400 nm · gap 300 nm/.test(await lastMsg()), await lastMsg());
  check('…and the cost', /\$0\.0\d+/.test(await lastMsg()));
  check('nothing is applied yet (the project still has what it had)', (await nShapes()) === before);
  check('the map shows the suggestion (the editor draws the suggested layout)', (await ev(`__workbench.editor._test.shapes().length`)) > 100);
  check('editing is paused: the toolbars are greyed', await ev(`getComputedStyle(document.getElementById('btnDelete')).pointerEvents === 'none' && document.getElementById('tab-layout').classList.contains('ai-preview')`));
  await shot('suggestion');
  const cv = await J(`(() => { const b = document.getElementById('layoutCanvas').getBoundingClientRect(); return { x: b.left + b.width * 0.2, y: b.top + b.height * 0.8 }; })()`);
  await page.click(cv.x, cv.y);
  check('a click on the map says to accept or discard first (and draws nothing)', /Accept.*Discard/.test(await ev(`document.getElementById('toast').textContent`)));
  await ev(`document.getElementById('layoutCanvas').focus()`); await page.key('Enter');
  await page.sleep(150);
  const after = await nShapes();
  check('Enter accepts: the hexagons are in the project', after > 100, `${after}`);
  check('…selected, editing back, banner gone', (await ev(`__workbench.editor._test.selectedShapes().length`)) === after && !(await ev(`document.getElementById('tab-layout').classList.contains('ai-preview')`)) && !(await ev(`document.getElementById('aiBanner').classList.contains('show')`)));
  await ev(`document.getElementById('btnUndo').click()`); await page.sleep(100);
  check('after Accept the mode is New pattern, though the new shapes are selected (user test)', (await ev(`document.querySelector('#aiPanel .aimode .on').dataset.m`)) === 'new');
  check('one Undo removes the whole suggestion', (await nShapes()) === before);

  section('Refining, then Discard');
  await mock([HEX, HEX2]);
  await ask('hexagons, 400 nm, 300 nm gap, 20 × 10 µm');
  await ask('smaller gap, 150 nm');
  const ref = await J(`(() => { const c = window.__aiCalls[1]; return { n: c.messages.length, roles: c.messages.map((m) => m.role).join(','), last: c.messages[c.messages.length - 1].content }; })()`);
  check('a refinement is sent with the conversation (request, answer, refinement)', ref.n === 3 && ref.roles === 'user,assistant,user' && /Refinement of the request: smaller gap/.test(ref.last), JSON.stringify(ref));
  check('…and the new suggestion replaces the old (gap 150 nm)', /gap 150 nm/.test(await lastMsg()), await lastMsg());
  check('the earlier card loses Accept/Discard (user test: Accept there applied the newer one)', (await ev(`document.querySelectorAll('#aiLog [data-act=accept]').length`)) === 1 && /Replaced by the version below/.test(await ev(`document.getElementById('aiLog').innerText`)));
  await page.key('Escape');
  await page.sleep(100);
  check('Esc discards: the layout is as it was, editing back', (await nShapes()) === before && !(await ev(`document.getElementById('tab-layout').classList.contains('ai-preview')`)));
  check('…and the card says so', /Discarded/.test(await ev(`document.getElementById('aiLog').innerText`)));
  await ev(`__workbench.assistant.startOver()`);

  section('A long conversation stays inside the window');
  await mock([HEX, HEX2, HEX, HEX2, HEX]);
  for (const t of ['one', 'two', 'three', 'four', 'five']) await ask(t);
  const geo = await J(`(() => { const a = document.getElementById('aiPanel').getBoundingClientRect(), m = document.getElementById('canvasWrap').getBoundingClientRect(), last = [...document.querySelectorAll('#aiLog .msg')].pop().getBoundingClientRect(), log = document.getElementById('aiLog').getBoundingClientRect(); return { panel: a.bottom, map: m.bottom, lastBottom: last.bottom, logBottom: log.bottom, logTop: log.top }; })()`);
  check('after five requests the panel still ends with the map (the log scrolls; user test: it ran 600 px off-screen)', Math.abs(geo.panel - geo.map) < 2, JSON.stringify(geo));
  check('…and the newest card is in view', geo.lastBottom <= geo.logBottom + 2 && geo.lastBottom > geo.logTop);
  await page.key('Escape'); await ev(`__workbench.assistant.startOver()`);

  section('An answer the engine rejects is repaired before you see it');
  await mock([{ reply: 'blobs', ops: [{ op: 'add', pattern: { element: { shape: 'blob', size_um: 1 } } }] }, HEX]);
  await ask('some hexagons');
  const calls = await J(`window.__aiCalls.map((c) => c.messages[c.messages.length - 1].content)`);
  check('the engine\'s complaint goes back to the model once', calls.length === 2 && /rejected that/.test(calls[1]) && /blob/.test(calls[1]));
  check('…and only the repaired result is shown', /Hexagons 400 nm/.test(await lastMsg()) && (await ev(`document.querySelectorAll('#aiLog .msg.err').length`)) === 0);
  await page.key('Escape'); await ev(`__workbench.assistant.startOver()`);

  section('A question back');
  await mock([{ reply: '', question: 'How large should the region be?', ops: [] }]);
  await ask('fill an area with dots');
  check('a question is shown as a question; nothing is suggested', /How large should the region be/.test(await lastMsg()) && /\bask\b/.test(await lastMsg()) && !(await ev(`document.getElementById('aiBanner').classList.contains('show')`)));
  check('…readable: the question card is as wide as the panel (user test: it was a 22 px column)', (await ev(`document.querySelector('#aiLog .msg.ask').getBoundingClientRect().width`)) > 200);
  check('the prompt invites the answer (refine)', /Refine/.test(await ev(`document.getElementById('aiPrompt').placeholder`)));
  await ev(`__workbench.assistant.startOver()`);

  section('Changing the selection');
  await ev(`__workbench.assistant.close()`);
  await page.clickEl('#toolRect');
  const p0 = await J(`(() => { const b = document.getElementById('layoutCanvas').getBoundingClientRect(); return { x: b.left + 300, y: b.top + 200 }; })()`);
  await page.drag(p0.x, p0.y, p0.x + 100, p0.y + 50);
  await page.clickEl('#toolSelect');
  const rect = await J(`__workbench.editor._test.selectedShapes()[0]`);
  await page.clickEl('#btnAi'); await page.sleep(120);
  check('with a shape selected, the panel opens in Change selection (1)', (await ev(`document.querySelector('#aiPanel .aimode .on').textContent`)) === 'Change selection (1)');
  check('…with examples for changes', /Shrink by 10 nm/.test(await ev(`document.getElementById('aiEx').innerText`)));
  await mock([{ reply: 'Shrunk by 10 nm on every side.', ops: [{ op: 'resize', bias_um: -0.01 }] }]);
  await ask('shrink it by 10 nm');
  const sent = await ev(`window.__aiCalls[0].messages[0].content`);
  check('the model is told the mode and what is selected', /CHANGE THE SELECTION/.test(sent) && /rectangle 4 × 2 µm/.test(sent), sent.split('\n').filter((l) => /Selection|rectangle/.test(l)).join(' / '));
  check('the card says one object changed', /1 object changed/.test(await lastMsg()), await lastMsg());
  await ev(`document.querySelector('#aiLog [data-act=accept]').click()`); await page.sleep(100);
  const r2 = await J(`__workbench.app.project.library.cells.TOP.shapes.find((s) => s.id === ${JSON.stringify(rect.id)})`);
  check('Accept: the rectangle is 20 nm narrower and lower', r2 && r2.hw === rect.hw - 10 && r2.hh === rect.hh - 10, `${rect.hw}→${r2?.hw}`);

  section('Holed shapes: a boolean inside the element');
  await ev(`__workbench.assistant.startOver()`); await ev(`document.getElementById('btnUnselect').click()`);
  await mock([{ reply: 'A 10 × 10 array of 2 µm hexagons with 1 µm holes, 1 µm gaps.', ops: [{ op: 'add', pattern: { element: { shape: 'hexagon', flat_to_flat_um: 2, subtract: [{ shape: 'circle', diameter_um: 1 }] }, lattice: { type: 'square', gap_um: 1 }, region: { type: 'array', nx: 10, ny: 10 }, position: { x_um: 0, y_um: 0 } } }] }]);
  await ask('a 10 × 10 array of 2 µm hexagons, each with a 1 µm round hole, 1 µm gaps');
  check('the card reports 100 holed hexagons, wall 500 nm', /100 new objects/.test(await lastMsg()) && /smallest feature 500 nm/.test(await lastMsg()) && /gap 1 µm/.test(await lastMsg()), await lastMsg());
  await ev(`__workbench.editor.fitView()`); await page.sleep(200); await shot('holed');
  await page.key('Enter'); await page.sleep(150);
  const hx = await J(`(() => { const L = __workbench.app.project.library, r = L.cells.TOP.refs.find((x) => x.cols === 10); return r && { cols: r.cols, rows: r.rows, pieces: L.cells[r.cell].shapes.length }; })()`);
  check('accepted: one 10 × 10 array whose cell holds the holed hexagon', hx && hx.cols === 10 && hx.rows === 10 && hx.pieces >= 2, JSON.stringify(hx));
  await page.clickEl('#btnUndo');

  section('Spec by hand, no AI, and text');
  await ev(`window.__ebwAiMock = null`);
  await ev(`__workbench.assistant.startOver(); document.getElementById('aiSpecBox').open = true`); await page.sleep(100);
  check('opening Spec keeps the panel head in view (it once scrolled the panel itself)', await ev(`document.getElementById('aiPanel').scrollTop === 0 && document.querySelector('#aiPanel .aihead').getBoundingClientRect().top >= document.getElementById('aiPanel').getBoundingClientRect().top`));
  check('Spec opens with an example to edit (user test: it was empty)', /hexagon/.test(await ev(`document.getElementById('aiSpec').value`)));
  await ev(`(() => { document.getElementById('aiSpec').value = '{ not json'; document.getElementById('aiRunSpec').click(); })()`);
  check('invalid spec: the message says the spec is not valid JSON', /The spec is not valid JSON/.test(await lastMsg()), await lastMsg());
  await ev(`(() => { document.getElementById('aiSpec').value = JSON.stringify({ ops: [{ op: 'add', pattern: { element: { shape: 'circle', diameter_um: 0.4 }, lattice: { type: 'hexagonal', gap_um: 0.3 }, region: { type: 'text', text: 'DTU', height_um: 20, center_um: [0, 0] } } }] }); document.getElementById('aiRunSpec').click(); })()`);
  await page.sleep(300);
  check('Run spec builds the operations without any model', await ev(`document.getElementById('aiBanner').classList.contains('show')`), await lastMsg());
  const dots = await ev(`(() => { const L = __workbench.editor._test; const c = __workbench.editor.state; return 0; })()`);
  void dots;
  check('dots fill the letters of DTU (text outlines from the browser\'s font)', /\d[\d,]{2,} new objects/.test(await lastMsg()), await lastMsg());
  await ev(`__workbench.editor.fitView()`); await page.sleep(200);
  await shot('text');
  await page.key('Escape');
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.join(' | '));
} catch (e) {
  check('browser run completed', false, e.stack || e.message);
} finally { await page.close(); }
process.exitCode = summary('G12B AI assistant in the page') ? 1 : 0;
