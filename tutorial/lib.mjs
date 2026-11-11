// Shared tutorial recorder (2026-10-02), generalised from record-pilot.mjs.
//
// The page is the real built Workbench, driven with real CDP mouse and keyboard events. A drawn
// cursor, click ripples, key badges, a highlight box and subtitles are overlaid in the page.
// Frames are captured on a VIDEO clock (25 fps): every frame is "advance the timeline by 40 ms,
// render, screenshot", so the result is smooth however slow the machine is, and each segment lasts
// as long as its narration. Waiting for real work (a correction, a Fab step) costs video time
// only for as long as the page is busy, at the capture rate.
import { launch } from '../source/test/cdp.js';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..');
export const VIDEOS = path.join(HERE, 'videos');
// ffmpeg: $FFMPEG, the old C:\ffmpeg, a winget install (Gyan.FFmpeg), or the PATH
export const FFMPEG = (() => {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  if (fs.existsSync('C:\\ffmpeg\\bin\\ffmpeg.exe')) return 'C:\\ffmpeg\\bin\\ffmpeg.exe';
  const wg = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
  try { for (const d of fs.readdirSync(wg).filter((x) => /^Gyan\.FFmpeg/.test(x))) for (const b of fs.readdirSync(path.join(wg, d))) { const f = path.join(wg, d, b, 'bin', 'ffmpeg.exe'); if (fs.existsSync(f)) return f; } } catch { /* no winget */ }
  return 'ffmpeg';
})();
export const FPS = 25, W = 1600, H = 900;

export async function createRecorder({ id, segments, work }) {
  const FRAMES = path.join(work, 'frames');
  const durs = JSON.parse(fs.readFileSync(path.join(work, 'audio', 'durations.json'), 'utf8'));
  fs.rmSync(FRAMES, { recursive: true, force: true }); fs.mkdirSync(FRAMES, { recursive: true });
  const page = await launch({ width: W, height: H });
  await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await page.goto(pathToFileURL(path.join(ROOT, 'EBL Workbench.html')).href + '?fresh=1');
  await page.sleep(900);
  await page.eval(`(() => {
    const css = document.createElement('style');
    css.textContent = '#tutCur{position:fixed;left:0;top:0;width:28px;height:28px;pointer-events:none;z-index:2147483647;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}' +
      '#tutRip{position:fixed;pointer-events:none;z-index:2147483646;border-radius:50%;border:3px solid #2563eb;opacity:0}' +
      '#tutHi{position:fixed;pointer-events:none;z-index:2147483645;border:3px solid #f59e0b;border-radius:8px;box-shadow:0 0 0 4px rgba(245,158,11,.25);opacity:0}' +
      '#tutKey{position:fixed;left:50%;bottom:118px;transform:translateX(-50%);pointer-events:none;z-index:2147483647;background:#111;color:#fff;font:600 26px system-ui;padding:10px 22px;border-radius:12px;opacity:0;box-shadow:0 6px 20px rgba(0,0,0,.3)}' +
      '#tutSub{position:fixed;left:50%;bottom:34px;transform:translateX(-50%);max-width:1200px;pointer-events:none;z-index:2147483647;background:rgba(17,17,17,.82);color:#fff;font:500 24px/1.35 system-ui;padding:10px 20px;border-radius:10px;text-align:center;opacity:0}' +
      '#tutTitle{position:fixed;inset:0;z-index:2147483644;background:#0f172a;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;font:700 46px system-ui;gap:14px;opacity:0;pointer-events:none}#tutTitle small{font:500 22px system-ui;color:#94a3b8}';
    document.head.appendChild(css);
    const mk = (id, html) => { const e = document.createElement('div'); e.id = id; if (html) e.innerHTML = html; document.body.appendChild(e); return e; };
    const cur = mk('tutCur', '<svg viewBox="0 0 28 28" width="28" height="28"><path d="M3 2 L3 22 L8.5 17 L12.5 26 L16 24.5 L12 15.5 L19.5 15.5 Z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>');
    const rip = mk('tutRip'), hi = mk('tutHi'), key = mk('tutKey'), sub = mk('tutSub'), title = mk('tutTitle');
    window.__tut = {
      set(o) {
        if (o.cx != null) cur.style.transform = 'translate(' + (o.cx - 3) + 'px,' + (o.cy - 2) + 'px)';
        if (o.rip) { const r = o.rip.r; Object.assign(rip.style, { left: (o.rip.x - r) + 'px', top: (o.rip.y - r) + 'px', width: 2 * r + 'px', height: 2 * r + 'px', opacity: o.rip.a, borderColor: o.rip.right ? '#dc2626' : '#2563eb' }); } else rip.style.opacity = 0;
        if (o.hi) Object.assign(hi.style, { left: o.hi.x + 'px', top: o.hi.y + 'px', width: o.hi.w + 'px', height: o.hi.h + 'px', opacity: o.hi.a }); else hi.style.opacity = 0;
        if (o.key != null) { key.textContent = o.key.text; key.style.opacity = o.key.a; }
        if (o.sub != null) { sub.textContent = o.sub.text; sub.style.opacity = o.sub.a; }
        if (o.title) { title.innerHTML = o.title.html; title.style.opacity = o.title.a; } else title.style.opacity = 0; cur.style.opacity = o.title && o.title.a > 0.5 ? 0 : 1;
      },
    };
  })()`);

  // native dialogs would block every CDP call: accept them, and keep their text for the script
  await page.eval(`window.__tutDialogs = []; window.confirm = (m) => { window.__tutDialogs.push(String(m)); return true; }; window.alert = (m) => { window.__tutDialogs.push(String(m)); };`);
  const DT = 1 / FPS;
  let frame = 0, cur = { x: W * 0.62, y: H * 0.42 }, pressed = null, rip = null, key = null, sub = null, hi = null, title = null, mods = 0;
  const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
  const now = () => frame * DT;
  async function shoot() {
    const t = now();
    const o = { cx: cur.x, cy: cur.y };
    if (rip && t - rip.t0 < 0.45) { const u = (t - rip.t0) / 0.45; o.rip = { x: rip.x, y: rip.y, r: 8 + 26 * u, a: 0.9 * (1 - u), right: rip.right }; }
    if (key) { const a = t < key.t0 + 0.15 ? (t - key.t0) / 0.15 : t > key.t1 - 0.3 ? Math.max(0, (key.t1 - t) / 0.3) : 1; o.key = { text: key.text, a: Math.max(0, Math.min(1, a)) }; if (t > key.t1) key = null; } else o.key = { text: '', a: 0 };
    if (hi) { const r = await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(hi.sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left - 5, y: b.top - 5, w: b.width + 10, h: b.height + 10 }; })()`); if (r) { const a = t < hi.t0 + 0.2 ? (t - hi.t0) / 0.2 : t > hi.t1 - 0.3 ? Math.max(0, (hi.t1 - t) / 0.3) : 1; o.hi = { ...r, a: Math.max(0, Math.min(1, a)) }; } if (t > hi.t1) hi = null; }
    if (title) { const a = t > title.t1 - 0.4 ? Math.max(0, (title.t1 - t) / 0.4) : 1; o.title = { html: title.html, a }; if (t > title.t1) title = null; }
    o.sub = sub ? { text: sub.text, a: Math.min(1, (t - sub.t0) / 0.25) } : { text: '', a: 0 };
    await page.eval(`window.__tut.set(${JSON.stringify(o)})`);
    await page.eval(`new Promise((r) => { let d = 0; const f = () => { if (++d >= 2) r(); else requestAnimationFrame(f); }; requestAnimationFrame(f); setTimeout(r, 60); })`);
    const shot = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 });
    fs.writeFileSync(path.join(FRAMES, String(frame).padStart(5, '0') + '.jpg'), Buffer.from(shot.data, 'base64'));
    frame++;
  }
  const R = {
    page, W, H,
    now,
    ev: (e) => page.eval(e),
    idle: async (sec) => { const n = Math.round(sec * FPS); for (let k = 0; k < n; k++) await shoot(); },
    async moveTo(p, sec = 0.7) {
      if (!p) return;
      const a = { ...cur }, n = Math.max(1, Math.round(sec * FPS));
      for (let k = 1; k <= n; k++) {
        const u = ease(k / n); cur = { x: a.x + (p.x - a.x) * u, y: a.y + (p.y - a.y) * u };
        await page.mouse('mouseMoved', cur.x, cur.y, { buttons: pressed === 'left' ? 1 : pressed === 'right' ? 2 : 0, button: pressed || 'left', modifiers: mods });
        await shoot();
      }
    },
    async press(button = 'left') { pressed = button; rip = { x: cur.x, y: cur.y, t0: now(), right: button === 'right' }; await page.mouse('mousePressed', cur.x, cur.y, { button, modifiers: mods }); },
    async release(button = 'left') { await page.mouse('mouseReleased', cur.x, cur.y, { button, modifiers: mods }); pressed = null; },
    async click(button = 'left') { await R.press(button); await R.idle(0.08); await R.release(button); await R.idle(0.12); },
    async dragTo(p, sec = 0.9) { await R.press(); await R.moveTo(p, sec); await R.release(); await R.idle(0.15); },
    setMods(m) { mods = m; },
    badge(text, sec = 1.4) { key = { text, t0: now(), t1: now() + sec }; },
    highlight(sel, sec = 2.5) { hi = { sel, t0: now(), t1: now() + sec }; },
    titleCard(html, sec = 2.2) { title = { html, t1: now() + sec }; },
    async keyCombo(k, label, mod = 2) {
      key = { text: label, t0: now(), t1: now() + 1.1 };
      const modKey = mod === 2 ? ['Control', 'ControlLeft', 17] : ['Shift', 'ShiftLeft', 16];
      await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: modKey[0], code: modKey[1], windowsVirtualKeyCode: modKey[2], modifiers: mod });
      await page.key(k, { code: 'Key' + k.toUpperCase(), modifiers: mod, keyCode: k.toUpperCase().charCodeAt(0) });
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: modKey[0], code: modKey[1], windowsVirtualKeyCode: modKey[2], modifiers: 0 });
    },
    async key(k, label, opts = {}) { if (label) key = { text: label, t0: now(), t1: now() + 1.1 }; await page.key(k, opts); },
    // centre of the first element matching sel (and, if given, whose text includes `text`)
    async at(sel, text, dx = 0, dy = 0) {
      return page.eval(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((q) => ${text ? `q.textContent.includes(${JSON.stringify(text)})` : 'true'} && q.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 80) + ${dx}, y: r.top + r.height / 2 + ${dy} }; })()`);
    },
    // bring an element into the middle of the viewport, smoothly
    async scrollTo(sel, sec = 0.8, where = 0.45) {
      const dy = await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return 0; const r = e.getBoundingClientRect(); return r.top - innerHeight * ${where}; })()`);
      const n = Math.max(1, Math.round(sec * FPS)); let done = 0;
      for (let k = 1; k <= n; k++) { const want = dy * ease(k / n); await page.eval(`window.scrollBy(0, ${want - done})`); done = want; await shoot(); }
    },
    // scroll (smoothly) only if the element is hidden under the header or the subtitle band
    async ensureVisible(sel) {
      const out = await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; const r = e.getBoundingClientRect(); return r.top < 70 || r.bottom > innerHeight - 160; })()`);
      if (out) await R.scrollTo(sel, 0.7, 0.45);
    },
    async scrollTop(sec = 0.6) { const y = await page.eval('scrollY'); const n = Math.max(1, Math.round(sec * FPS)); for (let k = 1; k <= n; k++) { await page.eval(`window.scrollTo(0, ${y * (1 - ease(k / n))})`); await shoot(); } },
    // point at a control, click it, then set its value (a native <select> cannot be shown open in a screenshot)
    async choose(sel, value, label, sec = 0.6) {
      // a real click would open Chrome's native popup, which then eats the next click and can pick another option: ripple only
      await R.ensureVisible(sel); await R.moveTo(await R.at(sel), sec); rip = { x: cur.x, y: cur.y, t0: now() }; await R.idle(0.2);
      await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error("choose: no " + ${JSON.stringify(sel)} + " (step " + (document.getElementById("fabStep")||{}).value + ")"); e.value = ${JSON.stringify(String(value))}; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); })()`);
      if (label) R.badge(label, 1.4);
      await R.idle(0.5);
    },
    // click a field and type a value into it, one character per frame or two
    async type(sel, value, sec = 0.6) {
      await R.ensureVisible(sel); await R.moveTo(await R.at(sel), sec); await R.click();
      await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.focus(); e.select && e.select(); })()`);
      let s = '';
      for (const ch of String(value)) { s += ch; await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.value = ${JSON.stringify(s)}; e.dispatchEvent(new Event('input')); })()`); await R.idle(0.08); }
      await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.dispatchEvent(new Event('change')); e.blur(); })()`);
      await R.idle(0.3);
    },
    async clickEl(sel, text, sec = 0.6) { await R.ensureVisible(sel); await R.moveTo(await R.at(sel, text), sec); await R.idle(0.15); await R.click(); },
    // idle (video time) until cond is true in the page, at most maxSec of video
    // a long computation, cut out of the video: a badge says so, the page works off camera (no frames)
    async skipUntil(cond, label = '⏩ computing — skipped in the video', maxRealSec = 900) {
      key = { text: label, t0: now(), t1: now() + 2.2 }; await R.idle(1.0);
      const t0 = Date.now(); while (Date.now() - t0 < maxRealSec * 1000) { if (await page.eval(`!!(${cond})`)) break; await page.sleep(400); }
      key = { text: label.replace(/—.*/, '— done'), t0: now(), t1: now() + 1.2 }; await R.idle(1.2);
      return page.eval(`!!(${cond})`);
    },
    async waitFor(cond, maxSec = 60) { const t0 = now(); while (now() - t0 < maxSec) { if (await page.eval(`!!(${cond})`)) return true; await shoot(); } return false; },
  };

  const placed = [];
  const segs = Object.fromEntries(segments.map((s) => [s.id, s]));
  R.segment = async (sid, actions) => {
    if (!segs[sid]) throw new Error('no segment ' + sid);
    const t0 = now(); placed.push({ id: sid, t: t0 + 0.25 });
    sub = { text: (segs[sid].sub || segs[sid].text).replace(/E B L/g, 'EBL').replace(/P S F/g, 'PSF'), t0 };
    await R.idle(0.25);
    if (actions) await actions();
    const end = t0 + 0.25 + durs[sid] + 0.45;
    if (now() < end) await R.idle(end - now());
  };
  R.finish = async () => {
    sub = null; await R.idle(0.8);
    const errors = page.consoleErrors.slice();
    await page.close();
    const total = frame / FPS;
    const inputs = [], filters = [];
    placed.forEach((p, i) => { inputs.push('-i', path.join(work, 'audio', p.id + '.wav')); const ms = Math.round(p.t * 1000); filters.push(`[${i + 1}:a]adelay=${ms}|${ms}[a${i}]`); });
    const mix = filters.join(';') + ';' + placed.map((_, i) => `[a${i}]`).join('') + `amix=inputs=${placed.length}:normalize=0,apad,atrim=0:${total.toFixed(3)}[aout]`;
    fs.mkdirSync(VIDEOS, { recursive: true });
    const out = path.join(VIDEOS, id + '.mp4');
    execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(FRAMES, '%05d.jpg'), ...inputs,
      '-filter_complex', mix, '-map', '0:v', '-map', '[aout]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '160k', '-ac', '2', '-ar', '48000', '-movflags', '+faststart', out], { stdio: 'inherit' });
    fs.writeFileSync(path.join(work, 'timeline.json'), JSON.stringify({ total, placed, errors }, null, 1));
    return { out, total, frames: frame, errors, mb: fs.statSync(out).size / 1e6 };
  };
  return R;
}
