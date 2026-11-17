// Gate G8 (2026-10-02) — the tutorial menus in the built file: a green T beside each module's
// tab, its menu lists that module's tutorials (plus the all-module ones), a tutorial whose video is
// in tutorial/videos/ can be played and one that is missing is greyed out; the player opens over
// the main field, plays, and closes with ✕, with Esc and by clicking outside.
import { pageUrl } from './lib.js';
import { check, section, summary, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TUTORIALS, tutorialsFor, setModuleTutorials } from '../src/ui/tutorials.js';
import JEOL from '../modules/jeol9500/module.js';
setModuleTutorials(JEOL.tutorials.map((t) => ({ ...t, title: `${JEOL.label} · ${t.title}`, module: 'modules' })));   // as the page's module host does

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'out');
mkdirSync(OUT, { recursive: true });
const HTML = path.join(SIMS_DIR, 'EBL Workbench.html');
const VIDEOS = path.join(SIMS_DIR, 'tutorial', 'videos');
const have = (t) => existsSync(path.join(VIDEOS, t.id + '.mp4'));
const page = await launch({ width: 1600, height: 1000 });
const ev = (e) => page.eval(e);
const waitFor = async (c, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(`!!(${c})`)) return true; await page.sleep(100); } return false; };
try {
  await page.goto(pageUrl('?fresh=1'));
  section('A green T beside each module');
  const ts = await ev(`[...document.querySelectorAll('#tabs .tut-t')].map(t => t.dataset.module + ':' + getComputedStyle(t).backgroundColor + ':' + t.textContent)`);
  check('a T button beside every module tab', JSON.stringify(ts.map((s) => s.split(':')[0])) === '["layout","psf","resists","exposure","fab","analysis","modules"]', ts.join(' '));
  check('each module lists its Warnings video first, with a warning sign', ['layout', 'psf', 'resists', 'exposure', 'fab', 'analysis', 'modules'].every((m) => tutorialsFor(m)[0].warn && /^(JEOL 9500 · )?Warnings/.test(tutorialsFor(m)[0].title)));
  check('each is a green circle with a white T', ts.every((s) => /rgb\(22, 163, 74\)/.test(s) && s.endsWith(':T')), ts[0]);

  for (const m of ['layout', 'psf', 'exposure', 'fab']) {
    section(`Menu: ${m}`);
    await page.clickEl(`#tabs .tut-t[data-module="${m}"]`);
    await waitFor(`document.getElementById('tutMenu') && [...document.querySelectorAll('#tutMenu .tm-i')].every(b => b.dataset.ok)`);
    const items = await ev(`[...document.querySelectorAll('#tutMenu .tm-i')].map(b => ({ id: b.dataset.id, off: b.disabled }))`);
    const want = tutorialsFor(m);
    check('lists the module\'s tutorials and the all-module ones, in catalogue order', JSON.stringify(items.map((i) => i.id)) === JSON.stringify(want.map((t) => t.id)), items.map((i) => i.id).join(', '));
    const wrong = items.filter((i) => i.off === have(TUTORIALS.find((t) => t.id === i.id)));
    check('recorded videos are enabled, missing ones greyed out', wrong.length === 0, `${items.filter((i) => !i.off).length} playable, ${items.filter((i) => i.off).length} greyed${wrong.length ? ' — wrong: ' + wrong.map((w) => w.id).join(', ') : ''}`);
    await page.key('Escape'); await page.sleep(100);
  }

  section('Player');
  const first = TUTORIALS.find(have);
  if (!first) check('at least one recorded video to play', false, 'none in tutorial/videos');
  else {
    const mod = first.module === '*' ? 'layout' : first.module;
    await page.clickEl(`#tabs .tut-t[data-module="${mod}"]`);
    await waitFor(`document.querySelector('#tutMenu .tm-i[data-id="${first.id}"]')?.dataset.ok === '1'`);
    await page.clickEl(`#tutMenu .tm-i[data-id="${first.id}"]`);
    const ok = await waitFor(`(() => { const v = document.querySelector('#tutPlayer video'); return v && v.readyState >= 1 && v.duration > 10; })()`);
    const p = await ev(`(() => { const v = document.querySelector('#tutPlayer video'), w = document.querySelector('#tutPlayer .tp-win').getBoundingClientRect(), main = document.querySelector('main').getBoundingClientRect(); return { dur: v.duration, w: w.width, title: document.querySelector('#tutPlayer .tp-t').textContent, inMain: w.top >= main.top - 1, menuGone: !document.getElementById('tutMenu') }; })()`);
    check('choosing a tutorial opens the player with its video', ok && /Tutorial · /.test(p.title) && p.menuGone, `${first.id}: ${p.dur?.toFixed(1)} s, "${p.title}"`);
    check('the player sits in the main field, below the header', p.inMain && p.w > 600, JSON.stringify(p));
    await page.sleep(400);
    await page.screenshot(path.join(OUT, 'g8-player.png'));
    await page.clickEl('#tutPlayer .tp-x'); await page.sleep(150);
    check('✕ closes it', !(await ev(`!!document.getElementById('tutPlayer')`)));
    await ev(`__workbench.tutorials.play(${JSON.stringify(first.id)})`); await page.sleep(200);
    await page.key('Escape'); await page.sleep(150);
    check('Esc closes it', !(await ev(`!!document.getElementById('tutPlayer')`)));
    await ev(`__workbench.tutorials.play(${JSON.stringify(first.id)})`); await page.sleep(200);
    await page.click(30, 400); await page.sleep(150);
    check('a click outside the window closes it', !(await ev(`!!document.getElementById('tutPlayer')`)));
  }
  const missing = TUTORIALS.find((t) => !have(t));
  if (missing) {
    const mod = missing.module === '*' ? 'layout' : missing.module;
    await page.clickEl(`#tabs .tut-t[data-module="${mod}"]`);
    await waitFor(`document.querySelector('#tutMenu .tm-i[data-id="${missing.id}"]')?.dataset.ok === '0'`);
    await ev(`document.querySelector('#tutMenu .tm-i[data-id="${missing.id}"]').click()`); await page.sleep(200);
    check('clicking a greyed-out tutorial plays nothing', !(await ev(`!!document.getElementById('tutPlayer')`)), missing.id);
  }
  check('the tab buttons still switch tabs', await (async () => { await page.clickEl('#tabs button[data-tab="psf"]'); return ev(`document.getElementById('tab-psf').classList.contains('active')`); })());
  // probing a video that is not there logs one "file not found" per missing file — that is how a
  // greyed-out entry is found on file://; anything else is a real error
  const nMissing = TUTORIALS.filter((t) => !have(t)).length;
  const probeErr = page.consoleErrors.filter((e) => /ERR_FILE_NOT_FOUND/.test(e)), other = page.consoleErrors.filter((e) => !/ERR_FILE_NOT_FOUND/.test(e));
  check('no console errors beyond one "not found" per missing video', other.length === 0 && probeErr.length <= nMissing, `${probeErr.length} not-found for ${nMissing} missing videos${other.length ? ' · ' + other.slice(0, 3).join(' | ') : ''}`);
} catch (e) { check('run', false, e.message); }
finally { await page.close(); }
process.exitCode = summary('G8 tutorials') ? 1 : 0;
