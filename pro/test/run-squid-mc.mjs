// One-off tool: run the Workbench's Monte Carlo for the SQUID stack (100 kV, 250 nm CSAR on 600 nm SiO₂ on Si)
// in the page and write the result to src/core/examples/squid-psf.json (the example project's PSF).
import fs from 'node:fs';
import path from 'node:path';
import { pageUrl, SRC_ROOT, SIMS_DIR } from './lib.js';
import { launch } from './cdp.js';
const file = path.join(SIMS_DIR, 'projects', 'SQUID - Al-AlOx-Al junctions, 10855 course project.ebw.json');
const page = await launch({ width: 1600, height: 1100 });
const ev = (e) => page.eval(e);
try {
  await page.goto(pageUrl('?fresh=1')); await page.sleep(1500);
  await ev(`__workbench.openText(${JSON.stringify(fs.readFileSync(file, 'utf8'))}, 'squid.ebw.json')`); await page.sleep(800);
  await ev(`__workbench.app.showTab('psf')`); await page.sleep(800);
  const t0 = Date.now();
  await ev(`document.getElementById('mcRun').click()`);
  for (let k = 0; k < 1800; k++) {
    await page.sleep(2000);
    if (await ev(`!!(__workbench.app.project.psf.mc && document.getElementById('mcRun').disabled === false)`)) break;
    if (k % 15 === 0) console.log(await ev(`document.getElementById('mcProgress')?.textContent || ''`));
  }
  const psf = JSON.parse(await ev(`JSON.stringify(__workbench.app.project.psf)`));
  const s = psf.mc?.meta?.summary;
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s: ${s?.electrons} e⁻, η_BSE ${s?.eta_BSE}, fit`, JSON.stringify(psf.mc?.fit));
  fs.writeFileSync(path.join(SRC_ROOT, 'src', 'core', 'examples', 'squid-psf.json'), JSON.stringify(psf));
} finally { await page.close(); }
