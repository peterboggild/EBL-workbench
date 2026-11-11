import { launch } from './cdp.js';
import { localFracture } from '../src/ui/local.js';
import { packLibrary } from '../src/core/geom/pack.js';
import { demoProject } from '../src/core/project.js';
const P = demoProject();
const r = await localFracture({ project: { library: packLibrary(P.library).packed, psf: P.psf }, opts: { fit: 'contour', desktop: true } }, null, undefined, 'http://127.0.0.1:8089');
console.log(`correction through the package: ${r.stats.fragments} fragments, backend ${r.stats.backend}, core ${JSON.stringify(r.stats.core)}`);
const page = await launch({ width: 1400, height: 900, strict: true });
try {
  await page.goto('http://127.0.0.1:8089/EBL%20Workbench.html?fresh=1'); await page.sleep(2000);
  console.log('page: title "' + await page.eval('document.title') + '", badge "' + await page.eval(`document.querySelector('.brand .pro')?.textContent || 'none'`) + '", native connected ' + await page.eval(`(async () => { const n = __workbench.native(); await n.ready; return n.connected; })()`) + ', tutorial video served ' + await page.eval(`fetch('tutorial/videos/ps-first-pattern.mp4', { method: 'HEAD' }).then((r) => r.status)`));
  await page.screenshot(new URL('./out/pro-package-page.png', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
  console.log('console errors: ' + (page.consoleErrors.join(' | ') || 'none'));
} finally { await page.close(); }
