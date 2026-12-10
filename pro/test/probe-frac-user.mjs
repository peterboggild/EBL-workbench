// Probe (Peter, 2026-12-10: "patterns vanish after fracturing", SQUID project, the Edge window): as a user does it —
// open the project, Exposure tab, the method as it comes, Fracture & correct; shoot the map after each step
// (wafer view, then zoomed onto one junction), then Use as writing data and shoot again.
// argv[2] 'old': the project as saved before exposures existed (both junction layers in exposure 1).
import fs from 'node:fs';
import path from 'node:path';
import { pageUrl, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';
const SHOTS = process.env.SHOTS;
const file = path.join(SIMS_DIR, 'projects', 'SQUID - Al-AlOx-Al junctions, 10855 course project.ebw.json');
const page = await launch({ width: 1600, height: 1000 });
const ev = (e) => page.eval(e);
const settle = async () => { for (let k = 0; k < 120; k++) { await page.sleep(1000); if (!(await ev(`/computing/.test(document.body.innerText)`))) break; } await page.sleep(800); };
const shot = async (name) => { if (SHOTS) { await ev(`window.scrollTo(0, 0)`); await page.screenshot(path.join(SHOTS, name)); } };
const zoom = async (s = 12) => { await ev(`(() => { const T = __workbench.exposureTab, st = T.state, s = ${s}; st.view.s = s; st.view.ox = -6885000 - st.W * s / 2; st.view.oy = 15115000 + st.H * s / 2; T.show(); })()`); await settle(); };
try {
  await page.goto(pageUrl('?fresh=1')); await ev('window.confirm = () => true'); await page.sleep(1500);
  const pj = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (process.argv[2] === 'old') for (const l of pj.library.layers) delete l.exposure;
  await ev(`__workbench.openText(${JSON.stringify(JSON.stringify(pj))}, 'squid.ebw.json')`); await page.sleep(2500);
  await ev(`__workbench.app.showTab('exposure')`); await settle();
  console.log('method as it comes:', await ev(`document.getElementById('exPcMethod').value`), '| scope:', await ev(`document.getElementById('exFrScope')?.value`), '| map shows:', await ev(`document.querySelector('#exField, select')?.value`));
  await shot('u1-before-wafer.png');
  await zoom(); await shot('u2-before-zoom.png');
  await ev(`document.getElementById('exFrRun').click()`);
  for (let k = 0; k < 900; k++) { await page.sleep(1000); if (!(await ev(`document.getElementById('exFrRun').disabled`))) break; }
  await settle();
  console.log('status:', await ev(`document.getElementById('exFrStatus').innerText`));
  await shot('u3-fractured-zoom.png');
  await ev(`document.getElementById('exFrApply').click()`); await settle();
  await shot('u4-applied-zoom.png');
  await zoom(+(process.env.ZS || 2500)); await shot('u4b-applied-chip.png');
  await ev(`__workbench.exposureTab._test ? 0 : 0`);
  await ev(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Fit view' && x.offsetParent); b && b.click(); })()`); await settle();
  await shot('u5-applied-wafer.png');
  console.log('console errors:', page.consoleErrors.slice(0, 3).join(' | ') || 'none');
} finally { await page.close(); }
