// Checks a recorded tutorial: streams (video + stereo audio), audible level, and a contact sheet
// of 12 frames (tutorial/check/<id>.jpg) to LOOK at.   node check.mjs <id> [...]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { HERE, VIDEOS, FFMPEG } from './lib.mjs';
fs.mkdirSync(path.join(HERE, 'check'), { recursive: true });
for (const id of process.argv.slice(2)) {
  const f = path.join(VIDEOS, id + '.mp4');
  const info = spawnSync(FFMPEG, ['-hide_banner', '-i', f], { encoding: 'utf8' }).stderr;
  const dur = /Duration: (\d+):(\d+):([\d.]+)/.exec(info), secs = dur ? +dur[1] * 3600 + +dur[2] * 60 + +dur[3] : 0;
  const v = /Video: (\w+)[^\n]*?(\d{3,4})x(\d{3,4})/.exec(info), a = /Audio: (\w+)[^\n]*?(\d+) Hz, (\w+)/.exec(info);
  const vol = spawnSync(FFMPEG, ['-hide_banner', '-i', f, '-af', 'volumedetect', '-vn', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const mean = /mean_volume: ([-\d.]+) dB/.exec(vol), max = /max_volume: ([-\d.]+) dB/.exec(vol);
  const sheet = path.join(HERE, 'check', id + '.jpg');
  spawnSync(FFMPEG, ['-y', '-loglevel', 'error', '-i', f, '-vf', `fps=12/${Math.max(1, secs).toFixed(2)},scale=533:300,tile=3x4`, '-frames:v', '1', sheet]);
  console.log(`${id}: ${secs.toFixed(1)} s · video ${v ? `${v[1]} ${v[2]}×${v[3]}` : 'MISSING'} · audio ${a ? `${a[1]} ${a[2]} Hz ${a[3]}` : 'MISSING'} · mean ${mean?.[1]} dB, peak ${max?.[1]} dB · ${(fs.statSync(f).size / 1e6).toFixed(1)} MB · sheet ${sheet}`);
}
