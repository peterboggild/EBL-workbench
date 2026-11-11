// Screenshots of the KOH methods prototype, every preset, with the level set computed too.
//   node test/probe-koh-proto-shots.mjs  → test/out/koh-proto-<preset>.png
import { launch } from './cdp.js';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import { SIMS_DIR } from './lib.js';

const url = pathToFileURL(path.join(SIMS_DIR, 'KOH methods prototype.html')).href;
const page = await launch({ width: 1400, height: 1000, strict: true });
const ev = (e) => page.eval(e);
try {
  await page.goto(url);
  await page.sleep(500);
  const presets = await ev(`[...document.getElementById('preset').options].map((o) => o.value)`);
  for (const p of presets) {
    await ev(`(() => { const s = document.getElementById('preset'); s.value = ${JSON.stringify(p)}; s.dispatchEvent(new Event('change')); })()`);
    await page.sleep(150);
    await ev(`document.getElementById('recompute').click()`);
    const t0 = Date.now();
    while (Date.now() - t0 < 60000 && (await ev(`document.getElementById('recompute').textContent`)).startsWith('computing')) await page.sleep(200);
    await page.sleep(200);
    const tab = await ev(`document.getElementById('tab').innerText.replace(/\\t/g, ' | ')`);
    const fac = await ev(`document.getElementById('facets').innerText`);
    console.log(`\n== ${p}\n${tab}\n${fac}`);
    await page.screenshot(fileURLToPath(new URL(`./out/koh-proto-${p}.png`, import.meta.url)));
  }
  console.log('\nconsole errors:', page.consoleErrors.join(' | ') || 'none');
} finally { await page.close(); }
