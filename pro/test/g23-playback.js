// Gate G23 (2026-12-10) — Fab Studio playback (Peter: "how do I replay the process recipe step by step? I can't
// find the movie function" → "go ahead, build all three"): the sample after any step (👁 on a card, ◀ ▶, the
// slider, ← →), ▶ Replay, and 🎬 Movie (MP4 that PowerPoint takes: the fragmented MediaRecorder file rewritten
// by mp4fix.js, a port of Screenshooter's — the two must give the same bytes).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { check, section, summary, pageUrl, SIMS_DIR, SRC_ROOT } from './lib.js';
import { launch } from './cdp.js';
import { defragmentMP4 } from '../src/ui/fab/mp4fix.js';

const file = path.join(SIMS_DIR, 'projects', 'SQUID - Al-AlOx-Al junctions, 10855 course project.ebw.json');
const out = path.join(SRC_ROOT, 'test', 'out'); fs.mkdirSync(out, { recursive: true });
const page = await launch({ width: 1600, height: 1100 });
const ev = (e) => page.eval(e);
const F = '__workbench.fabTab', P = 'window.__fabPlay';
const hash = `(() => { const s = ${F}.engine.state; let h = 2166136261 >>> 0; for (const g of s.grid) for (let i = 0; i < g.length; i += 1) { h ^= g[i]; h = Math.imul(h, 16777619) >>> 0; } return h + ':' + s.resistStates.length; })()`;
const waitFlow = async (id) => {
  for (let k = 0; k < 400; k++) {
    if (await ev(`(() => { const T = ${F}, f = T._test.fabStore().flows.find((x) => x.id === ${JSON.stringify(id)}); return T.state.flow.length === f.recipe.steps.length && !/Replaying/.test(document.getElementById('fabStatus').textContent); })()`)) return true;
    await page.sleep(300);
  }
  return false;
};
try {
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1500);
  await ev(`__workbench.openText(${JSON.stringify(fs.readFileSync(file, 'utf8'))}, 'squid.ebw.json')`); await page.sleep(800);
  await ev(`__workbench.app.showTab('fab')`); await page.sleep(500);

  section('The sample after any step (2D cut: every step kept)');
  await ev(`(async () => { await ${F}._test.openFlow('f3'); })()`);
  check('flow f3 replayed', await waitFlow('f3'));
  const M = await ev(`${F}.state.flow.length`);
  const s0 = JSON.parse(await ev(`JSON.stringify(${P}.state())`));
  check('a snapshot after every step (and of the substrate)', s0.stride === 1 && s0.snaps.length === M + 1, `${s0.snaps.length} snapshots, stride ${s0.stride}, ${M} steps`);
  check('the bar shows the whole flow', /The whole flow: \d+ steps/.test(await ev(`document.getElementById('fabPlayLbl').textContent`)) && !(await ev(`${P}.state().viewing`)));
  const hEnd = await ev(hash);
  await ev(`${P}.showAfter(7)`); await page.sleep(300);
  const hA = await ev(hash), v7 = JSON.parse(await ev(`JSON.stringify(${P}.state())`));
  check('showing step 7: the engine holds that state', v7.viewing && v7.viewAt === 7 && hA !== hEnd);
  check('card 7 is marked as shown, card 8 dimmed', await ev(`(() => { const c = (i) => document.querySelector('#fabFlow .fstep[data-i="' + i + '"]'); return c(6).classList.contains('viewing') && c(7).classList.contains('later') && !c(5).classList.contains('later'); })()`));
  check('the label names the step', new RegExp(`After step 7 of ${M}`).test(await ev(`document.getElementById('fabPlayLbl').textContent`)));
  await ev(`${P}.leaveView()`); await page.sleep(200);
  check('back to the end: exactly the end state', (await ev(hash)) === hEnd && !(await ev(`${P}.state().viewing`)));
  await ev(`${P}.dropSnaps()`);
  await ev(`${P}.showAfter(7)`); await page.sleep(200);
  check('step 7 recomputed from the substrate = from its snapshot', (await ev(hash)) === hA);
  await ev(`${P}.leaveView()`); await page.sleep(200);
  check('… and back to the end again', (await ev(hash)) === hEnd);

  section('Buttons, keys, the eye on a card');
  await ev(`document.querySelector('#fabFlow .fstep[data-i="3"] button[data-act="view"]').click()`); await page.sleep(400);
  check('👁 on card 4: the sample after step 4', (await ev(`${P}.state().viewAt`)) === 4);
  await page.key?.('ArrowLeft');
  if (!page.key) await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))`);
  await page.sleep(400);
  check('← one step back', (await ev(`${P}.state().viewAt`)) === 3);
  await ev(`document.getElementById('fabPlayNext').click()`); await page.sleep(400);
  check('▶ one step forward', (await ev(`${P}.state().viewAt`)) === 4);
  await ev(`document.getElementById('fabPlayFirst').click()`); await page.sleep(400);
  check('⏮ the substrate', (await ev(`${P}.state().viewAt`)) === 0 && await ev(`document.querySelector('#fabFlow .fstep[data-i="-1"]').classList.contains('viewing')`));
  // a step run while step 4 is shown goes to the end of the flow
  await ev(`${P}.showAfter(4)`); await page.sleep(300);
  await ev(`(() => { const s = document.getElementById('fabStep'); s.value = 'descum'; s.dispatchEvent(new Event('change')); })()`);
  await ev(`(async () => { await ${F}._test.runStep(); })()`); await page.sleep(500);
  const after = JSON.parse(await ev(`JSON.stringify({ n: ${F}.state.flow.length, last: ${F}.state.flow[${F}.state.flow.length - 1].type, viewing: ${P}.state().viewing })`));
  check('Run step while a step is shown: added at the end, the whole flow shown', after.n === M + 1 && after.last === 'descum' && !after.viewing, JSON.stringify(after));
  await ev(`document.getElementById('fabUndo').click()`); await page.sleep(1500);
  check('Undo takes it off again', (await ev(`${F}.state.flow.length`)) === M && (await ev(hash)) === hEnd);

  section('▶ Replay');
  await ev(`(() => { const s = document.getElementById('fabPlaySpeed'); s.value = '0.5'; })()`);
  await ev(`document.getElementById('fabPlayGo').click()`);
  const seen = new Set();
  for (let k = 0; k < 120; k++) {
    await page.sleep(250);
    const s = JSON.parse(await ev(`JSON.stringify(${P}.state())`));
    if (s.viewing) seen.add(s.viewAt);
    if (k > 4 && !s.viewing && (await ev(`document.getElementById('fabPlayGo').textContent`)) === '▶ Replay') break;
  }
  check('Replay walks the flow from the substrate and stops at the end', seen.has(0) && seen.size >= M - 2 && !(await ev(`${P}.state().viewing`)) && (await ev(hash)) === hEnd, `${seen.size} states seen of ${M + 1}`);

  section('🎬 Movie');
  await ev(`(() => { window.__blobs = []; const o = URL.createObjectURL; URL.createObjectURL = (b) => { window.__blobs.push(b); return o.call(URL, b); }; HTMLAnchorElement.prototype.click = function () {}; })()`);
  const t0 = Date.now();
  await ev(`${P}.exportMovie()`);
  const mv = JSON.parse(await ev(`(async () => {
    const b = window.__blobs.filter((x) => /video/.test(x.type)).pop(); if (!b) return JSON.stringify({ none: true });
    const u = new Uint8Array(await b.arrayBuffer()), top = [];
    for (let i = 0; i + 8 <= u.length;) { const n = (u[i] << 24 | u[i + 1] << 16 | u[i + 2] << 8 | u[i + 3]) >>> 0, t = String.fromCharCode(...u.slice(i + 4, i + 8)); top.push(t); if (n < 8) break; i += n; }
    const url = URL.createObjectURL(b), v = document.createElement('video'); v.muted = true; v.src = url;
    const meta = await new Promise((r) => { v.onloadedmetadata = () => r({ d: v.duration, w: v.videoWidth, h: v.videoHeight }); v.onerror = () => r({ err: v.error && v.error.code }); setTimeout(() => r({ timeout: true }), 8000); });
    let b64 = ''; for (let i = 0; i < u.length; i += 32768) b64 += String.fromCharCode(...u.subarray(i, i + 32768));
    return JSON.stringify({ type: b.type, size: u.length, top, meta, b64: btoa(b64) });
  })()`));
  const tm = (Date.now() - t0) / 1000;
  if (mv.b64) fs.writeFileSync(path.join(out, 'g23-movie.' + (mv.type.includes('mp4') ? 'mp4' : 'webm')), Buffer.from(mv.b64, 'base64'));
  const want = (M + 1) * 0.5;
  check('a movie is made: MP4, one moov before the mdat, no fragments (PowerPoint takes this form)', mv.type === 'video/mp4' && mv.top[0] === 'ftyp' && mv.top[1] === 'moov' && mv.top.includes('mdat') && !mv.top.includes('moof'), `${mv.type}, ${(mv.size / 1e6).toFixed(2)} MB, boxes ${mv.top.join(' ')}, made in ${tm.toFixed(0)} s`);
  check('it plays: 1920 × 1080, one frame set per step (0.5 s each)', mv.meta && mv.meta.w === 1920 && mv.meta.h === 1080 && Math.abs(mv.meta.d - want) < 0.25 * want, `${JSON.stringify(mv.meta)} (wanted ≈ ${want} s)`);
  check('after filming: the whole flow again', !(await ev(`${P}.state().viewing`)) && (await ev(hash)) === hEnd && (await ev(`document.getElementById('fabMovie').textContent`)) === '🎬 Movie');

  section('mp4fix.js = Screenshooter\'s mp4fix (same bytes)');
  const frag = JSON.parse(await ev(`(async () => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d'), s = c.captureStream(0), t = s.getVideoTracks()[0];
    const m = ['video/mp4;codecs=avc1.42E01E', 'video/mp4'].find((x) => MediaRecorder.isTypeSupported(x)); if (!m) return JSON.stringify({ none: true });
    const r = new MediaRecorder(s, { mimeType: m }), parts = []; r.ondataavailable = (e) => parts.push(e.data); const done = new Promise((q) => { r.onstop = q; });
    r.start(200);
    for (let f = 0; f < 30; f++) { g.fillStyle = 'hsl(' + f * 12 + ',70%,50%)'; g.fillRect(0, 0, 320, 180); t.requestFrame(); await new Promise((q) => setTimeout(q, 40)); }
    r.stop(); await done; const u = new Uint8Array(await new Blob(parts).arrayBuffer());
    let b = ''; for (let i = 0; i < u.length; i += 32768) b += String.fromCharCode(...u.subarray(i, i + 32768));
    return JSON.stringify({ b64: btoa(b) });
  })()`));
  const shooter = path.resolve(SIMS_DIR, '..', 'Screenshooter', 'app', 'mp4fix.js');
  if (frag.b64 && fs.existsSync(shooter)) {
    const raw = Buffer.from(frag.b64, 'base64');
    const mine = Buffer.from(defragmentMP4(new Uint8Array(raw)));
    const theirs = createRequire(import.meta.url)(shooter).defragment(raw);
    check('the same input gives byte-identical output', mine.equals(theirs) && raw.includes(Buffer.from('moof')) && !mine.includes(Buffer.from('moof')), `${raw.length} → ${mine.length} bytes (Screenshooter ${theirs.length})`);
  } else check('the comparison ran (needs Screenshooter beside the Workbench, and MP4 recording)', false, frag.none ? 'no MP4 recording' : shooter);

  section('A 3D block: snapshots every k-th step, the rest recomputed');
  await ev(`(async () => { await ${F}._test.openFlow('f4'); })()`);
  check('flow f4 (3D) replayed', await waitFlow('f4'));
  const s3 = JSON.parse(await ev(`JSON.stringify(${P}.state())`)), h3 = await ev(hash);
  check('fewer snapshots than steps, within the budget', s3.stride > 1 && s3.snaps.length < 26 && s3.snaps.every((k) => k % s3.stride === 0), `stride ${s3.stride}, ${s3.snaps.length} snapshots`);
  const odd = s3.snaps.includes(9) ? 11 : 9;
  await ev(`${P}.showAfter(${odd})`); await page.sleep(300);
  const hOdd = await ev(hash);
  await ev(`${P}.leaveView()`); await ev(`${P}.dropSnaps()`);
  await ev(`${P}.showAfter(${odd})`); await page.sleep(300);
  check(`step ${odd} (between snapshots) = recomputed from the substrate`, (await ev(hash)) === hOdd && (await ev(`${P}.state().viewAt`)) === odd);
  await ev(`${P}.leaveView()`); await page.sleep(200);
  check('back to the end of the 3D flow', (await ev(hash)) === h3);
  check('no console errors', page.consoleErrors.length === 0, page.consoleErrors.slice(0, 3).join(' | '));
} catch (e) {
  check('browser run completed', false, String(e && e.stack || e));
} finally { await page.close(); }
process.exitCode = summary('G23 Fab Studio playback: step through, replay, movie') ? 1 : 0;
