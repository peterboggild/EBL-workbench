// Graphene FET — the app. Four steps on the left (device, wiring, sweep, measure), the device and
// its fields with the transfer curve and the bands in the middle, the physics on the right.
// One code for two homes: startApp({mode: 'standalone'}) on its own page (standalone.js), and
// startApp({mode: 'module', host}) inside EBL Workbench's Modules tab, as module graphene-fet (module.js),
// where the device can come straight from Fab Studio's current flow.

import { $, esc, si, fix, sci, toast, installTips, openModal, closeModal, download } from './util.js';
import { createDeviceView, PROBE_COLORS } from './deviceview.js';
import { createTransferPlot, createBandPlot, RUN_COLORS } from './plots.js';
import { createFabEngine, createIso, MAT_NAMES } from '../core/ebw.js';
import { extractDevice } from '../core/device.js';
import { analyseFab, sampleChip, G0_4, E as QE, N_REF } from '../core/fabmodel.js';
import { createChipSession, sweepSchedule, scheduleSummary, PROBES } from '../core/measure.js';
import { squaresBetween } from '../core/fem.js';
import { densityFromQ, fermiEnergyEV, diracVoltage, trapDensity } from '../core/transport.js';
import { newInstanceCode } from '../core/rng.js';
import EX_TWO from '../../examples/two-terminal.json';
import EX_HALL from '../../examples/hall-bar.json';

export function startApp(env = { mode: 'standalone' }) {
const MODULE = env.mode === 'module' || env.mode === 'plugin';
const EXAMPLES = {
  two: { name: 'Two-terminal graphene device (SiO₂ back gate)', file: 'two-terminal.json', recipe: EX_TWO },
  hall: { name: 'Graphene bar with voltage arms (four-probe)', file: 'hall-bar.json', recipe: EX_HALL },
};

// ------------------------------------------------------------------ settings (teaching options)
const SETTINGS_KEY = 'gfet-settings';
const DEFAULTS = { allowReveal: true, showHelper: true, showBand: true, showMaps: true, breakdown: true, csvModel: false };
const url = new URLSearchParams(MODULE ? '' : location.search);
let settings = { ...DEFAULTS };
try { Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); } catch { /* private mode */ }
const URLMAP = { reveal: 'allowReveal', helper: 'showHelper', band: 'showBand', maps: 'showMaps', breakdown: 'breakdown', csvmodel: 'csvModel' };
for (const [k, s] of Object.entries(URLMAP)) if (url.has(k)) settings[s] = url.get(k) !== '0';
const LOCKED = url.get('lock') === '1';
const saveSettings = () => { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* ignore */ } };

// ------------------------------------------------------------------ state
const app = {
  recipe: null, recipeName: '', engine: null, dev: null, fab: null,
  chipCode: '', chip: null, S: null,
  probes: {}, wiring: null, nsq: NaN,
  runs: [], runCount: 0, job: null, revealed: false, last: null, hoverRun: null,
  pick: null,   // a point picked on the transfer curve: {run, i, map}; the maps show it instead of the live reading
};

const view = createDeviceView($('viewCanvas'), { onProbe: setProbe, onHover: (t) => { $('viewInfo').textContent = t || viewModeInfo(); } });
const iso = createIso($('isoCanvas'));
const tc = createTransferPlot($('tcCanvas'), { onPick: (p) => pickPoint(p) });
const band = createBandPlot($('bandCanvas'));
let viewMode = 'top';

// ------------------------------------------------------------------ 1. device
function loadRecipe(json, name) {
  let rec = json;
  if (typeof json === 'string') { try { rec = JSON.parse(json); } catch (e) { toast('This file is not JSON: ' + e.message); return; } }
  if (!rec || !rec.substrate || !Array.isArray(rec.steps)) { toast('Not an EBL Workbench recipe: it needs "substrate" and "steps" (Fab Studio → Download recipe).', 5000); return; }
  stopRun();
  $('busy').hidden = false;
  setTimeout(() => {
    try {
      const engine = createFabEngine();
      const flow = engine.replay(rec.substrate, rec.steps);
      buildFrom(engine.state, flow, rec, name, { source: 'file' });
    } catch (e) {
      console.error(e); toast('The recipe could not be replayed: ' + e.message, 6000);
    } finally { $('busy').hidden = true; }
  }, 30);
}
// Plugin: the device Fab Studio holds right now (its own voxel grid, so layout-dose exposures are exact)
function loadFromFab() {
  const snap = env.host?.fabSnapshot?.();
  if (!snap || !snap.state?.grid) { toast('Fab Studio has no sample yet: build one and run a process there.'); return; }
  if (!snap.recipe.steps.length) { toast('Fab Studio has no process steps yet.'); return; }
  if (snap.state.D < 3) { toast('This Fab Studio sample is a 2D cut. Transport needs a top view: use a 3D sample (a device area in 3D, or a free sample).', 7000); return; }
  stopRun();
  $('busy').hidden = false;
  setTimeout(() => {
    try { buildFrom(snap.state, snap.flow, snap.recipe, `Fab Studio · ${snap.name}`, { source: 'fab', version: snap.version }); }
    catch (e) { console.error(e); toast('The device could not be read: ' + e.message, 6000); }
    finally { $('busy').hidden = true; }
  }, 30);
}
function buildFrom(state, flow, rec, name, origin) {
  const dev = extractDevice({ state }, flow);
  Object.assign(app, { recipe: rec, recipeName: name, engine: { state }, origin, dev, fab: analyseFab(rec, dev), probes: {}, wiring: null, nsq: NaN, runs: [], revealed: false, last: null, pick: null });
  forgetCleared();
  $('fileName').textContent = name;
  view.setDevice(dev);
  iso.setState(state); iso.invalidate?.();
  renderDevice();
  if (dev.ok) newChip(url.get('chip') && !app._chipFromUrl ? (app._chipFromUrl = true, url.get('chip').toUpperCase()) : null);
  else { app.S = null; app.chip = null; $('chipRow').hidden = true; }
  if (dev.safeGateV) { const v = Math.floor(Math.min(dev.safeGateV * 0.67, 30)); $('swStart').value = -v; $('swStop').value = v; }
  renderProbes(); renderAll(); fabStaleNote();
}
// module: has Fab Studio changed since this device was taken from it? Say so; never rebuild unasked
function fabStaleNote() {
  const el = $('fabStale'); if (!el) return;
  if (!MODULE) { el.innerHTML = ''; return; }
  const snap = env.host?.fabSnapshot?.({ peek: true });
  const stale = app.origin?.source === 'fab' && snap && snap.version !== app.origin.version;
  const none = !app.dev && snap && snap.recipe.steps.length;
  el.innerHTML = stale ? '<div class="note warn">Fab Studio has changed since this device was taken from it. <button class="btn small" id="btnFabStale">↻ Use the current flow</button></div>'
    : none ? '<div class="note info">Fab Studio has a process flow. <button class="btn small" id="btnFabStale">Take the device from Fab Studio</button></div>' : '';
  const b = $('btnFabStale'); if (b) b.onclick = loadFromFab;
}

function renderDevice() {
  const d = app.dev, sub = app.recipe.substrate;
  $('viewMsg').hidden = true;
  $('devSummary').innerHTML = `${app.recipe.steps.length} steps · sample ${(d.W * d.h / 1000).toFixed(2)} × ${(d.D * d.h / 1000).toFixed(2)} µm · ${d.h} nm voxels (${d.nmVert} nm high)`;
  $('flowList').innerHTML = (d.flow || []).map((f, i) => `<li class="${f.ok ? '' : 'bad'}" title="${esc(f.msg || f.error || '')}">${i + 1}. ${esc(stepLabel(f))}</li>`).join('');
  $('checks').innerHTML = d.checks.map((c) => `<div class="chk ${c.level}"><span class="ic">${c.level === 'ok' ? '✓' : c.level === 'warn' ? '!' : '✗'}</span><span><b>${esc(c.title)}.</b> ${esc(c.text)}</span></div>`).join('');
  $('card1').classList.toggle('done', d.ok);
  $('gateInfo').textContent = d.capMedian ? `${MAT_NAMES[d.gateMat.find((m, i) => d.gr[i] && m) || 7]} back gate, safe ±${d.safeGateV.toFixed(0)} V` : 'no gate';
  void sub;
}
function stepLabel(f) {
  const p = f.params || {};
  switch (f.type) {
    case 'deposit': return `Deposit ${MAT_NAMES[{ AU: 25, CR: 26, AL: 27, SIO2: 5, SI3N4: 6, POLYSI: 4, HFO2: 40, TIO2: 41 }[p.material]] || p.material} ${p.thickness} nm (${p.method})`;
    case 'transfer_2d': return `Transfer ${p.material === 'HBN_GRAPHENE_HBN' ? 'hBN/graphene/hBN' : p.material === 'MOS2' ? 'MoS₂' : 'graphene'}, ${p.flakeSize} nm flake`;
    case 'spinresist': return `Spin ${p.resist} ${p.thickness} nm`;
    case 'expose': return `Expose (EBL)${p.maskShapes ? `, ${p.maskShapes.length} shapes` : ''}`;
    case 'develop': return `Develop ${p.targetResist || ''} ${p.devTime || ''} s`;
    case 'descum': return `O₂ plasma ${p.time} s`;
    case 'etch_rie': return `RIE ${p.target} ${p.depth} nm`;
    case 'etch_wet': return `Wet etch ${p.target} ${p.depth} nm`;
    case 'strip': return 'Strip resist (lift-off)';
    case 'liftoff': return 'Lift-off';
    default: return f.type;
  }
}

function newChip(code) {
  if (!app.dev?.ok) return;
  stopRun();
  app.chipCode = code || newInstanceCode();
  app.chip = sampleChip(app.fab, app.chipCode);
  app.S = createChipSession(app.dev, app.chip);
  // breakdown switched off in Settings: the gate supply is clamped below the breakdown voltage instead
  const hold = app.S.hold;
  app.S.hold = (Vg, dt) => { if (!settings.breakdown && app.dev.vbdNom) Vg = Math.max(-app.dev.vbdNom * app.chip.ebdScale * 0.98, Math.min(app.dev.vbdNom * app.chip.ebdScale * 0.98, Vg)); return hold(Vg, dt); };
  app.revealed = false; app.last = null; app.bdSeen = 'intact';
  $('chipCode').textContent = app.chipCode; $('chipRow').hidden = false;
  rewire(); renderAll();
}
// Rebuild the sample: the recipe made again, a fresh chip (new doping, mobility, traps, an intact
// dielectric). The wiring and the runs so far are kept; each run says which chip it was measured on.
function rebuildSample() {
  if (!app.dev?.ok || app.job) return;
  $('busy').textContent = 'Rebuilding the sample…'; $('busy').hidden = false;
  setTimeout(() => { try { newChip(); toast(`Sample rebuilt from the recipe: chip ${app.chipCode}, dielectric intact.`); } finally { $('busy').hidden = true; $('busy').textContent = 'Rebuilding the device…'; } }, 40);
}
function chipState() {
  const S = app.S; view.setBreakdown(S ? S.bd : null); if (!S) return;
  const st = S.bd.state, el = $('chipState');
  el.className = 'bdstate ' + st;
  el.textContent = st === 'intact' ? 'dielectric intact' : st === 'soft' ? 'soft breakdown: leaking' : 'hard breakdown: dead';
  el.title = st === 'intact' ? `Breaks down near ${S.vbd.toFixed(0)} V` : `Broke down at ${S.bd.at.toFixed(1)} V`;
}

// ------------------------------------------------------------------ 2. wiring
function setProbe(k, pos) {
  if (pos && !(pos.e >= 0)) toast(`${k} is not on an electrode: put the needle on metal.`);
  app.probes = { ...app.probes, [k]: pos || undefined };
  if (!pos) delete app.probes[k];
  view.setPlacing(null);
  rewire(); renderProbes(); renderAll();
}
function rewire() {
  if (!app.S) { app.wiring = null; return; }
  const ok = {}; for (const k of PROBES) if (app.probes[k] && app.probes[k].e >= 0) ok[k] = app.probes[k];
  app.wiring = app.S.wire(ok);
  const s = ok.S, d = ok.D;
  app.nsq = s && d && s.e !== d.e ? squaresBetween(app.dev, s.e, d.e) : NaN;
  view.setProbes(app.probes);
}
function wiringState() {
  const p = app.probes, w = app.wiring, E = app.dev?.electrodes || [];
  const on = (k) => p[k] && p[k].e >= 0;
  const msgs = [];
  if (!on('S') || !on('D')) return { ready: false, msgs: [{ level: 'info', text: 'Place S and D on two electrodes to pass a current.' }] };
  if (p.S.e === p.D.e) return { ready: false, msgs: [{ level: 'fail', text: `S and D are on the same electrode (${E[p.S.e].name}): the current would only flow through the metal.` }] };
  const share = E[p.S.e].grPieces.some((g) => E[p.D.e].grPieces.includes(g));
  if (!share) return { ready: false, msgs: [{ level: 'fail', text: `${E[p.S.e].name} and ${E[p.D.e].name} are not joined by graphene: no current can flow.` }] };
  if (!w?.S || !w?.D) return { ready: false, msgs: [{ level: 'fail', text: 'A needle is off the metal.' }] };
  const v4 = on('V1') && on('V2');
  if (on('V1') !== on('V2')) msgs.push({ level: 'info', text: 'Place both V1 and V2 for the voltmeter reading.' });
  if (v4) {
    const same = (p.V1.e === p.S.e || p.V1.e === p.D.e) && (p.V2.e === p.S.e || p.V2.e === p.D.e);
    if (p.V1.e === p.V2.e) msgs.push({ level: 'warn', text: 'V1 and V2 are on the same electrode: the voltmeter reads (almost) zero.' });
    else if (same) msgs.push({ level: 'info', text: 'V1 and V2 sit on the current electrodes: V₁₂ is the two-probe voltage, contact resistance included. Four-probe needs voltage probes on separate electrodes along the channel.' });
    else msgs.push({ level: 'info', text: 'Four-probe: V₁₂ is the voltage along the channel between the voltage electrodes, without the contact resistance of S and D.' });
  }
  return { ready: true, v4, msgs };
}
function renderProbes() {
  const E = app.dev?.electrodes || [];
  const labels = { S: 'Source', D: 'Drain', V1: 'Voltmeter +', V2: 'Voltmeter −' };
  $('probes').innerHTML = PROBES.map((k) => {
    const p = app.probes[k];
    const info = !p ? `<span class="pinfo none">${labels[k]}: not placed</span>` : p.e >= 0 ? `<span class="pinfo">${labels[k]}: ${E[p.e].name} at (${(p.x / 1000).toFixed(2)}, ${(p.z / 1000).toFixed(2)}) µm</span>` : `<span class="pinfo" style="color:var(--fail)">${labels[k]}: off the metal</span>`;
    return `<span class="ptag ${k}">${k}</span>${info}<span class="row" style="gap:.25rem;flex-wrap:nowrap;"><button class="btn small place${view.placing === k ? ' on' : ''}" data-place="${k}">Place</button>${p ? `<button class="btn small" data-lift="${k}" title="Lift the needle">✕</button>` : ''}</span>`;
  }).join('');
  for (const b of $('probes').querySelectorAll('[data-place]')) b.onclick = () => { const k = b.dataset.place; view.setPlacing(view.placing === k ? null : k); if (viewMode === '3d') setViewMode('top'); renderProbes(); };
  for (const b of $('probes').querySelectorAll('[data-lift]')) b.onclick = () => setProbe(b.dataset.lift, null);
}
function autoWire() {
  const d = app.dev; if (!d) return;
  const E = d.electrodes.filter((e) => e.touches);
  if (E.length < 2) { toast('Fewer than two electrodes touch the graphene.'); return; }
  // S and D: the two contacted electrodes furthest apart; V1, V2: two others between them, else the S/D pads
  let a = E[0], b = E[1], best = -1;
  for (const e1 of E) for (const e2 of E) { const dd = (e1.cx - e2.cx) ** 2 + (e1.cz - e2.cz) ** 2; if (dd > best && e1.grPieces.some((g) => e2.grPieces.includes(g))) { best = dd; a = e1; b = e2; } }
  if (a.cx > b.cx) [a, b] = [b, a];
  const mid = E.filter((e) => e !== a && e !== b).sort((p, q) => p.cx - q.cx);
  const spot = (e, f) => { // a metal cell of the electrode near a fraction along its width, at mid height
    const cells = e.cells; let bestC = cells[0], bd = Infinity; const tx = e.bb[0] + f * (e.bb[2] - e.bb[0]), tz = (e.bb[1] + e.bb[3]) / 2;
    for (const c of cells) { const x = c % d.W, z = (c / d.W) | 0, dist = (x - tx) ** 2 + (z - tz) ** 2; if (dist < bd) { bd = dist; bestC = c; } }
    return { x: ((bestC % d.W) + 0.5) * d.h, z: (((bestC / d.W) | 0) + 0.5) * d.h, e: e.id };
  };
  app.probes = { S: spot(a, 0.3), D: spot(b, 0.7) };
  if (mid.length >= 2) { app.probes.V1 = spot(mid[0], 0.5); app.probes.V2 = spot(mid[mid.length - 1], 0.5); }
  else { app.probes.V1 = spot(a, 0.7); app.probes.V2 = spot(b, 0.3); }
  view.setPlacing(null); rewire(); renderProbes(); renderAll();
}

function bias() {
  const mode = $('biasMode').value, v = parseFloat($('biasVal').value), c = parseFloat($('compVal').value);
  return mode === 'I' ? { mode, value: (Number.isFinite(v) ? v : 100) * 1e-9, compliance: Number.isFinite(c) ? c : 2 }
    : { mode, value: (Number.isFinite(v) ? v : 10) * 1e-3, compliance: (Number.isFinite(c) ? c : 100) * 1e-6 };
}
function syncBiasLabels(changed) {
  const I = $('biasMode').value === 'I';
  $('biasLabel').textContent = I ? 'Current (nA)' : 'Voltage (mV)';
  $('compLabel').textContent = I ? 'Compliance (V)' : 'Compliance (µA)';
  if (changed) { $('biasVal').value = I ? 100 : 10; $('compVal').value = I ? 2 : 100; }
}

// ------------------------------------------------------------------ 3. sweep
function sweepParams() {
  const n = (id, d) => { const v = parseFloat($(id).value); return Number.isFinite(v) ? v : d; };
  return { start: n('swStart', -30), stop: n('swStop', 30), step: Math.max(0.01, Math.abs(n('swStep', 0.5))), dwell: Math.max(0.01, n('swDwell', 0.2)), sweeps: Math.max(1, Math.min(50, Math.round(n('swN', 1)))), preHold: Math.max(0, n('swHold', 0)), loop: $('swLoop').checked };
}
function renderSweepSummary() {
  const sw = sweepParams(), s = scheduleSummary(sw), d = app.dev;
  const mm = (t) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`;
  let html = `${s.points} points · ${mm(s.seconds)} min on the chip · ${s.rate.toPrecision(2)} V/s`;
  const vmax = Math.max(Math.abs(sw.start), Math.abs(sw.stop));
  if (app.S) { const f = app.S.fieldAt(vmax).worst; if (f) html += ` · up to ${(f.E / 1e8).toFixed(1)} MV/cm in the ${esc(f.name)} (breaks near ${(app.dev.stackLayers.find((l) => l.name === f.name)?.ebd / 1e8 || 0).toFixed(1)} MV/cm)`; }
  if (d?.vbdNom && vmax > d.vbdNom * 0.92) html += `<div class="note fail">±${vmax} V is at or beyond the breakdown voltage of the gate dielectric (≈ ${d.vbdNom.toFixed(0)} V): this will almost certainly destroy the chip.</div>`;
  else if (d?.safeGateV && vmax > d.safeGateV) html += `<div class="note warn">Beyond the safe range (±${d.safeGateV.toFixed(0)} V): the dielectric may break down.</div>`;
  $('swSummary').innerHTML = html;
}

// ------------------------------------------------------------------ 4. measure
function startRun() {
  const ws = wiringState();
  if (!app.S || !ws.ready) { toast(ws.msgs?.[0]?.text || 'Load a working device first.'); return; }
  if (app.S.broken) { breakdownNotice(); return; }
  if (app.S.bd.state === 'soft' && !app._measureLeaky) {
    openModal(`<h2>The gate dielectric is leaking</h2><p>This chip had a soft breakdown at ${app.S.bd.at.toFixed(1)} V: a leakage path from the gate into the graphene. Every reading now carries a gate current, and the leak grows if the field gets close to breakdown again. The curves are no longer those of the device.</p><p>Rebuild the sample for clean data, or measure the broken chip on purpose (to see what leakage does).</p>
      <div class="actions"><button class="btn" id="mAnyway">Measure anyway</button><button class="btn primary" id="mRebuild">Rebuild the sample</button></div>`, (m) => {
      m.querySelector('#mRebuild').onclick = () => { closeModal(); rebuildSample(); };
      m.querySelector('#mAnyway').onclick = () => { closeModal(); app._measureLeaky = true; startRun(); app._measureLeaky = false; };
    });
    return;
  }
  const sw = sweepParams(), pts = sweepSchedule(sw);
  const run = { id: ++app.runCount, color: RUN_COLORS[(app.runCount - 1) % RUN_COLORS.length], chip: app.chipCode, sw, bias: bias(), probes: JSON.parse(JSON.stringify(app.probes)), electrodes: Object.fromEntries(PROBES.filter((k) => app.probes[k]).map((k) => [k, app.dev.electrodes[app.probes[k].e]?.name])), nsq: app.nsq, pts: [], show: true, t0: app.S.t, S: app.S };
  forgetCleared(); unpick(); app.runs.push(run);
  app.job = { run, pts, i: -1, paused: false, simDebt: 0, lastWall: performance.now(), holdLeft: sw.preHold };
  // the gate goes to the start voltage (ramped at the sweep rate, not recorded)
  app.S.hold(sw.start, Math.abs(sw.start - app.S.Vg) / Math.max(1e-6, sw.step / sw.dwell));
  setRunButtons(); renderRuns();
  requestAnimationFrame(tick);
}
function tick() {
  const J = app.job; if (!J) return;
  if (J.paused) { J.lastWall = performance.now(); return; }
  const now = performance.now(), speed = +$('speed').value;
  const budget = 28, t0 = now;
  J.simDebt += speed > 0 ? ((now - J.lastWall) / 1000) * speed : Infinity;
  J.lastWall = now;
  const sw = J.run.sw, S = app.S;
  // the initial hold at the start voltage
  if (J.holdLeft > 0) {
    const dt = Math.min(J.holdLeft, speed > 0 ? J.simDebt : J.holdLeft);
    if (dt > 0) { S.hold(sw.start, dt); J.holdLeft -= dt; J.simDebt -= dt; }
    status(`Holding at ${sw.start} V before the sweep: ${J.holdLeft.toFixed(1)} s left`);
    if (J.holdLeft > 1e-9) { requestAnimationFrame(tick); return; }
  }
  let did = 0;
  while (J.i + 1 < J.pts.length && J.simDebt >= sw.dwell && performance.now() - t0 < budget) {
    const p = J.pts[++J.i];
    S.hold(p.Vg, sw.dwell); J.simDebt -= sw.dwell;
    if (S.broken) { breakdown(p.Vg); return; }
    const r = S.read(app.wiring, J.run.bias);
    J.run.pts.push({ ...p, t: S.t - J.run.t0, I: r.I, Vsd: r.Vsd, V12: r.V12, IG: r.IG, bd: r.state, comp: r.inCompliance, nCh: r.nCh, EF: r.EFch, VD: r.VD, nT: r.nT, gLeak: r.gLeak });
    if (r.state === 'soft' && app.bdSeen === 'intact') { app.bdSeen = 'soft'; J.run.softAt = p.Vg; toast(`Soft breakdown at ${p.Vg.toFixed(1)} V: the gate dielectric leaks (I_G = ${si(r.IG, 'A')}). The run goes on; rebuild the sample for clean data.`, 6000); chipState(); }
    app.last = { ...r, Vg: p.Vg, run: J.run };
    did++;
  }
  if (speed === 0) J.simDebt = 0;
  if (did) { renderLive(); }
  $('prog').style.width = `${(100 * (J.i + 1)) / J.pts.length}%`;
  if (J.i + 1 >= J.pts.length) { finishRun(); return; }
  const p = J.pts[Math.max(0, J.i)];
  status(`Run ${J.run.id}: sweep ${p.sweep}/${sw.sweeps} ${p.dir > 0 ? '→' : '←'} · V_g = ${p.Vg.toFixed(2)} V · ${J.i + 1}/${J.pts.length} points · t = ${(S.t - J.run.t0).toFixed(0)} s on the chip`);
  requestAnimationFrame(tick);
}
function finishRun() {
  const J = app.job; app.job = null;
  status(`Run ${J.run.id} done: ${J.run.pts.length} points in ${(app.S.t - J.run.t0).toFixed(0)} s on the chip.`);
  // the gate returns to 0 V and the chip rests a minute before anything else
  app.S.hold(0, 60);
  setRunButtons(); renderRuns(); renderAll();
}
function stopRun() {
  if (!app.job) return;
  const J = app.job; app.job = null;
  status(`Run ${J.run.id} stopped after ${J.run.pts.length} points.`);
  if (app.S && !app.S.broken) app.S.hold(0, 60);
  setRunButtons(); renderRuns(); renderAll();
}
function breakdown(Vg) {
  const J = app.job; app.job = null;
  app.bdSeen = 'hard';
  setRunButtons(); renderRuns(); renderAll();
  status(`Run ${J.run.id}: hard breakdown of the gate dielectric at ${Vg.toFixed(1)} V.`);
  breakdownNotice();
}
function breakdownNotice() {
  const S = app.S, f = S.fieldAt(S.bd.at ?? S.vbd);
  openModal(`<h2>Gate dielectric breakdown</h2>
    <p>At V_g = ${(S.bd.at ?? 0).toFixed(1)} V the field in the ${esc(f.worst.name)} (${(f.worst.E / 1e8).toFixed(1)} MV/cm) passed its breakdown strength on this chip (${(f.worst.Ebd / 1e8).toFixed(1)} MV/cm). A conducting path has burnt through the dielectric and the gate is shorted to the graphene: the gate supply sits at its current limit and the gate no longer acts. This chip is ruined.</p>
    <p>${esc(app.dev.mainStack)}: breakdown expected near ${app.dev.vbdNom.toFixed(0)} V (this chip: ${S.vbd.toFixed(0)} V). Stay within the safe range shown in the sweep panel.</p>
    <div class="actions"><button class="btn" data-close>Close</button><button class="btn primary" id="mNew">Rebuild the sample</button></div>`, (m) => { m.querySelector('#mNew').onclick = () => { closeModal(); rebuildSample(); }; });
}
function singleRead() {
  const ws = wiringState();
  if (!app.S || !ws.ready) { toast(ws.msgs?.[0]?.text || 'Load a working device first.'); return; }
  if (app.job) return;
  const Vg = parseFloat($('oneVg').value) || 0;
  if (app.S.broken) { breakdownNotice(); return; }
  // ramp the gate at 10 V/s in 0.5 V steps, then let it settle for a second
  { const v0 = app.S.Vg, n = Math.ceil(Math.abs(Vg - v0) / 0.5); for (let k = 1; k <= n && !app.S.broken; k++) app.S.hold(v0 + ((Vg - v0) * k) / n, 0.05); }
  app.S.hold(Vg, 1);
  if (app.S.broken) { app.job = { run: { id: '—' } }; breakdown(Vg); return; }
  const r = app.S.read(app.wiring, bias());
  let run = app.runs.find((x) => x.single && x.chip === app.chipCode);
  if (!run) { run = { id: ++app.runCount, single: true, color: RUN_COLORS[(app.runCount - 1) % RUN_COLORS.length], chip: app.chipCode, bias: bias(), probes: JSON.parse(JSON.stringify(app.probes)), electrodes: {}, nsq: app.nsq, pts: [], show: true, t0: app.S.t, sw: null, S: app.S }; forgetCleared(); app.runs.push(run); }
  run.pts.push({ Vg, dir: 1, sweep: run.pts.length + 1, t: app.S.t - run.t0, I: r.I, Vsd: r.Vsd, V12: r.V12, IG: r.IG, bd: r.state, comp: r.inCompliance, nCh: r.nCh, EF: r.EFch, VD: r.VD, nT: r.nT, gLeak: r.gLeak });
  if (r.state === 'soft' && app.bdSeen === 'intact') { app.bdSeen = 'soft'; toast(`Soft breakdown at ${Vg.toFixed(1)} V: the gate dielectric leaks. Rebuild the sample for clean data.`, 6000); }
  app.last = { ...r, Vg, run };
  renderRuns(); renderAll();
}
function setRunButtons() {
  const running = !!app.job;
  $('btnRun').disabled = running; $('btnStop').disabled = !running; $('btnPause').disabled = !running;
  $('btnPause').textContent = app.job?.paused ? '▶ Resume' : '❚❚ Pause';
  $('btnOne').disabled = running; $('btnNewChip').disabled = running; $('btnRebuild').disabled = running;
  if (!running) $('prog').style.width = '0%';
}
const status = (t) => { $('runStatus').textContent = t; };
function renderRuns() {
  $('runs').innerHTML = app.runs.map((r, i) => `<div class="run"><input type="checkbox" data-show="${i}" ${r.show ? 'checked' : ''} title="Show this run"><span class="row" style="gap:.35rem;flex-wrap:nowrap;min-width:0;"><span class="sw" style="background:${r.color}"></span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">Run ${r.id} · ${r.single ? `${r.pts.length} single reading${r.pts.length === 1 ? '' : 's'}` : `${r.sw.start}→${r.sw.stop} V, ${r.sw.sweeps}×`} · chip ${r.chip}</span></span><span class="hint">${r.pts.length} pts</span><span class="x" data-del="${i}" title="Delete this run">✕</span></div>`).join('');
  for (const c of $('runs').querySelectorAll('[data-show]')) c.onchange = () => { app.runs[+c.dataset.show].show = c.checked; renderPlots(); };
  for (const x of $('runs').querySelectorAll('[data-del]')) x.onclick = () => { const r = app.runs[+x.dataset.del]; if (app.job && app.job.run === r) return; if (app.pick?.run === r) app.pick = null; app.runs.splice(+x.dataset.del, 1); renderRuns(); renderAll(); };
}

// ------------------------------------------------------------------ plots
function qtyOf(p, run, qty, unit) {
  const g = (G) => (unit === 'g0' ? G / G0_4 : G * 1e6);
  switch (qty) {
    case 'G2': return g(p.I / p.Vsd);
    case 'R2': return p.Vsd / p.I / 1e3;
    case 'G4': return g(p.I / p.V12);
    case 'R4': return p.V12 / p.I / 1e3;
    case 'S2': return g((p.I / p.Vsd) * run.nsq);
    case 'IG': return Number.isFinite(p.IG) ? Math.abs(p.IG) * 1e9 : NaN;
    default: return NaN;
  }
}
function renderPlots() {
  const qty = $('qtySel').value, unit = $('unitSel').value;
  $('unitSel').disabled = qty === 'R2' || qty === 'R4' || qty === 'IG';
  const G = unit === 'g0' ? '4e²/h' : 'µS';
  const yLabel = { G2: `G (${G})`, R2: 'R (kΩ)', G4: `G₄ₚ (${G})`, R4: 'R₄ₚ (kΩ)', S2: `σ (${G})`, IG: '|I_G| (nA)' }[qty];
  const series = app.runs.filter((r) => r.show).map((r) => ({ run: r, color: r.color, label: `Run ${r.id}`, single: r.single, pts: r.pts.map((p, i) => ({ i, Vg: p.Vg, dir: p.dir, sweep: p.sweep, y: qtyOf(p, r, qty, unit) })) }));
  const fmt = (v) => (qty === 'IG' ? `${v.toPrecision(3)} nA` : qty[0] === 'R' ? `${v.toPrecision(4)} kΩ` : `${v.toPrecision(4)} ${G}`);
  const ref = qty === 'S2' ? { y: unit === 'g0' ? 1 : G0_4 * 1e6, label: 'σ_min ≈ 4e²/h' } : null;
  const sw = sweepParams();
  tc.set({ series, pick: app.pick && { run: app.pick.run, i: app.pick.i }, yLabel, fmt, ref, xr: [Math.min(sw.start, sw.stop), Math.max(sw.start, sw.stop)] });
  const any = series.some((s) => s.pts.some((p) => Number.isFinite(p.y)));
  $('tcMsg').hidden = any;
  $('tcMsg').textContent = !app.runs.length ? 'No measurement yet.' : (qty === 'G4' || qty === 'R4') && !any ? 'No voltmeter reading: place V1 and V2.' : qty === 'S2' && !any ? 'L/W unknown: place S and D.' : 'No measurement shown.';
  // bands
  $('bandMsg').hidden = settings.showBand; $('bandCanvas').style.visibility = settings.showBand ? 'visible' : 'hidden';
  if (settings.showBand && app.dev?.capMedian && app.chip) {
    const C = app.dev.capMedian, last = app.last;
    const nT = app.S ? trapDensity(app.S.traps) : 0, Vg = last ? last.Vg : app.S ? app.S.Vg : 0;
    const nCh = last ? last.nCh : densityFromQ((C * Vg) / QE - app.chip.nImp - nT, C);
    band.set({
      EF: fermiEnergyEV(nCh), n: nCh, Vg, ePud: fermiEnergyEV(app.chip.n0),
      xr: [Math.min(sw.start, sw.stop), Math.max(sw.start, sw.stop)],
      ideal: (v) => fermiEnergyEV(densityFromQ((C * v) / QE, C)),
      traces: app.runs.filter((r) => r.show && !r.single).map((r) => ({ color: r.color, pts: r.pts.map((p) => ({ Vg: p.Vg, EF: p.EF, dir: p.dir, sweep: p.sweep })) })),
    });
    $('bandInfo').textContent = `E_F = ${fermiEnergyEV(nCh) >= 0 ? '+' : ''}${(fermiEnergyEV(nCh) * 1000).toFixed(0)} meV at ${Vg.toFixed(1)} V`;
  } else { band.set(null); $('bandInfo').textContent = ''; }
}

// ------------------------------------------------------------------ field view
function setViewMode(m) {
  if ((m === 'phi' || m === 'j' || m === 'n') && !settings.showMaps) { toast('The field maps are switched off in Settings.'); return; }
  viewMode = m;
  for (const b of $('viewSeg').querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === m);
  const is3d = m === '3d';
  $('isoCanvas').style.display = is3d ? 'block' : 'none'; $('viewCanvas').style.display = is3d ? 'none' : 'block';
  if (is3d) { iso.draw(); } else { view.setMode(m); pushField(); }
  $('viewInfo').textContent = viewModeInfo();
}
// a click on the transfer curve: that reading's maps. They are not stored but solved again (a few ms): the
// sheet at that point's gate voltage and trapped charge, on the chip and with the wiring of its run.
function pickPoint(sel) {
  const run = sel?.run, p = run?.pts[sel.i];
  if (!p) return;
  if (!settings.showMaps) { toast('The field maps are switched off in Settings.'); return; }
  if (p.bd === 'hard' || !run.S) { toast('No maps for this reading: the chip was dead (hard breakdown).'); return; }
  const ok = {}; for (const k of PROBES) if (run.probes[k] && run.probes[k].e >= 0) ok[k] = run.probes[k];
  const map = run.S.mapAt(p.Vg, p.nT, p.gLeak || 0, run.S.wire(ok));
  if (!map) { toast('No maps for this reading.'); return; }
  app.pick = { run, i: sel.i, map };
  if (viewMode === 'top' || viewMode === '3d') setViewMode('phi'); else { pushField(); $('viewInfo').textContent = viewModeInfo(); }
  renderPlots();
}
function unpick() {
  if (!app.pick) return;
  app.pick = null; pushField(); $('viewInfo').textContent = viewModeInfo(); renderPlots();
}
function viewModeInfo() {
  if (!app.dev) return '';
  const L = app.S?.last;
  if (viewMode === '3d') return 'drag to rotate, scroll to zoom';
  if (viewMode === 'top') return `${app.dev.electrodes.length} electrodes · FEM mesh ${app.dev.W} × ${app.dev.D} elements of ${app.dev.h} nm`;
  if (app.pick) { const { run, i, map } = app.pick, p = run.pts[i]; return `Run ${run.id}, point ${i + 1} of ${run.pts.length}: V_g = ${p.Vg.toFixed(2)} V${run.single ? '' : `, sweep ${p.sweep} ${p.dir < 0 ? 'back' : 'forward'}`} · solved again (${map.iters} CG iterations)`; }
  if (!L) return 'take a reading to see the fields';
  return `at V_g = ${L.Vg.toFixed(2)} V · FEM ${app.S.fem.n} unknowns, ${L.iters} CG iterations`;
}
function pushField() {
  $('btnLive').hidden = !app.pick || viewMode === 'top' || viewMode === '3d';
  if (app.pick) { const p = app.pick.run.pts[app.pick.i]; view.setField({ fem: app.pick.map.fem, sheet: app.pick.map.sheet, vScale: Math.abs(p.Vsd) || 1 }); return; }
  const S = app.S, L = S?.last, r = app.last;
  if (!S || !L || !r) { view.setField(null); return; }
  view.setField({ fem: S.fem, sheet: S.sheet, vScale: Math.abs(r.Vsd) || 1 });
}

// ------------------------------------------------------------------ physics column
function renderReadout() {
  const r = app.last, rows = [];
  if (!r) rows.push(['', '<span class="hint">no reading yet</span>']);
  else {
    rows.push(['V_g', `${r.Vg.toFixed(2)} V`], ['I', si(r.I, 'A')], ['V_SD', si(r.Vsd, 'V')], ['V₁₂', Number.isFinite(r.V12) ? si(r.V12, 'V') : '—']);
    rows.push(['R₂ₚ = V_SD / I', si(r.Vsd / r.I, 'Ω')], ['G₂ₚ', `${si(r.I / r.Vsd, 'S')} = ${(r.I / r.Vsd / G0_4).toFixed(2)}·4e²/h`]);
    if (Number.isFinite(r.V12)) rows.push(['R₄ₚ = V₁₂ / I', si(r.V12 / r.I, 'Ω')]);
    rows.push(['I_G (gate)', Number.isFinite(r.IG) ? si(r.IG, 'A') : '—']);
    if (app.S) { const f = app.S.fieldAt(r.Vg).worst; if (f) rows.push([`E in ${f.name}`, `<span style="color:${f.E > 0.8 * f.Ebd ? 'var(--fail)' : f.E > 0.5 * f.Ebd ? 'var(--warn)' : 'inherit'}">${(f.E / 1e8).toFixed(2)} MV/cm (${Math.round((100 * f.E) / f.Ebd)} % of E_bd)</span>`]); }
    if (r.state && r.state !== 'intact') rows.push(['', `<span style="color:var(--fail)">${r.state === 'soft' ? 'soft breakdown: the gate leaks' : 'hard breakdown'}</span>`]);
    if (r.inCompliance) rows.push(['', '<span style="color:var(--fail)">in compliance: reading clipped</span>']);
    if (settings.showBand) {
      rows.push(['n (channel)', `${r.nCh >= 0 ? '' : '−'}${(Math.abs(r.nCh) / 1e16).toFixed(3)}·10¹² cm⁻²`, true]);
      rows.push(['E_F (channel)', `${(r.EFch * 1000).toFixed(0)} meV`, true]);
    }
  }
  $('readout').innerHTML = rows.map(([k, v, model]) => `<span class="k">${k}</span><span class="v${model ? ' model' : ''}">${v}</span>`).join('');
}
function renderDevInfo() {
  const d = app.dev;
  if (!d) { $('devInfo').innerHTML = '<span class="hint">—</span><span></span>'; return; }
  const C = d.capMedian, rows = [];
  rows.push(['Gate stack', `<span style="font:inherit;white-space:normal;">${esc(d.mainStack || '—')}</span>`]);
  if (C) {
    rows.push(['C_g', `${(C * 1e5).toFixed(2)} nF/cm²`], ['n per volt', `${(C / QE / 1e15).toFixed(3)}·10¹¹ cm⁻²/V`]);
    if (d.stackLayers.filter((l) => !l.gate).length > 1) rows.push(['', `<span class="hint" style="white-space:normal;font:inherit;">1/C = ${d.stackLayers.filter((l) => !l.gate).map((l) => `${l.tNm.toFixed(0)} nm/(ε₀·${l.eps})`).join(' + ')}</span>`]);
    for (const l of d.stackLayers.filter((q) => !q.gate)) rows.push([`E_bd ${l.name}`, `${(l.ebd / 1e8).toFixed(1)} MV/cm (κ ${l.eps}, ${l.tNm.toFixed(0)} nm)`]);
    rows.push(['Breakdown', `≈ ${d.vbdNom.toFixed(0)} V (safe ±${d.safeGateV.toFixed(0)} V)${app.S ? `; this chip ${app.S.vbd.toFixed(0)} V` : ''}`]);
  }
  rows.push(['Graphene', `${d.grAreaUm2.toFixed(2)} µm²`]);
  const p = app.probes;
  if (Number.isFinite(app.nsq)) rows.push([`L/W (${d.electrodes[p.S.e].name}→${d.electrodes[p.D.e].name})`, `${app.nsq.toFixed(3)} □`]);
  for (const e of d.electrodes) rows.push([e.name, `${e.stack.map((l) => `${MAT_NAMES[l.m]} ${l.nm.toFixed(0)}`).join(' / ')} nm${e.contactUm2 ? `, ${e.contactUm2.toFixed(2)} µm² on graphene` : e.edgeUm ? `, edge ${e.edgeUm.toFixed(2)} µm` : ', off the graphene'}`]);
  $('devInfo').innerHTML = rows.map(([k, v]) => `<span class="k">${k}</span><span class="v" style="font-size:.8rem;white-space:normal;">${v}</span>`).join('');
}
function renderModel() {
  $('modelCard').innerHTML = `<h3>The model <span class="q" data-tip="What the simulation computes, step by step. The numbers that describe this chip (doping, mobility, traps, contacts) come from the recipe and vary from chip to chip; they are typical literature values, not a calibration of any one cleanroom.">?</span></h3>
  <details class="fold" open><summary>Gate and carriers</summary>
  <p>The gate charges the graphene like a capacitor. Several dielectrics in the stack act in series:</p>
  <div class="eq">1/C<sub>g</sub> = Σ t<sub>i</sub> / (ε<sub>0</sub>ε<sub>i</sub>)</div>
  <p>Charge balance, with the residual doping n<sub>imp</sub>, the trapped charge n<sub>t</sub> and the quantum capacitance of the Dirac cone:</p>
  <div class="eq">C<sub>g</sub>V<sub>g</sub>/e = n + n<sub>imp</sub> + n<sub>t</sub> + C<sub>g</sub>E<sub>F</sub>(n)/e²</div>
  <div class="eq">E<sub>F</sub> = sgn(n)·ħv<sub>F</sub>√(π|n|)</div>
  <p>The Dirac point (n = 0) lies at V<sub>D</sub> = e(n<sub>imp</sub>+n<sub>t</sub>)/C<sub>g</sub>; p-type doping puts it at positive V<sub>g</sub>.</p></details>
  <details class="fold"><summary>Conductivity</summary>
  <div class="eq">σ = [ 1/(eμ<sub>C</sub>√(n²+n<sub>0</sub>²)) + ρ<sub>LA</sub> + ρ<sub>sr</sub> ]<sup>−1</sup></div>
  <p>Matthiessen's rule: the scattering mechanisms add. Charged impurities, corrugation and the remote surface phonons of the dielectric give mobilities that do not depend on n; they combine as</p>
  <div class="eq">1/μ<sub>C</sub> = 1/μ<sub>imp</sub> + 1/μ<sub>corr</sub> + 1/μ<sub>SPP</sub></div>
  <p>The graphene's own acoustic phonons (ρ<sub>LA</sub> ≈ 50 Ω) and short-range defects (ρ<sub>sr</sub>) give a resistivity that does not depend on n. Electron–hole puddles (n<sub>0</sub>) keep σ finite at the Dirac point: σ<sub>min</sub> ≈ 4e²/h.</p></details>
  <details class="fold"><summary>Hysteresis</summary>
  <p>Traps near the graphene (water, oxide defects) take up a share α of the gate charge, with delays of seconds (τ<sub>fast</sub>) and minutes (τ<sub>slow</sub>):</p>
  <div class="eq">dn<sub>t</sub>/dt = (αC<sub>g</sub>V<sub>g</sub>/e − n<sub>t</sub>)/τ</div>
  <p>The trapped charge screens the gate. Sweeping up, the traps still hold the charge of the negative gate: the Dirac point appears earlier than sweeping down.</p></details>
  <details class="fold"><summary>Breakdown of the gate dielectric</summary>
  <p>The same displacement D = C<sub>g</sub>V<sub>g</sub> crosses every layer of the stack, so each carries the field</p>
  <div class="eq">E<sub>i</sub> = C<sub>g</sub>V<sub>g</sub> / (ε<sub>0</sub>ε<sub>i</sub>)</div>
  <p>A high-κ layer carries a small field, so the low-κ (or weak) layer breaks first. Breakdown strengths: SiO₂ ≈ 10, Si₃N₄ ≈ 8, hBN ≈ 8, HfO₂ ≈ 5, TiO₂ ≈ 1.5 MV/cm (≈ ±8 % from chip to chip).</p>
  <p>Past it a conducting path burns through at one spot. <b>Soft breakdown</b>: a leak of ~10 nS from the gate into the graphene — a gate current I<sub>G</sub> flows and part of it comes out at the source, so the curves are distorted; the path grows while the field stays high. <b>Hard breakdown</b>: a short; the gate supply hits its current limit and the gate no longer acts. Either way, rebuild the sample.</p></details>
  <details class="fold"><summary>Contacts and the FEM</summary>
  <p>The current spreads through the graphene and the metal, two sheets joined where the metal lies on the graphene by the contact resistivity ρ<sub>c</sub> (Ω·µm²). The finite-element model solves</p>
  <div class="eq">∇·(σ∇φ) = 0</div>
  <p>with one square element per voxel column of the rebuilt device. Graphene under a contact is doped by the metal, and the doping fades into the channel over ≈ 60 nm.</p></details>`;
}
const LOCK = '● ● ●';
function renderHidden() {
  const c = app.chip, f = app.fab;
  if (!c) { $('hiddenCard').innerHTML = '<h3>This chip</h3><p class="hint">Load a working device.</p>'; return; }
  const show = app.revealed;
  const v = (s) => (show ? `<td class="v">${s}</td>` : `<td class="v locked">${LOCK}</td>`);
  const VD0 = diracVoltage(app.dev, c, 0);
  const rows = [
    ['Residual doping n<sub>imp</sub>', `${(c.nImp / 1e16).toFixed(2)}·10¹² cm⁻² (V<sub>D</sub> ≈ ${VD0.toFixed(1)} V)`],
    ['μ<sub>imp</sub> (charged impurities)', `${c.muParts.imp.toFixed(0)} cm²/Vs`],
    ['μ<sub>corr</sub> (corrugation)', `${c.muParts.corr.toPrecision(2)} cm²/Vs`],
    ['μ<sub>SPP</sub> (dielectric phonons)', Number.isFinite(c.muParts.spp) ? `${c.muParts.spp.toPrecision(2)} cm²/Vs` : 'none'],
    ['ρ<sub>LA</sub> (acoustic phonons)', `${c.rhoLA.toFixed(0)} Ω (μ ${c.muParts.la.toPrecision(2)} at 10¹²)`],
    ['ρ<sub>sr</sub> (short-range)', `${c.rhoShort.toFixed(0)} Ω`],
    ['→ μ at 10¹² cm⁻²', `${c.muEffRef.toFixed(0)} cm²/Vs`],
    ['σ<sub>min</sub>', `${(c.sigmaMin / G0_4).toFixed(2)}·4e²/h`],
    ['Puddles n<sub>0</sub>', `${(c.n0 / 1e16).toFixed(3)}·10¹² cm⁻²`],
    ['Trap share α', `${c.alpha.toFixed(3)}`],
    ['τ<sub>fast</sub> / τ<sub>slow</sub>', `${c.tauFast.toFixed(1)} s / ${c.tauSlow.toFixed(0)} s`],
    ['Contact ρ<sub>c</sub>', `${(c.rhoC * 1e12).toFixed(0)} Ω·µm²`],
    ['Doping under the metal', `${(c.pUnder / 1e16).toFixed(1)}·10¹² cm⁻² ${c.pUnder >= 0 ? 'holes' : 'electrons'}`],
    ['Breakdown', `${(app.dev.vbdNom * c.ebdScale).toFixed(0)} V`],
  ];
  const hasData = app.runs.some((r) => r.pts.length >= 10);
  const btn = !settings.allowReveal ? '<p class="hint">Revealing is switched off for this session.</p>'
    : show ? '<button class="btn small" id="btnHide">Hide again</button>'
    : `<button class="btn small" id="btnReveal" ${hasData ? '' : 'disabled'}>Reveal</button> <span class="hint">${hasData ? 'compare with your own analysis first' : 'measure first'}</span>`;
  $('hiddenCard').innerHTML = `<h3>This chip <span class="q" data-tip="The properties of this chip, set by how it was made (substrate, resist residue, contact cleaning, contact metal) plus a chip-to-chip spread. They are hidden: find them from your measurements (the Dirac point, the minimum conductivity, the slope, the hysteresis), then compare.">?</span></h3>
    <table class="hid">${rows.map(([k, s]) => `<tr><td>${k}</td>${v(s)}</tr>`).join('')}</table><div style="margin-top:.45rem;">${btn}</div>
    ${show ? `<details class="fold" open style="margin-top:.45rem;"><summary>Why: from the recipe</summary><ul>${f.reasons.map((r) => `<li>${esc(r.text)}</li>`).join('')}</ul><p class="hint">Typical literature values, with a chip-to-chip spread; not a calibration of any one cleanroom.</p></details>` : ''}`;
  $('btnReveal') && ($('btnReveal').onclick = () => { app.revealed = true; renderHidden(); });
  $('btnHide') && ($('btnHide').onclick = () => { app.revealed = false; renderHidden(); });
}
// a first analysis of the latest run: Dirac points, hysteresis, field-effect mobility
function renderHelper() {
  const card = $('helperCard');
  if (!settings.showHelper) { card.hidden = true; return; }
  card.hidden = false;
  const run = [...app.runs].reverse().find((r) => !r.single && r.pts.length > 10);
  if (!run || !app.dev?.capMedian) { card.innerHTML = '<h3>Analysis</h3><p class="hint">After a run: the Dirac points, the hysteresis and the field-effect mobility.</p>'; return; }
  const C = app.dev.capMedian, lastSweep = Math.max(...run.pts.map((p) => p.sweep));
  const legs = [1, -1].map((dir) => run.pts.filter((p) => p.sweep === lastSweep && p.dir === dir));
  const rows = [];
  const vd = legs.map((leg) => { if (leg.length < 5) return NaN; const m = leg.reduce((a, b) => (b.Vsd / b.I > a.Vsd / a.I ? b : a)); return m.Vg; });
  const dirName = run.sw.stop >= run.sw.start ? ['up', 'down'] : ['down', 'up'];
  if (Number.isFinite(vd[0])) rows.push([`V_D sweeping ${dirName[0]}`, `${vd[0].toFixed(1)} V`]);
  if (Number.isFinite(vd[1])) rows.push([`V_D sweeping ${dirName[1]}`, `${vd[1].toFixed(1)} V`]);
  if (Number.isFinite(vd[0]) && Number.isFinite(vd[1])) rows.push(['Hysteresis ΔV_D', `${Math.abs(vd[1] - vd[0]).toFixed(1)} V`]);
  const vdm = vd.filter(Number.isFinite); if (vdm.length) rows.push(['n_imp ≈ C·V_D/e', `${((C * (vdm.reduce((a, b) => a + b) / vdm.length)) / QE / 1e16).toFixed(2)}·10¹² cm⁻²`]);
  // μ_FE = (L/W)(1/C) max|dG/dVg| on the first leg, two-probe (contacts included → a lower bound)
  const leg = legs[0];
  if (leg.length > 6 && Number.isFinite(run.nsq)) {
    let best = 0;
    for (let i = 2; i < leg.length - 2; i++) { const dG = leg[i + 2].I / leg[i + 2].Vsd - leg[i - 2].I / leg[i - 2].Vsd, dV = leg[i + 2].Vg - leg[i - 2].Vg; if (dV) best = Math.max(best, Math.abs(dG / dV)); }
    rows.push(['μ_FE (two-probe)', `${((run.nsq * best) / C * 1e4).toFixed(0)} cm²/Vs`]);
  }
  const gmin = Math.min(...leg.map((p) => p.I / p.Vsd));
  if (Number.isFinite(run.nsq)) rows.push(['σ_min (two-probe)', `${((gmin * run.nsq) / G0_4).toFixed(2)}·4e²/h`]);
  card.innerHTML = `<h3>Analysis <span class="q" data-tip="Read off Run ${run.id}, last sweep. V_D: where the two-probe resistance peaks. μ_FE = (L/W)(1/C_g)·max|dG/dV_g|. Both two-probe numbers include the contact resistance, so μ_FE and σ_min come out too low. Four-probe data avoid that.">?</span></h3>
    <div class="readout">${rows.map(([k, v]) => `<span class="k">${k}</span><span class="v">${v}</span>`).join('')}</div><p class="hint" style="margin-top:.35rem;">Run ${run.id}, sweep ${lastSweep}. Two-probe values include the contacts: μ_FE is then a lower bound.</p>`;
}

function renderCards() {
  const d = app.dev, ok = !!(d && d.ok && app.S);
  $('card2').classList.toggle('off', !ok);
  const ws = ok ? wiringState() : { ready: false, msgs: [] };
  $('card2').classList.toggle('done', ok && ws.ready);
  $('card3').classList.toggle('off', !(ok && ws.ready));
  $('card4').classList.toggle('off', !(ok && ws.ready));
  $('card3').classList.toggle('done', ok && ws.ready);
  $('card4').classList.toggle('done', app.runs.some((r) => r.pts.length));
  $('wireNote').innerHTML = (ws.msgs || []).map((m) => `<div class="note ${m.level}">${esc(m.text)}</div>`).join('');
  $('btnRun').disabled = !(ok && ws.ready) || !!app.job;
}
function renderLive() {
  chipState();
  renderPlots(); renderReadout(); pushField();
  $('viewInfo').textContent = viewModeInfo();
  if (app.last) tc.setLive(null);
}
function renderAll() {
  chipState();
  renderCards(); renderSweepSummary(); renderPlots(); renderReadout(); renderDevInfo(); renderHidden(); renderHelper(); pushField();
  $('viewInfo').textContent = viewModeInfo();
  if (viewMode === '3d') iso.draw();
}

// ------------------------------------------------------------------ export
function exportCsv() {
  const runs = app.runs.filter((r) => r.pts.length);
  if (!runs.length) { toast('Nothing measured yet.'); return; }
  const d = app.dev, lines = [];
  lines.push(`# Graphene FET transport lab — measured transfer curves`);
  lines.push(`# exported ${new Date().toISOString()}`);
  lines.push(`# recipe: ${app.recipeName}`);
  if (d?.capMedian) lines.push(`# gate stack: ${d.mainStack}; C_g = ${(d.capMedian * 1e5).toFixed(3)} nF/cm^2 (${(d.capMedian / QE / 1e15).toFixed(4)}e11 cm^-2/V)`);
  for (const r of runs) {
    lines.push(`# run ${r.id}: chip ${r.chip}; probes ${PROBES.filter((k) => r.probes[k]).map((k) => `${k}=${r.electrodes[k] || d.electrodes[r.probes[k].e]?.name || '?'}(${(r.probes[k].x / 1000).toFixed(3)},${(r.probes[k].z / 1000).toFixed(3)} um)`).join(' ')}; bias ${r.bias.mode === 'I' ? `I = ${si(r.bias.value, 'A')}` : `V = ${si(r.bias.value, 'V')}`}; ${r.single ? 'single readings' : `sweep ${r.sw.start} to ${r.sw.stop} V, step ${r.sw.step} V, dwell ${r.sw.dwell} s, ${r.sw.sweeps} sweep(s)${r.sw.loop ? ' (loops)' : ''}`}; L/W(S-D) = ${Number.isFinite(r.nsq) ? r.nsq.toFixed(4) : 'n/a'}`);
  }
  const head = ['run', 'sweep', 'direction', 't_s', 'Vg_V', 'I_A', 'V_SD_V', 'V_12_V', 'G_2p_S', 'R_2p_Ohm', 'G_4p_S', 'R_4p_Ohm', 'compliance', 'I_G_A', 'dielectric'];
  if (settings.csvModel) head.push('n_channel_cm-2', 'EF_channel_eV');
  lines.push(head.join(','));
  for (const r of runs) for (const p of r.pts) {
    const row = [r.id, p.sweep, p.dir > 0 ? 'fwd' : 'bwd', p.t.toFixed(2), p.Vg.toFixed(4), p.I.toExponential(6), p.Vsd.toExponential(6), Number.isFinite(p.V12) ? p.V12.toExponential(6) : '', (p.I / p.Vsd).toExponential(6), (p.Vsd / p.I).toExponential(6), Number.isFinite(p.V12) ? (p.I / p.V12).toExponential(6) : '', Number.isFinite(p.V12) ? (p.V12 / p.I).toExponential(6) : '', p.comp ? 1 : 0, Number.isFinite(p.IG) ? p.IG.toExponential(4) : '', p.bd || 'intact'];
    if (settings.csvModel) row.push((p.nCh / 1e4).toExponential(5), p.EF.toFixed(5));
    lines.push(row.join(','));
  }
  const base = (app.recipeName || 'graphene-fet').replace(/\.json$/i, '').replace(/[^\w.-]+/g, '_');
  download(`${base}_chip-${app.chipCode}.csv`, lines.join('\n') + '\n');
}

// ------------------------------------------------------------------ settings and help
function openSettings() {
  const ck = (k, label, tip) => `<label class="check"><input type="checkbox" data-k="${k}" ${settings[k] ? 'checked' : ''} ${LOCKED ? 'disabled' : ''}><span>${label}${tip ? `<br><span class="hint">${tip}</span>` : ''}</span></label>`;
  openModal(`<h2>Settings</h2>
    <h4>Teaching options</h4>
    ${LOCKED ? '<p class="hint">These options were set by the link you opened (lock=1) and cannot be changed here.</p>' : ''}
    ${ck('allowReveal', 'Allow revealing the chip\'s hidden parameters', 'After a measurement, a Reveal button shows doping, mobility terms, traps and contacts, with the reasons from the recipe.')}
    ${ck('showHelper', 'Show the analysis helper', 'Dirac points, hysteresis and field-effect mobility read off the last run. Switch off when students should do this themselves.')}
    ${ck('showBand', 'Show the band diagram and the model readings (n, E_F)', 'These are model quantities; they also show where the Dirac point is.')}
    ${ck('showMaps', 'Show the FEM field maps (potential, current, carriers)')}
    ${ck('breakdown', 'The gate dielectric can break down (soft leak or hard short)', 'Off: the gate supply is clamped just below the breakdown voltage instead.')}
    ${ck('csvModel', 'Include the model columns (n, E_F) in the CSV export')}
    <h4>Chip</h4>
    <div class="row"><span>Chip code</span><input class="field" id="setChip" style="width:7rem;" value="${esc(app.chipCode)}" ${app.dev?.ok ? '' : 'disabled'}><button class="btn small" id="setChipGo" ${app.dev?.ok ? '' : 'disabled'}>Use this chip</button></div>
    <p class="hint">The same recipe and chip code always give the same chip. For a class: give everyone the same code (or none, for a different chip each).</p>
    <h4>Links for a class</h4>
    <p class="hint">Add to the page address, e.g. <code>?reveal=0&amp;helper=0&amp;lock=1</code>. Keys: reveal, helper, band, maps, breakdown, csvmodel (1 or 0), chip=CODE, example=two|hall, lock=1.</p>
    <div class="actions"><button class="btn primary" data-close>Close</button></div>`, (m) => {
    for (const c of m.querySelectorAll('[data-k]')) c.onchange = () => { settings[c.dataset.k] = c.checked; saveSettings(); applySettings(); };
    m.querySelector('#setChipGo').onclick = () => { const v = m.querySelector('#setChip').value.trim().toUpperCase(); if (v) { newChip(v); closeModal(); } };
  });
}
function applySettings() {
  if (!settings.showMaps && ['phi', 'j', 'n'].includes(viewMode)) setViewMode('top');
  for (const b of $('viewSeg').querySelectorAll('button')) if (['phi', 'j', 'n'].includes(b.dataset.v)) b.disabled = !settings.showMaps;
  renderAll();
}
function openHelp() {
  openModal(`<h2>Graphene FET — transport lab</h2>
    <p>Measure the gate-dependent conductance of a graphene field-effect transistor that you designed and "made" in <b>EBL Workbench</b>.</p>
    <h4>How to</h4>
    <p><b>1 · Device</b> — load the recipe (Fab Studio → Download recipe). The app rebuilds the device with the Workbench's fab engine and checks it: graphene, electrodes touching it, a current path, the gate dielectric and its breakdown.<br>
    <b>2 · Wiring</b> — put the needles S, D (current) and V1, V2 (voltmeter) on the electrodes: <b>Place</b>, then click on metal; drag to move. Choose the source (current or voltage) and its compliance.<br>
    <b>3 · Gate sweep</b> — start, stop, step, dwell per point, number of sweeps.<br>
    <b>4 · Measure</b> — Run. Each run is kept; export them as CSV for your analysis.</p>
    <h4>What is simulated</h4>
    <p>The transfer curve comes from a finite-element solution of the current through the graphene and the metal, on the rebuilt device (one element per voxel column). Doping, mobility (Matthiessen's rule over impurities, corrugation, dielectric and acoustic phonons), puddles, trap hysteresis and contact resistance follow from the recipe, with a chip-to-chip spread. Room temperature, small bias (linear response), diffusive transport.</p>
    <p class="hint">The material parameters are typical literature values, not a calibration of any one cleanroom. Devices much shorter than the mean free path (clean, encapsulated graphene) are partly ballistic, which this diffusive model does not include.</p>
    <h4>Mouse</h4>
    <p>Device view: click to place a needle, drag a needle to move it, hover for the position and the local field. 3D: drag to rotate, scroll to zoom. Transfer curve: hover for the values.</p>
    <div class="actions"><button class="btn primary" data-close>Close</button></div>`);
}

// ------------------------------------------------------------------ wiring up the page
installTips();
renderModel();
for (const [k, ex] of Object.entries(EXAMPLES)) $('exampleSel').insertAdjacentHTML('beforeend', `<option value="${k}">${esc(ex.name)}</option>`);
$('exampleSel').onchange = () => { const ex = EXAMPLES[$('exampleSel').value]; if (ex) loadRecipe(JSON.parse(JSON.stringify(ex.recipe)), ex.file); $('exampleSel').value = ''; };
const pick = () => $('fileIn').click();
$('btnLoad').onclick = pick; $('btnLoad2').onclick = pick;
$('fileIn').onchange = async () => { const f = $('fileIn').files[0]; if (f) loadRecipe(await f.text(), f.name); $('fileIn').value = ''; };
const drop = $('drop');
for (const el of [drop, $('viewBody')]) {
  el.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('hot'); });
  el.addEventListener('dragleave', () => drop.classList.remove('hot'));
  el.addEventListener('drop', async (e) => { e.preventDefault(); drop.classList.remove('hot'); const f = e.dataTransfer.files[0]; if (f) loadRecipe(await f.text(), f.name); });
}
$('btnNewChip').onclick = () => newChip();
$('btnRebuild').onclick = rebuildSample;
$('btnAutoWire').onclick = autoWire;
$('btnClearWire').onclick = () => { app.probes = {}; view.setPlacing(null); rewire(); renderProbes(); renderAll(); };
$('biasMode').onchange = () => { syncBiasLabels(true); renderAll(); };
for (const id of ['swStart', 'swStop', 'swStep', 'swDwell', 'swN', 'swHold', 'swLoop']) $(id).addEventListener('input', () => { renderSweepSummary(); renderPlots(); });
$('btnRun').onclick = startRun;
$('btnStop').onclick = stopRun;
$('btnPause').onclick = () => { if (!app.job) return; app.job.paused = !app.job.paused; setRunButtons(); if (!app.job.paused) { app.job.lastWall = performance.now(); requestAnimationFrame(tick); } };
$('btnOne').onclick = singleRead;
// Clear the graph (both buttons): all runs go, numbering and colours start again. For a few seconds the
// buttons offer Undo. Only the record is cleared: the chip keeps its trapped charge.
function setClearButtons(undo) {   // (no module-level consts here: it can run before this point, from buildFrom)
  const CLEAR_LABEL = { btnClearPlot: 'Clear', btnClearRuns: 'Clear runs' };
  for (const id in CLEAR_LABEL) { $(id).textContent = undo ? '↶ Undo clear' : CLEAR_LABEL[id]; $(id).classList.toggle('undo', !!undo); }
}
function clearRuns() {
  if (app.cleared) { undoClear(); return; }
  if (app.job) { toast('Stop the run before clearing the graph.'); return; }
  if (!app.runs.length) { toast('The graph is already empty.'); return; }
  app.cleared = { runs: app.runs, runCount: app.runCount, last: app.last };
  app.runs = []; app.runCount = 0; app.last = null; app.pick = null;
  renderRuns(); renderAll(); setClearButtons(true);
  clearTimeout(clearRuns._t); clearRuns._t = setTimeout(forgetCleared, 8000);
}
function undoClear() {
  const c = app.cleared; forgetCleared();
  if (!c || app.job || app.runs.length) return;   // something new was measured meanwhile: keep it
  Object.assign(app, { runs: c.runs, runCount: c.runCount, last: c.last });
  renderRuns(); renderAll();
}
function forgetCleared() { clearTimeout(clearRuns._t); app.cleared = null; setClearButtons(false); }
$('btnClearPlot').onclick = clearRuns; $('btnClearRuns').onclick = clearRuns;
$('btnExport').onclick = exportCsv; $('btnExport2').onclick = exportCsv;
$('btnSettings').onclick = openSettings;
$('btnHelp').onclick = openHelp; $('brand').onclick = openHelp;
$('qtySel').onchange = renderPlots; $('unitSel').onchange = renderPlots;
for (const b of $('viewSeg').querySelectorAll('button')) b.onclick = () => setViewMode(b.dataset.v);
$('btnLive').onclick = unpick;
$('showMesh').onchange = () => view.setMesh($('showMesh').checked);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { view.setPlacing(null); renderProbes(); closeModal(); unpick(); } });
let rz = 0;
window.addEventListener('resize', () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { view.draw(); tc.draw(); band.draw(); if (viewMode === '3d') iso.draw(); }); });

syncBiasLabels(false);
renderProbes(); applySettings();
if (MODULE) {
  $('btnFromFab').hidden = false;
  $('brand').innerHTML = 'Graphene FET <small>transport lab · in EBL Workbench</small>';
  $('viewMsg').textContent = 'Take the device from Fab Studio (button above), load a recipe, or pick an example.';
  $('btnFromFab').onclick = loadFromFab;
} else {
  // start: an example from the URL, else the two-terminal example
  const exKey = url.get('example') || 'two';
  if (EXAMPLES[exKey]) loadRecipe(JSON.parse(JSON.stringify(EXAMPLES[exKey].recipe)), EXAMPLES[exKey].file);
  if (url.get('auto') === '1') setTimeout(() => { autoWire(); if (url.get('run') === '1') { $('speed').value = '0'; startRun(); } }, 600);
  if (url.get('view')) setTimeout(() => setViewMode(url.get('view')), 900);
  // screenshots of the lower part of the physics column (tests)
  if (url.get('physScroll')) setTimeout(() => { $('physCol').scrollTop = 1e5; if (url.get('reveal1') === '1') { app.revealed = true; renderHidden(); $('physCol').scrollTop = 1e5; } }, +url.get('physScroll'));
}
const redraw = () => { view.draw(); tc.draw(); band.draw(); if (viewMode === '3d') iso.draw(); };
const api = { app, settings, loadRecipe, loadFromFab, autoWire, startRun, setViewMode, newChip, redraw, pick: pickPoint, unpick, locatePoint: (run, i) => tc.locate(run, i),
  // the module became visible: take Fab Studio's device the first time, else only say if it changed
  show() { if (MODULE && !app.dev) { const snap = env.host?.fabSnapshot?.({ peek: true }); if (snap && snap.recipe.steps.length && snap.state?.D >= 3) loadFromFab(); } fabStaleNote(); requestAnimationFrame(redraw); } };
window.__gfet = api;
return api;
}
