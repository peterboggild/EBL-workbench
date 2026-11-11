import { launch } from '../source/test/cdp.js';
import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const page = await launch({ width: 1600, height: 900 });
await page.goto(pathToFileURL(path.join(ROOT, 'EBL Workbench.html')).href + '?fresh=1'); await page.sleep(1500);
console.log(JSON.stringify(await page.eval(`(() => ({
  layers: [...document.querySelectorAll('#layerList .item')].map((d) => [d.querySelector('.key').value, d.querySelector('.name').value, d.querySelector('.meta').textContent, d.querySelector('[name=activeLayer]').checked]),
  t: Object.keys(window.__workbench.editor._test || {}),
  shapes: window.__workbench.editor._test.shapes().slice(0, 30).map((s) => [s.id, s.kind, s.layer, Math.round(s.cx), Math.round(s.cy), s.hw|0, s.hh|0]),
  n: window.__workbench.editor._test.shapes().length }))()`), null, 0));
await page.close();
