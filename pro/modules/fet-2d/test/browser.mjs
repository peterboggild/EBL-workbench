// Browser gate: the built page with real mouse input (CDP, the EBL Workbench driver).
//   node test/browser.mjs
// Strict file:// origin (no --allow-file-access-from-files), as a student opens it.
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch } from '../../../test/cdp.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const page = pathToFileURL(path.join(here, '..', '..', '..', '..', '..', '2D FET', '2D FET.html')).href;
let pass = 0, fail = 0;
const check = (name, ok, info = '') => { if (ok) pass++; else fail++; console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const p = await launch({ width: 1600, height: 950, strict: true });
let errors = [];
try {
  errors = p.consoleErrors;
  await p.goto(page + '?example=two&badcontacts=0');   // (bad contacts are tested on their own, below)
  await sleep(2500);
  check('the example device loads and passes its checks', await p.eval('window.__gfet.app.dev?.ok === true'));
  // place S with the Place button and a click on electrode E1
  const btn = await p.rect('[data-place="S"]');
  await p.click(btn.cx, btn.cy); await sleep(150);
  check('Place S arms the placing mode', await p.eval(`document.querySelector('[data-place="S"]').classList.contains('on')`));
  const target = await p.eval(`(() => { const a = window.__gfet.app, d = a.dev, e = d.electrodes[0], c = document.getElementById('viewCanvas'), r = c.getBoundingClientRect();
    // the electrode's centre in page pixels: find it by scanning the canvas through elementFromPoint-free geometry the view exposes on hover
    return { r: { x: r.left, y: r.top, w: r.width, h: r.height }, cx: (e.bb[0] + e.bb[2] + 1) / 2 * d.h, cz: (e.bb[1] + e.bb[3] + 1) / 2 * d.h, W: d.W * d.h, D: d.D * d.h }; })()`);
  // scan along the canvas middle row with mousemove until the hover readout names E1
  let hit = null;
  for (let fx = 0.2; fx < 0.8 && !hit; fx += 0.01) {
    const x = target.r.x + fx * target.r.w, y = target.r.y + 0.5 * target.r.h;
    await p.mouse('mouseMoved', x, y); await sleep(15);
    const info = await p.eval(`document.getElementById('viewInfo').textContent`);
    if (/E1/.test(info)) hit = { x, y };
  }
  check('hovering the device names the electrode under the mouse', !!hit);
  if (hit) {
    const top = await p.eval(`(() => { const e = document.elementFromPoint(${hit.x}, ${hit.y}); return e && e.id; })()`);
    check('nothing covers the device canvas', top === 'viewCanvas', top);
    await p.click(hit.x, hit.y); await sleep(200);
    check('a click on E1 puts S there', await p.eval('window.__gfet.app.probes.S?.e === 0'));
  }
  // suggested wiring, then a fast run
  await p.clickEl('#btnAutoWire'); await sleep(200);
  check('suggested wiring places all four needles', await p.eval(`['S','D','V1','V2'].every((k) => window.__gfet.app.probes[k]?.e >= 0)`));
  await p.eval(`document.getElementById('swStep').value = 2; document.getElementById('swN').value = 1; document.getElementById('swHold').value = 0; document.getElementById('speed').value = '0'; document.getElementById('swStep').dispatchEvent(new Event('input'))`);
  await p.clickEl('#btnRun');
  for (let k = 0; k < 120 && await p.eval('!!window.__gfet.app.job'); k++) await sleep(250);
  const n = await p.eval('window.__gfet.app.runs[0]?.pts.length || 0');
  check('a run completes and records the loop', n === 61, `${n} points`);
  for (const v of ['phi', 'j', 'n', '3d', 'top']) { await p.clickEl(`#viewSeg [data-v="${v}"]`); await sleep(150); }
  check('every view opens', await p.eval(`document.querySelector('#viewSeg .on').dataset.v === 'top'`));
  await p.clickEl('#btnReveal'); await sleep(150);
  check('Reveal shows the chip parameters after a run', await p.eval(`!document.querySelector('#hiddenCard td.v.locked')`));
  check('the readout shows the field in the dielectric and the gate current', await p.eval(`/E in SiO₂/.test(document.getElementById('readout').textContent) && /I_G/.test(document.getElementById('readout').textContent)`));
  check('the device panel lists the breakdown field', await p.eval(`/E_bd SiO₂/.test(document.getElementById('devInfo').textContent)`));
  await p.clickEl('#btnClearPlot'); await sleep(150);
  check('Clear empties the graph and offers Undo', await p.eval(`window.__gfet.app.runs.length === 0 && !document.getElementById('tcMsg').hidden && /Undo/.test(document.getElementById('btnClearPlot').textContent) && /Undo/.test(document.getElementById('btnClearRuns').textContent)`));
  await p.clickEl('#btnClearPlot'); await sleep(150);
  check('… and Undo brings the runs back', await p.eval(`window.__gfet.app.runs.length === 1 && window.__gfet.app.runs[0].pts.length === 61 && document.getElementById('tcMsg').hidden && document.getElementById('btnClearPlot').textContent === 'Clear'`));
  // the maps of a picked point: solved again, the same as the live maps for the last reading
  const same = JSON.parse(await p.eval(`(() => { const G = window.__gfet, A = G.app, live = new Float64Array(A.S.fem.x), run = A.runs[0];
    G.pick({ run, i: run.pts.length - 1 });
    const x = A.pick.map.fem.x; let d = 0, top = 0; for (let k = 0; k < x.length; k++) { d = Math.max(d, Math.abs(x[k] - live[k])); top = Math.max(top, Math.abs(live[k])); }
    let moved = 0; for (let k = 0; k < x.length; k++) moved = Math.max(moved, Math.abs(A.S.fem.x[k] - live[k]));
    return JSON.stringify({ d, top, moved }); })()`));
  check('a picked point\'s maps, solved again, match the live maps of that reading', same.d < 1e-4 * same.top, JSON.stringify(same));
  check('… and solving them leaves the live solution untouched', same.moved === 0);
  await p.eval(`window.__gfet.unpick(); window.__gfet.setViewMode('top')`);
  const at = JSON.parse(await p.eval(`JSON.stringify(window.__gfet.locatePoint(window.__gfet.app.runs[0], 15))`));
  await p.mouse('mouseMoved', at.x, at.y, { buttons: 0 }); await p.mouse('mousePressed', at.x, at.y); await p.mouse('mouseReleased', at.x, at.y); await sleep(200);
  check('a click on the curve shows that point\'s potential map', await p.eval(`window.__gfet.app.pick?.i === 15 && document.querySelector('#viewSeg .on').dataset.v === 'phi' && /point 16 of 61/.test(document.getElementById('viewInfo').textContent) && !document.getElementById('btnLive').hidden`), await p.eval(`document.getElementById('viewInfo').textContent`));
  await p.clickEl('#viewSeg [data-v="j"]'); await sleep(150);
  check('… and its current map', await p.eval(`/point 16 of 61/.test(document.getElementById('viewInfo').textContent)`));
  const differ = await p.eval(`(() => { const G = window.__gfet, run = G.app.runs[0], a = G.app.pick.map.sheet.sig.slice(); G.pick({ run, i: 0 }); const b = G.app.pick.map.sheet.sig; let d = 0; for (let k = 0; k < a.length; k++) d = Math.max(d, Math.abs(a[k] - b[k])); return d > 0; })()`);
  check('another point gives other maps', differ);
  await p.clickEl('#btnLive'); await sleep(150);
  check('● Live goes back to the latest reading', await p.eval(`!window.__gfet.app.pick && document.getElementById('btnLive').hidden && !/point/.test(document.getElementById('viewInfo').textContent)`));
  await p.clickEl('#viewSeg [data-v="top"]');

  // a chip that breaks hard (code DDDD breaks at ≈ 90 V): sweep past it
  await p.eval(`window.__gfet.newChip('DDDD')`); await sleep(200);
  await p.eval(`document.getElementById('swStart').value = 0; document.getElementById('swStop').value = 100; document.getElementById('swStep').value = 5; document.getElementById('swStep').dispatchEvent(new Event('input'))`);
  await p.clickEl('#btnRun');
  for (let k = 0; k < 80 && await p.eval('!!window.__gfet.app.job'); k++) await sleep(250);
  check('past breakdown: the chip is dead and says so', await p.eval(`window.__gfet.app.S.bd.state === 'hard' && /hard breakdown/.test(document.getElementById('chipState').textContent)`));
  check('… a dialog explains it and offers to rebuild the sample', await p.eval(`document.getElementById('modalBack').classList.contains('show') && !!document.getElementById('mNew')`));
  await p.clickEl('#mNew'); await sleep(600);
  check('Rebuild sample: a fresh chip with an intact dielectric', await p.eval(`window.__gfet.app.S.bd.state === 'intact' && window.__gfet.app.chipCode !== 'DDDD' && /intact/.test(document.getElementById('chipState').textContent)`));
  // a chip that breaks soft (AAAA, ≈ 97 V): one reading just past it
  await p.eval(`window.__gfet.newChip('AAAA')`); await sleep(200);
  await p.eval(`document.getElementById('oneVg').value = 98`); await p.clickEl('#btnOne'); await sleep(300);
  check('soft breakdown: a leaking chip with a gate current', await p.eval(`window.__gfet.app.S.bd.state === 'soft' && Math.abs(window.__gfet.app.last.IG) > 1e-10`));
  await p.eval(`document.getElementById('oneVg').value = 0`); await p.clickEl('#btnRun'); await sleep(300);
  check('a run on a leaking chip asks first (rebuild or measure anyway)', await p.eval(`!!document.getElementById('mAnyway') && !window.__gfet.app.job`));
  await p.clickEl('#mRebuild'); await sleep(600);
  check('… and rebuilding gives an intact chip', await p.eval(`window.__gfet.app.S.bd.state === 'intact'`));
  await p.eval(`document.getElementById("physCol").scrollTop = 1e5`); await sleep(100);
  await p.screenshot(path.join(os.tmpdir(), 'gfet-browser.png'));

  // ---- the other channel materials: the interface follows the device
  const G = 'window.__fet2d', txt = (id) => p.eval(`document.getElementById('${id}').textContent`);
  const loadEx = async (k) => { await p.eval(`(() => { const s = document.getElementById('exampleSel'); s.value = '${k}'; s.onchange(); })()`); for (let i = 0; i < 60; i++) { await sleep(150); if (await p.eval(`${G}.app.recipeName === ${G}.app.recipeName && document.getElementById('busy').hidden && !!${G}.app.dev`)) break; } await sleep(400); };
  const sweep = async () => { await p.eval(`${G}.autoWire(); document.getElementById('swStep').value = 1; document.getElementById('swN').value = 1; document.getElementById('swHold').value = 0; document.getElementById('speed').value = '0'; document.getElementById('swStep').dispatchEvent(new Event('input')); ${G}.startRun()`); for (let k = 0; k < 240 && await p.eval(`!!${G}.app.job`); k++) await sleep(250); };
  await loadEx('mos2');
  check('MoS₂ example: recognised as MoS₂, a monolayer', await p.eval(`${G}.app.dev.kind === 'tmd' && ${G}.app.dev.ok && ${G}.app.chip.kind === 'tmd'`) && /MoS₂.*monolayer.*n-type semiconductor/.test(await txt('checks')));
  check('… a transistor is measured with a voltage source, on a log scale', await p.eval(`document.getElementById('biasMode').value === 'V' && document.getElementById('tcLog').checked && document.getElementById('qtySel').value === 'ID'`));
  check('… the model text is the semiconductor\'s (gap, threshold, subthreshold swing, Schottky contacts)', /semiconductor/.test(await txt('modelCard')) && /subthreshold swing/.test(await txt('modelCard')) && /Schottky/.test(await txt('modelCard')) && !/Dirac cone/.test(await txt('modelCard')));
  await sweep();
  const mos = JSON.parse(await p.eval(`(() => { const r = ${G}.app.runs[0], I = r.pts.map((q) => Math.abs(q.I)); return JSON.stringify({ n: r.pts.length, on: Math.max(...I), off: Math.min(...I) }); })()`));
  check('… a gate sweep switches it by more than 10⁴', mos.n > 50 && mos.on / Math.max(mos.off, 5e-12) > 1e4, JSON.stringify(mos));
  check('… the analysis gives threshold, subthreshold swing and on/off ratio', /V_th sweeping up/.test(await txt('helperCard')) && /Subthreshold swing/.test(await txt('helperCard')) && /On\/off ratio/.test(await txt('helperCard')) && !/V_D/.test(await txt('helperCard')), (await txt('helperCard')).slice(0, 160));
  check('… the readout names electrons and E_F − E_c', /E_F − E_c/.test(await txt('readout')));
  await p.eval(`(() => { ${G}.app.revealed = true; document.getElementById('btnReveal')?.click(); })()`); await sleep(150);
  check('… the chip card lists donors, interface traps and the contact at 5·10¹² cm⁻²', /Donors/.test(await txt('hiddenCard')) && /Interface traps/.test(await txt('hiddenCard')) && /R.*W ≈/.test(await txt('hiddenCard')) && /right for MoS₂/.test(await txt('hiddenCard')));
  await p.screenshot(path.join(os.tmpdir(), 'fet2d-mos2.png'));

  await loadEx('bn');
  check('hBN/graphene/hBN example: graphene between hBN, edge contacts', await p.eval(`${G}.app.dev.kind === 'graphene' && ${G}.app.dev.ok && ${G}.app.fab.sub === 'encapsulated' && ${G}.app.dev.electrodes.every((e) => e.edgeUm > 0)`) && /between hBN/.test(await txt('checks')));
  check('… back to a current source and a linear scale', await p.eval(`document.getElementById('biasMode').value === 'I' && !document.getElementById('tcLog').checked && document.getElementById('qtySel').value === 'G2'`));
  check('… the model text is graphene\'s, with the size limit and edge contacts', /Dirac cone/.test(await txt('modelCard')) && /Size limit/.test(await txt('modelCard')) && /edge contact/.test(await txt('modelCard')) && /thermal/.test(await txt('modelCard')));
  await sweep();
  const vD = await p.eval(`(() => { const r = ${G}.app.runs[0]; return r.pts.reduce((a, b) => (b.Vsd / b.I > a.Vsd / a.I ? b : a)).Vg; })()`);
  check('… a sweep finds the Dirac point near 0 V, and the analysis reports it', Math.abs(vD) <= 3 && /V_D sweeping up/.test(await txt('helperCard')), `${vD} V`);

  // ---- the theory window follows the material, with MathML equations and figures
  const theory = async () => { await p.clickEl('#btnTheory'); await sleep(300); const r = JSON.parse(await p.eval(`(() => { const m = document.getElementById('modal'); return JSON.stringify({ shown: document.getElementById('modalBack').classList.contains('show'), steps: m.querySelectorAll('.thstep').length, block: m.querySelectorAll('.eq math[display=block]').length, inline: m.querySelectorAll('p math:not([display])').length, figs: m.querySelectorAll('figure svg').length, scroll: m.scrollHeight > 3 * m.clientHeight, wide: m.getBoundingClientRect().width, font: getComputedStyle(m).fontFamily, text: m.textContent }); })()`)); await p.eval(`document.querySelector('#modal [data-close]').click()`); return r; };
  const thG = await theory();
  check('The field effect, step by step: a scrollable window with ten steps, figures and MathML equations', thG.shown && thG.steps === 11 && thG.figs === 5 && thG.block >= 20 && thG.inline >= 40 && thG.scroll && thG.wide > 500 && !/Times/.test(thG.font), JSON.stringify({ ...thG, text: undefined }));
  check('… for graphene between hBN: Dirac cone, edge contact, partly ballistic', /Dirac point/.test(thG.text) && /edge contact/.test(thG.text) && /partly ballistic/.test(thG.text) && /hBN 12 nm/.test(thG.text) && !/Schottky/.test(thG.text));
  check('… it ends with Drude, Boltzmann, the mean free path and the ballistic limit', /Drude/.test(thG.text) && /Boltzmann/.test(thG.text) && /mean free path/.test(thG.text) && /Landauer/.test(thG.text));
  check('The model and This chip cards use MathML for their symbols too', await p.eval(`document.querySelectorAll('#modelCard math').length > 15 && document.querySelectorAll('#hiddenCard math').length > 5 && !document.querySelector('#modelCard sub')`));
  // the small simulations inside the window run and show their readings
  await p.clickEl('#btnTheory'); await sleep(300);
  const simRun = async (n, wait) => { await p.eval(`(() => { const m = document.getElementById('modal'), e = m.querySelector('[data-sim="${n}"]'); m.scrollTop += e.getBoundingClientRect().top - m.getBoundingClientRect().top - 120; })()`); await sleep(wait); return JSON.parse(await p.eval(`(() => { const e = document.querySelector('[data-sim="${n}"]'), c = e.querySelector('canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let ink = 0; for (let i = 0; i < d.length; i += 40) if (d[i + 3] > 0 && (d[i] < 200 || d[i + 1] < 200)) ink++; return JSON.stringify({ ink, text: e.querySelector('.thsim-ctl').textContent }); })()`)); };
  const sD = await simRun('drude', 1500), sT = await simRun('traps', 800);
  check('the Drude and the trap simulations run in the window', sD.ink > 50 && /→ 0\.50/.test(sD.text) && sT.ink > 50 && /effective gate voltage/.test(sT.text), JSON.stringify({ d: sD.ink, t: sT.ink }));
  await p.eval(`document.querySelector('[data-sim="crossover"] [data-in="mfp"]').value = 1`);
  const sX = await simRun('crossover', 9000);
  const Tx = +(/(\d+) % reach the drain/.exec(sX.text) || [])[1];
  check('fixed scatterers: with a mean free path of ten channel lengths nearly all carriers reach the drain, as the formula says', Tx > 80 && /ballistic/.test(sX.text) && /theory ≈ 94 %/.test(sX.text), sX.text.slice(-90));
  await p.eval(`document.querySelector('[data-sim="hallbar"] [data-in="B"]').value = 0.5`);
  const sH = await simRun('hallbar', 4000);
  check('the ballistic Hall bar: a magnetic field bends the paths (cyclotron radius shown)', sH.ink > 50 && /cyclotron radius 0\.\d+ × the channel width/.test(sH.text), sH.text);
  await p.eval(`document.querySelector('#modal [data-close]').click()`);
  await loadEx('mos2');
  const thM = await theory();
  check('… for MoS₂: a gap, a threshold voltage, Schottky contacts, far from ballistic', thM.steps === 11 && /gap/.test(thM.text) && /threshold voltage/.test(thM.text) && /Schottky/.test(thM.text) && /as far from ballistic/.test(thM.text) && !/Dirac voltage/.test(thM.text));
  await loadEx('bn'); await sweep();

  // ---- the list of chips, and a chip with a bad contact
  const nChips = () => p.eval(`${G}.app.chips.length`), chipRows = () => p.eval(`[...document.querySelectorAll('#chipList .chipitem')].map((d) => d.textContent.replace(/\\s+/g, ' ').trim() + (d.classList.contains('on') ? ' [on]' : '')).join(' | ')`);
  const first = await p.eval(`${G}.app.chipCode`), n0 = await nChips();
  await p.clickEl('#btnRebuild'); await sleep(700);
  await p.clickEl('#btnRebuild'); await sleep(700);
  check('Build chip adds a chip to the list each time; the newest is under the needles', (await nChips()) === n0 + 2 && /\[on\]$/.test(await chipRows()) && await p.eval(`!document.getElementById('chipList').hidden`), await chipRows());
  check('… the earlier chip keeps its run', new RegExp(`${first}.*1 run`).test(await chipRows()), await chipRows());
  await p.clickEl('#chipList .chipitem'); await sleep(300);
  check('a click on a chip in the list puts it back under the needles', (await p.eval(`${G}.app.chipCode`)) === first && await p.eval(`${G}.app.S === ${G}.app.chips[0].S`));
  // with bad contacts allowed, look for a chip whose source electrode has no contact
  const found = await p.eval(`(() => { ${G}.settings.badContacts = true; for (let k = 0; k < 300; k++) { ${G}.newChip('B' + k); if (${G}.app.chip.contactQ[0] === 0) return ${G}.app.chipCode; } return ''; })()`);
  await p.eval(`${G}.autoWire()`); await p.clickEl('#btnOne'); await sleep(1800);
  check('a chip whose source electrode has no contact: the current source runs into its compliance', !!found && await p.eval(`${G}.app.last && ${G}.app.last.inCompliance === true`) && /in compliance/.test(await txt('readout')), found);
  await p.eval(`(() => { ${G}.app.revealed = true; document.getElementById('btnReveal')?.click(); })()`); await sleep(150);
  check('… Reveal names the bad contact', /Contact E1no contact/.test(await txt('hiddenCard')));
  await p.eval(`${G}.settings.badContacts = false`);

  // graphene with MoS₂ on top: refused, and said why
  await p.eval(`(() => { const r = JSON.parse(JSON.stringify(${G}.app.recipe)); r.steps.splice(2, 0, { type: 'transfer_2d', params: { material: 'MOS2', flakeSize: 1000, layerThick: 1 } }); ${G}.loadRecipe(r, 'hybrid.json'); })()`);
  for (let i = 0; i < 60; i++) { await sleep(150); if (await p.eval(`${G}.app.recipeName === 'hybrid.json'`)) break; } await sleep(300);
  check('graphene with MoS₂: the app says the calculations cannot yet handle it, and measures nothing', await p.eval(`${G}.app.dev.kind === 'hybrid' && !${G}.app.dev.ok && !${G}.app.S`) && /not yet capable of handling more complex systems/.test(await txt('checks')) && await p.eval(`document.getElementById('btnRun').disabled`));
} finally {
  check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await p.close();
}
console.log(`\n2D FET browser: ${pass} passed, ${fail} failed — ${fail ? 'FAILURES' : 'ALL CLEAR'}`);
process.exit(fail ? 1 : 0);
