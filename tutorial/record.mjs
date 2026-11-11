// Records tutorial videos into tutorial/videos/<id>.mp4.
//   node record.mjs <id> [<id> ...]      (ids from source/src/ui/tutorials.js; scripts in scripts/<id>.mjs)
//   node record.mjs --index              (only rewrite videos/index.html)
// Each script exports `segments` [{id, text, sub?}] (text is spoken, sub is the subtitle if the
// spoken form differs) and `run(rec)` (the actions, see lib.mjs). The narration is re-spoken only
// when its text changed (a hash is kept beside the WAVs).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { createRecorder, HERE, VIDEOS } from './lib.mjs';
import { TUTORIALS } from '../source/src/ui/tutorials.js';

const VOICE = 'Microsoft Zira Desktop';
const ids = process.argv.slice(2).filter((a) => !a.startsWith('--'));

for (const id of ids) {
  const meta = TUTORIALS.find((t) => t.id === id);
  if (!meta) throw new Error(`${id} is not in the catalogue (source/src/ui/tutorials.js)`);
  const mod = await import(pathToFileURL(path.join(HERE, 'scripts', id + '.mjs')).href);
  const work = path.join(process.env.LOCALAPPDATA, 'ebw-tutorial', id);
  fs.mkdirSync(path.join(work, 'audio'), { recursive: true });
  const spec = { title: meta.title, voice: VOICE, rate: 0, segments: mod.segments.map((s) => ({ id: s.id, text: s.text })) };
  const hash = crypto.createHash('sha1').update(JSON.stringify(spec)).digest('hex');
  const hashFile = path.join(work, 'audio', 'script.sha1');
  if (!fs.existsSync(hashFile) || fs.readFileSync(hashFile, 'utf8') !== hash || !fs.existsSync(path.join(work, 'audio', 'durations.json'))) {
    const scriptFile = path.join(work, 'script.json');
    fs.writeFileSync(scriptFile, JSON.stringify(spec, null, 1));
    // A compiled SAPI speaker (tts.cs, built to LOCALAPPDATA/ebw-tutorial/tts.exe) rather than tts.ps1:
    // on 2026-10-06 Windows PowerShell and cscript both hung on this machine (script hosts go
    // through AMSI; a compiled exe does not). Durations are read from each WAV's own data chunk.
    const audio = path.join(work, 'audio');
    const exe = path.join(process.env.LOCALAPPDATA, 'ebw-tutorial', 'tts.exe');
    if (!fs.existsSync(exe)) {
      const gac = path.join(process.env.WINDIR, 'Microsoft.NET', 'assembly', 'GAC_MSIL', 'System.Speech');
      const speech = path.join(gac, fs.readdirSync(gac)[0], 'System.Speech.dll');
      execFileSync(path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), ['-nologo', '-r:' + speech, '-r:System.Web.Extensions.dll', '-out:' + exe, path.join(HERE, 'tts.cs')], { stdio: 'inherit' });
    }
    execFileSync(exe, [scriptFile, audio], { stdio: ['ignore', 'ignore', 'inherit'] });
    const durations = {};
    for (const s of spec.segments) {
      const b = fs.readFileSync(path.join(audio, s.id + '.wav'));
      let p = 12, rate = 48000, block = 2, data = 0;
      while (p + 8 <= b.length) {
        const tag = b.toString('ascii', p, p + 4), n = b.readUInt32LE(p + 4);
        if (tag === 'fmt ') { rate = b.readUInt32LE(p + 12); block = b.readUInt16LE(p + 20); }
        if (tag === 'data') { data = Math.min(n, b.length - p - 8); break; }
        p += 8 + n + (n & 1);
      }
      durations[s.id] = Math.round(data / (rate * block) * 1000) / 1000;
    }
    fs.writeFileSync(path.join(audio, 'durations.json'), JSON.stringify(durations, null, 1));
    fs.writeFileSync(hashFile, hash);
  }
  const t0 = Date.now();
  const rec = await createRecorder({ id, segments: mod.segments, work });
  await mod.run(rec);
  const r = await rec.finish();
  console.log(`${id}: ${r.total.toFixed(1)} s video, ${r.frames} frames, ${r.mb.toFixed(1)} MB, recorded in ${((Date.now() - t0) / 1000).toFixed(0)} s, page errors: ${JSON.stringify(r.errors)}`);
}

// the stand-alone index: every catalogue entry, playable when its file exists
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MOD = { layout: 'Pattern Studio', psf: 'PSF', resists: 'Resists', exposure: 'Exposure', fab: 'Fab Studio', analysis: 'Analysis', jeol: 'JEOL 9500 (machine-specific)', '*': 'All modules' };
fs.mkdirSync(VIDEOS, { recursive: true });
const rows = Object.keys(MOD).map((m) => {
  const list = TUTORIALS.filter((t) => t.module === m).sort((a, b) => (b.warn ? 1 : 0) - (a.warn ? 1 : 0));
  return `<h2>${MOD[m]}</h2>` + list.map((t) => fs.existsSync(path.join(VIDEOS, t.id + '.mp4'))
    ? `<section><h3>${t.warn ? '⚠ ' : ''}${esc(t.title)}</h3><p>${esc(t.blurb)}</p><video controls preload="metadata" src="${t.id}.mp4"></video></section>`
    : `<section class="off"><h3>${esc(t.title)}</h3><p>${esc(t.blurb)} <i>(not recorded yet)</i></p></section>`).join('');
}).join('');
fs.writeFileSync(path.join(VIDEOS, 'index.html'), `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>EBL Workbench tutorials</title>
<style>body{font:15px/1.45 system-ui;max-width:1000px;margin:24px auto;padding:0 16px;color:#111;background:#f6f7f9}h1{font-size:24px}h2{margin-top:28px;font-size:18px;border-bottom:1px solid #ddd;padding-bottom:4px}section{background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:12px 14px;margin:10px 0}section.off{opacity:.55}h3{margin:0 0 4px;font-size:16px}p{margin:0 0 8px;color:#555}video{width:100%;border-radius:6px;background:#000}</style>
<h1>EBL Workbench — video tutorials</h1><p>The same videos open from the green <b>T</b> beside each tab in the Workbench.</p>${rows}`);
console.log('wrote', path.join(VIDEOS, 'index.html'));
