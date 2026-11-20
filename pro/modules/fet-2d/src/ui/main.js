// 2D FET — the app (graphene, hBN/graphene/hBN, or MoS₂: the texts and the physics follow the channel
// material of the device, app.dev.kind). Four steps on the left (device, wiring, sweep, measure), the device and
// its fields with the transfer curve and the bands in the middle, the physics on the right.
// One code for two homes: startApp({mode: 'standalone'}) on its own page (standalone.js), and
// startApp({mode: 'module', host}) inside EBL Workbench's Modules tab, as module fet-2d (module.js),
// where the device can come straight from Fab Studio's current flow.

import { $, esc, si, fix, sci, toast, installTips, openModal, closeModal, download } from './util.js';
import { createDeviceView, PROBE_COLORS } from './deviceview.js';
import { createTransferPlot, createBandPlot, RUN_COLORS } from './plots.js';
import { theoryHtml } from './theory.js';
import { mountTheorySims } from './theorysims.js';
import { tex, eqBox, mathify } from './math.js';
const R = String.raw;   // formulas in math.js's notation
void tex;
import { createFabEngine, createIso, MAT_NAMES } from '../core/ebw.js';
import { extractDevice } from '../core/device.js';
import { analyseFab, sampleChip, contactGrade, G0_4, E as QE, N_REF } from '../core/fabmodel.js';
import { createChipSession, sweepSchedule, scheduleSummary, PROBES } from '../core/measure.js';
import { squaresBetween } from '../core/fem.js';
import { fermiEnergyEV, diracVoltage, trapDensity, channelState, KT_EV } from '../core/transport.js';
import { newInstanceCode } from '../core/rng.js';
import EX_TWO from '../../examples/two-terminal.json';
import EX_HALL from '../../examples/hall-bar.json';
import EX_BN from '../../examples/hbn-graphene-hbn.json';
import EX_MOS2 from '../../examples/mos2-transistor.json';

export function startApp(env = { mode: 'standalone' }) {
const MODULE = env.mode === 'module' || env.mode === 'plugin';
const EXAMPLES = {
  two: { name: 'Graphene, two-terminal (SiO₂ back gate)', file: 'two-terminal.json', recipe: EX_TWO },
  hall: { name: 'Graphene bar with voltage arms (four-probe)', file: 'hall-bar.json', recipe: EX_HALL },
  bn: { name: 'hBN/graphene/hBN bar, edge contacts', file: 'hbn-graphene-hbn.json', recipe: EX_BN },
  mos2: { name: 'MoS₂ transistor, monolayer (Au contacts)', file: 'mos2-transistor.json', recipe: EX_MOS2 },
};

// ------------------------------------------------------------------ settings (teaching options)
const SETTINGS_KEY = 'gfet-settings';
const DEFAULTS = { allowReveal: true, showHelper: true, showBand: true, showMaps: true, breakdown: true, badContacts: true, csvModel: false };
const P_BAD_CONTACT = 0.1;   // per electrode: with four electrodes about one chip in three has a bad contact
const url = new URLSearchParams(MODULE ? '' : location.search);
let settings = { ...DEFAULTS };
try { Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); } catch { /* private mode */ }
const URLMAP = { reveal: 'allowReveal', helper: 'showHelper', band: 'showBand', maps: 'showMaps', breakdown: 'breakdown', badcontacts: 'badContacts', csvmodel: 'csvModel' };
for (const [k, s] of Object.entries(URLMAP)) if (url.has(k)) settings[s] = url.get(k) !== '0';
const LOCKED = url.get('lock') === '1';
const saveSettings = () => { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* ignore */ } };

// ------------------------------------------------------------------ state
const app = {
  recipe: null, recipeName: '', engine: null, dev: null, fab: null,
  chipCode: '', chip: null, S: null,
  chips: [],   // every chip built from this device's recipe: {n, code, chip, S, revealed}; one is in the probe station
  probes: {}, wiring: null, nsq: NaN,
  runs: [], runCount: 0, job: null, revealed: false, last: null, hoverRun: null,
  pick: null,   // a point picked on the transfer curve: {run, i, map}; the maps show it instead of the live reading
};

// the channel material of the device in hand
const isTmd = () => app.dev?.kind === 'tmd';
const chName = () => app.dev?.chName || 'graphene';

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
  const dev = extractDevice({ state }, flow, rec);
  Object.assign(app, { recipe: rec, recipeName: name, engine: { state }, origin, dev, fab: analyseFab(rec, dev), probes: {}, wiring: null, nsq: NaN, runs: [], revealed: false, last: null, pick: null, chips: [], S: null, chip: null });
  forgetCleared();
  $('fileName').textContent = name;
  view.setDevice(dev);
  iso.setState(state); iso.invalidate?.();
  renderDevice();
  if (dev.ok) newChip(url.get('chip') && !app._chipFromUrl ? (app._chipFromUrl = true, url.get('chip').toUpperCase()) : null);
  else { app.S = null; app.chip = null; $('chipRow').hidden = true; }
  if (dev.safeGateV) { const v = Math.floor(Math.min(dev.safeGateV * 0.67, 30)); $('swStart').value = -v; $('swStop').value = v; }
  materialSetup();
  renderProbes(); renderAll(); fabStaleNote();
}
// what follows the channel material: the source (a transistor is measured at a fixed V_SD, on a log
// scale; graphene with a small current, on a linear one), and the texts that name the material
function materialSetup() {
  const tm = isTmd(), ch = chName();
  if (app.uiKind !== app.dev.kind) {
    app.uiKind = app.dev.kind;
    $('biasMode').value = tm ? 'V' : 'I'; syncBiasLabels(true);
    if (tm) $('biasVal').value = 100;
    $('tcLog').checked = tm; $('qtySel').value = tm ? 'ID' : 'G2';
    if (tm) $('unitSel').value = 'uS';
  }
  for (const o of $('unitSel').options) if (o.value === 'g0') o.disabled = tm;
  const T = { top: `Seen from above: ${ch}, electrodes, probes`, phi: `FEM: electric potential in the ${ch} and the metal`, j: `FEM: current density in the ${ch}`, n: `Carrier density in the ${ch} (model)` };
  for (const b of $('viewSeg').querySelectorAll('button')) if (T[b.dataset.v]) b.title = T[b.dataset.v];
  $('bandTip').setAttribute('data-tip', tm
    ? '<b>Left:</b> the conduction and valence bands of MoS₂ around the gap, with the Fermi level E_F (red). The valence band is full; electrons appear in the conduction band when E_F comes up to its edge E_c.<br><br><b>Right:</b> E_F − E_c against the gate voltage, as the run goes. Below threshold E_F moves through the gap (slowly, where interface traps hold it); above threshold it stays close to the band edge, because the band takes up charge easily. The dashed curve is MoS₂ without donors and traps.<br><br>These are model quantities, not measured ones.'
    : '<b>Left:</b> the Dirac cone of graphene, E = ±ħv_F|k|, filled with electrons up to the Fermi level E_F (shaded). The grey band around E = 0 is the spread of the charge puddles.<br><br><b>Right:</b> E_F against the gate voltage, as the run goes. E_F = 0 (the Dirac point) is where the conductance is lowest. The dashed curve is ideal, undoped graphene without traps: the measured curve is shifted by the residual doping and, between the forward and backward sweeps, by the trapped charge.<br><br>These are model quantities, not measured ones.');
  renderModel();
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
    case 'transfer_2d': return `Transfer ${p.material === 'HBN_GRAPHENE_HBN' ? 'hBN/graphene/hBN' : p.material === 'MOS2' ? 'MoS₂' : 'graphene'}, ${p.form === 'film' ? 'continuous film' : p.flakeSize + ' nm flake'}`;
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

// Build a chip: the recipe made once more. Every chip built is kept in the list of chips, with its own
// doping, mobility, traps, contacts (now and then a bad one) and history; any of them can be put back
// under the needles. A chip code that is already in the list selects that chip.
function newChip(code) {
  if (!app.dev?.ok) return;
  stopRun();
  code = code || newInstanceCode();
  let c = app.chips.find((x) => x.code === code);
  if (!c) {
    const chip = sampleChip(app.fab, code, { nElec: app.dev.electrodes.length, pBad: settings.badContacts ? P_BAD_CONTACT : 0 });
    const S = createChipSession(app.dev, chip);
    S.bdSeen = 'intact';
    // breakdown switched off in Settings: the gate supply is clamped below the breakdown voltage instead
    const hold = S.hold;
    S.hold = (Vg, dt) => { if (!settings.breakdown && app.dev.vbdNom) Vg = Math.max(-app.dev.vbdNom * chip.ebdScale * 0.98, Math.min(app.dev.vbdNom * chip.ebdScale * 0.98, Vg)); return hold(Vg, dt); };
    c = { n: app.chips.length + 1, code, chip, S, revealed: false };
    app.chips.push(c);
  }
  selectChip(c);
}
function selectChip(c) {
  if (app.job) { toast('Stop the run before changing chips.'); return; }
  const cur = app.chips.find((x) => x.S === app.S); if (cur) cur.revealed = app.revealed;
  Object.assign(app, { chipCode: c.code, chip: c.chip, S: c.S, revealed: c.revealed, last: null, pick: null });
  $('chipCode').textContent = `${c.n} · ${c.code}`; $('chipRow').hidden = false;
  rewire(); renderAll();
}
function renderChips() {
  const el = $('chipList'); if (!el) return;
  el.hidden = app.chips.length < 2;
  el.innerHTML = app.chips.map((c, i) => {
    const st = c.S.bd.state, runs = app.runs.filter((r) => r.S === c.S && r.pts.length).length;
    return `<div class="chipitem${c.S === app.S ? ' on' : ''}" data-chip="${i}" title="${c.S === app.S ? 'This chip is under the needles' : 'Put this chip under the needles'}"><span class="dot ${st}"></span><span>Chip ${c.n} · <code>${esc(c.code)}</code></span><span class="hint">${st === 'intact' ? '' : st === 'soft' ? 'leaking · ' : 'dead · '}${runs ? `${runs} run${runs > 1 ? 's' : ''}` : 'not measured'}</span></div>`;
  }).join('');
  for (const d of el.querySelectorAll('[data-chip]')) d.onclick = () => { const c = app.chips[+d.dataset.chip]; if (c.S !== app.S) selectChip(c); };
}
// Build: the recipe made again, one more chip in the list (new doping, mobility, traps and contacts, an
// intact dielectric). The wiring and the runs so far are kept; each run says which chip it was measured on.
function rebuildSample() {
  if (!app.dev?.ok || app.job) return;
  $('busy').textContent = 'Building a chip…'; $('busy').hidden = false;
  setTimeout(() => { try { newChip(); toast(`Chip ${app.chips.length} built from the recipe (${app.chipCode}): a fresh chip, dielectric intact. The earlier chips are kept in the list.`, 4500); } finally { $('busy').hidden = true; $('busy').textContent = 'Rebuilding the device…'; } }, 40);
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
  if (!share) return { ready: false, msgs: [{ level: 'fail', text: `${E[p.S.e].name} and ${E[p.D.e].name} are not joined by ${chName()}: no current can flow.` }] };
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
  if (E.length < 2) { toast(`Fewer than two electrodes touch the ${chName()}.`); return; }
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
    openModal(`<h2>The gate dielectric is leaking</h2><p>This chip had a soft breakdown at ${app.S.bd.at.toFixed(1)} V: a leakage path from the gate into the ${chName()}. Every reading now carries a gate current, and the leak grows if the field gets close to breakdown again. The curves are no longer those of the device.</p><p>Build a new chip for clean data, or measure the broken chip on purpose (to see what leakage does).</p>
      <div class="actions"><button class="btn" id="mAnyway">Measure anyway</button><button class="btn primary" id="mRebuild">Build a new chip</button></div>`, (m) => {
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
    if (r.state === 'soft' && app.S.bdSeen === 'intact') { app.S.bdSeen = 'soft'; J.run.softAt = p.Vg; toast(`Soft breakdown at ${p.Vg.toFixed(1)} V: the gate dielectric leaks (I_G = ${si(r.IG, 'A')}). The run goes on; build a new chip for clean data.`, 6000); chipState(); }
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
  app.S.bdSeen = 'hard';
  setRunButtons(); renderRuns(); renderAll();
  status(`Run ${J.run.id}: hard breakdown of the gate dielectric at ${Vg.toFixed(1)} V.`);
  breakdownNotice();
}
function breakdownNotice() {
  const S = app.S, f = S.fieldAt(S.bd.at ?? S.vbd);
  openModal(`<h2>Gate dielectric breakdown</h2>
    <p>At V_g = ${(S.bd.at ?? 0).toFixed(1)} V the field in the ${esc(f.worst.name)} (${(f.worst.E / 1e8).toFixed(1)} MV/cm) passed its breakdown strength on this chip (${(f.worst.Ebd / 1e8).toFixed(1)} MV/cm). A conducting path has burnt through the dielectric and the gate is shorted to the graphene: the gate supply sits at its current limit and the gate no longer acts. This chip is ruined.</p>
    <p>${esc(app.dev.mainStack)}: breakdown expected near ${app.dev.vbdNom.toFixed(0)} V (this chip: ${S.vbd.toFixed(0)} V). Stay within the safe range shown in the sweep panel.</p>
    <div class="actions"><button class="btn" data-close>Close</button><button class="btn primary" id="mNew">Build a new chip</button></div>`, (m) => { m.querySelector('#mNew').onclick = () => { closeModal(); rebuildSample(); }; });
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
  if (r.state === 'soft' && app.S.bdSeen === 'intact') { app.S.bdSeen = 'soft'; toast(`Soft breakdown at ${Vg.toFixed(1)} V: the gate dielectric leaks. Build a new chip for clean data.`, 6000); }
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
    case 'ID': return Math.abs(p.I) * 1e9;
    default: return NaN;
  }
}
function renderPlots() {
  const qty = $('qtySel').value, unit = $('unitSel').value;
  $('unitSel').disabled = qty === 'R2' || qty === 'R4' || qty === 'IG' || qty === 'ID';
  const tm = isTmd(), log = $('tcLog').checked;
  const G = unit === 'g0' ? '4e²/h' : 'µS';
  const yLabel = { G2: `G (${G})`, R2: 'R (kΩ)', G4: `G₄ₚ (${G})`, R4: 'R₄ₚ (kΩ)', S2: `σ (${G})`, IG: 'gate current (nA)', ID: 'current (nA)' }[qty];
  const series = app.runs.filter((r) => r.show).map((r) => ({ run: r, color: r.color, label: `Run ${r.id}`, single: r.single, pts: r.pts.map((p, i) => ({ i, Vg: p.Vg, dir: p.dir, sweep: p.sweep, y: qtyOf(p, r, qty, unit) })) }));
  const fmt = (v) => (qty === 'IG' || qty === 'ID' ? si(v * 1e-9, 'A') : qty[0] === 'R' ? `${v.toPrecision(4)} kΩ` : `${v.toPrecision(4)} ${G}`);
  const ref = qty === 'S2' && !tm ? { y: unit === 'g0' ? 1 : G0_4 * 1e6, label: 'σ_min ≈ 4e²/h' } : null;
  const sw = sweepParams();
  tc.set({ series, log, pick: app.pick && { run: app.pick.run, i: app.pick.i }, yLabel, fmt, ref, xr: [Math.min(sw.start, sw.stop), Math.max(sw.start, sw.stop)] });
  const any = series.some((s) => s.pts.some((p) => Number.isFinite(p.y)));
  $('tcMsg').hidden = any;
  $('tcMsg').textContent = !app.runs.length ? 'No measurement yet.' : (qty === 'G4' || qty === 'R4') && !any ? 'No voltmeter reading: place V1 and V2.' : qty === 'S2' && !any ? 'L/W unknown: place S and D.' : 'No measurement shown.';
  // bands
  $('bandMsg').hidden = settings.showBand; $('bandCanvas').style.visibility = settings.showBand ? 'visible' : 'hidden';
  if (settings.showBand && app.dev?.capMedian && app.chip) {
    const last = app.last;
    const nT = app.S ? trapDensity(app.S.traps) : 0, Vg = last ? last.Vg : app.S ? app.S.Vg : 0;
    const now = last && Number.isFinite(last.EFch) ? { n: last.nCh, EF: last.EFch } : channelState(app.dev, app.chip, Vg, nT);
    const nCh = now.n, EF = now.EF;
    band.set({
      kind: app.chip.kind, eg: app.chip.eg,
      EF, n: nCh, Vg, ePud: tm ? 0 : fermiEnergyEV(app.chip.n0),
      xr: [Math.min(sw.start, sw.stop), Math.max(sw.start, sw.stop)],
      ideal: (v) => channelState(app.dev, app.chip, v, 0, { ideal: true }).EF,
      traces: app.runs.filter((r) => r.show && !r.single).map((r) => ({ color: r.color, pts: r.pts.map((p) => ({ Vg: p.Vg, EF: p.EF, dir: p.dir, sweep: p.sweep })) })),
    });
    $('bandInfo').textContent = `${tm ? 'E_F − E_c' : 'E_F'} = ${EF >= 0 ? '+' : ''}${(EF * 1000).toFixed(0)} meV at ${Vg.toFixed(1)} V`;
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
    rows.push(['R₂ₚ = V_SD / I', si(r.Vsd / r.I, 'Ω')], ['G₂ₚ', isTmd() ? si(r.I / r.Vsd, 'S') : `${si(r.I / r.Vsd, 'S')} = ${(r.I / r.Vsd / G0_4).toFixed(2)}·4e²/h`]);
    if (Number.isFinite(r.V12)) rows.push(['R₄ₚ = V₁₂ / I', si(r.V12 / r.I, 'Ω')]);
    rows.push(['I_G (gate)', Number.isFinite(r.IG) ? si(r.IG, 'A') : '—']);
    if (app.S) { const f = app.S.fieldAt(r.Vg).worst; if (f) rows.push([`E in ${f.name}`, `<span style="color:${f.E > 0.8 * f.Ebd ? 'var(--fail)' : f.E > 0.5 * f.Ebd ? 'var(--warn)' : 'inherit'}">${(f.E / 1e8).toFixed(2)} MV/cm (${Math.round((100 * f.E) / f.Ebd)} % of E_bd)</span>`]); }
    if (r.state && r.state !== 'intact') rows.push(['', `<span style="color:var(--fail)">${r.state === 'soft' ? 'soft breakdown: the gate leaks' : 'hard breakdown'}</span>`]);
    if (r.inCompliance) rows.push(['', '<span style="color:var(--fail)">in compliance: reading clipped</span>']);
    if (settings.showBand) {
      if (isTmd()) { const nc = r.nCh / 1e4; rows.push(['n (electrons)', nc >= 1e10 ? `${(nc / 1e12).toFixed(3)}·10¹² cm⁻²` : nc >= 1e5 ? `${sci(nc, 1)} cm⁻²` : 'none (off)', true], ['E_F − E_c', `${(r.EFch * 1000).toFixed(0)} meV`, true]); }
      else {
        rows.push(['n (channel)', `${r.nCh >= 0 ? '' : '−'}${(Math.abs(r.nCh) / 1e16).toFixed(3)}·10¹² cm⁻²`, true]);
        rows.push(['E_F (channel)', `${(r.EFch * 1000).toFixed(0)} meV`, true]);
      }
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
  rows.push([d.kind === 'tmd' ? 'MoS₂' : 'Graphene', `${d.grAreaUm2.toFixed(2)} µm²${d.kind === 'tmd' ? `, ${d.chLayers === 1 ? 'monolayer' : d.chLayers + ' layers'}` : app.fab?.sub === 'encapsulated' ? ', between hBN' : ''}, width ${(d.widthNm / 1000).toFixed(2)} µm`]);
  const p = app.probes;
  if (Number.isFinite(app.nsq)) rows.push([`L/W (${d.electrodes[p.S.e].name}→${d.electrodes[p.D.e].name})`, `${app.nsq.toFixed(3)} □`]);
  for (const e of d.electrodes) rows.push([e.name, `${e.stack.map((l) => `${MAT_NAMES[l.m]} ${l.nm.toFixed(0)}`).join(' / ')} nm${e.contactUm2 ? `, ${e.contactUm2.toFixed(2)} µm² on ${d.chName}` : e.edgeUm ? `, edge ${e.edgeUm.toFixed(2)} µm` : `, off the ${d.chName}`}`]);
  $('devInfo').innerHTML = rows.map(([k, v]) => `<span class="k">${k}</span><span class="v" style="font-size:.8rem;white-space:normal;">${v}</span>`).join('');
}
function renderModel() { renderModelText(); const mc = $('modelCard'); mc.innerHTML = mathify(mc.innerHTML); }
function renderModelText() {
  const tm = isTmd(), ch = chName(), enc = !tm && app.fab?.sub === 'encapsulated';
  const head = `<h3>The model <span class="q" data-tip="What the simulation computes, step by step, for the channel material of this device (${tm ? 'MoS₂, a semiconductor' : enc ? 'graphene between hBN' : 'graphene'}). The numbers that describe this chip (doping, mobility, traps, contacts) come from the recipe and vary from chip to chip; they are typical literature values, not a calibration of any one cleanroom.">?</span></h3>`;
  const series = eqBox(R`\frac{1}{C_\text{g}} = Σ_i \frac{t_i}{ε_0 ε_i}`);
  const more = '<p class="hint" style="margin:0 0 .4rem;">New to this? <a href="#" id="lnkTheory">The field effect, step by step</a> builds it up from the bands to the conductance.</p>';
  const breakdown = `<details class="fold"><summary>Breakdown of the gate dielectric</summary>
  <p>The same displacement D = C<sub>g</sub>V<sub>g</sub> crosses every layer of the stack, so each carries the field</p>
  ${eqBox(R`E_i = \frac{C_\text{g} V_\text{g}}{ε_0 ε_i}`)}
  <p>A high-κ layer carries a small field, so the low-κ (or weak) layer breaks first. Breakdown strengths: SiO₂ ≈ 10, Si₃N₄ ≈ 8, hBN ≈ 8, HfO₂ ≈ 5, TiO₂ ≈ 1.5 MV/cm (≈ ±8 % from chip to chip).</p>
  <p>Past it a conducting path burns through at one spot. <b>Soft breakdown</b>: a leak of ~10 nS from the gate into the ${ch} — a gate current I<sub>G</sub> flows and part of it comes out at the source, so the curves are distorted; the path grows while the field stays high. <b>Hard breakdown</b>: a short; the gate supply hits its current limit and the gate no longer acts. Either way, build a new chip.</p></details>`;
  const trapEq = eqBox(R`\frac{\text{d}n_\text{t}}{\text{d}t} = \frac{1}{τ} \left( \frac{α C_\text{g} V_\text{g}}{e} − n_\text{t} \right)`);
  if (tm) {
    $('modelCard').innerHTML = `${head}
  ${more}
  <details class="fold" open><summary>A semiconductor channel</summary>
  <p>MoS₂ is a semiconductor: a gap of ≈ ${app.chip?.eg ?? 1.8} eV separates the full valence band from the empty conduction band. As made it is n-type (sulphur vacancies), and the gate adds or removes electrons in the conduction band. Dielectrics in the stack act in series:</p>
  ${series}
  <p>A parabolic band in two dimensions has a constant density of states g = g<sub>s</sub>g<sub>v</sub>m*/(2πħ²), so at temperature T</p>
  ${eqBox(R`n = g\, k T\, \op{ln} \left( 1 + e^{(E_F − E_c)/kT} \right)`)}
  <p>Charge balance, with the donors n<sub>D</sub>, the slowly trapped charge n<sub>t</sub> and the interface traps D<sub>it</sub> (per area and eV):</p>
  ${eqBox(R`\frac{C_\text{g} V_\text{g}}{e} = n − n_\text{D} + n_\text{t} + \left( \frac{C_\text{g}}{e} + D_\text{it} \right) (E_F − E_c)`)}
  <p><b>Above threshold</b> nearly all the gate charge goes into the band: n ≈ C<sub>g</sub>(V<sub>g</sub> − V<sub>th</sub>)/e with V<sub>th</sub> ≈ −e(n<sub>D</sub> − n<sub>t</sub>)/C<sub>g</sub>, negative for an n-type channel (the transistor is on at V<sub>g</sub> = 0).</p>
  <p><b>Below threshold</b> E<sub>F</sub> drops into the gap and n falls exponentially. The gate voltage needed per decade of current is the subthreshold swing</p>
  ${eqBox(R`\text{SS} = \op{ln} 10 \; \frac{k T}{e} \left( 1 + \frac{e\, D_\text{it}}{C_\text{g}} \right)`)}
  <p>60 mV per decade at best at room temperature; interface traps and a thick gate oxide make it much larger. There is no Dirac point and no minimum conductivity: the channel switches off, by 10⁶–10⁸. Holes are not reached with a back gate on oxide, so only the electron branch is modelled.</p></details>
  <details class="fold"><summary>Conductivity</summary>
  ${eqBox(R`σ = e\, n\, μ`)}
  <p>Matthiessen's rule over charged impurities, MoS₂'s own phonons, the remote phonons of the dielectric and short-range defects (sulphur vacancies):</p>
  ${eqBox(R`\frac{1}{μ} = \frac{1}{μ_\text{imp}} + \frac{1}{μ_\text{ph}} + \frac{1}{μ_\text{SPP}} + \frac{1}{μ_\text{sr}}`)}
  <p>The carriers are heavy (m* ≈ 0.5 m<sub>0</sub>, against massless carriers in graphene) and scatter strongly from phonons: 10–100 cm²/Vs at room temperature, a hundred times below graphene. A high-κ dielectric screens the charged impurities, but its soft phonons scatter in return.</p></details>
  <details class="fold"><summary>Hysteresis</summary>
  <p>Traps near the MoS₂ (water and oxygen on the surface, oxide defects) capture a share α of the gate charge, with delays of seconds (τ<sub>fast</sub>) and minutes (τ<sub>slow</sub>):</p>
  ${trapEq}
  <p>Trapped electrons shift the threshold. Sweeping up, the traps are still empty from the negative gate and the transistor turns on early; sweeping down, they are full and it turns off at a higher gate voltage.</p></details>
  ${breakdown}
  <details class="fold"><summary>Contacts and the FEM</summary>
  <p>A metal on MoS₂ makes a <b>Schottky barrier</b>. The Fermi level is pinned near the conduction band whatever the metal, so the barrier is modest for electrons, but it is the main resistance of many MoS₂ transistors. The barrier thins as the gate fills the MoS₂ under the metal with electrons; the model takes</p>
  ${eqBox(R`ρ_\text{c} = ρ_\text{c,ref}\, \frac{n_\text{ref}}{n} \quad \text{with } n_\text{ref} = 5·10^{12} \text{ cm}^{−2}`)}
  <p>so the contacts switch off together with the channel. A two-probe measurement therefore understates the mobility; four probes measure the channel alone.</p>
  <p>The current spreads through the MoS₂ and the metal, two sheets joined by ρ<sub>c</sub> where the metal lies on the MoS₂. The finite-element model solves</p>
  ${eqBox(R`∇·(σ\, ∇φ) = 0`)}
  <p>with one square element per voxel column. The model is linear in the bias (small V<sub>SD</sub>): the curved I–V of a Schottky contact at low bias or low temperature, and current saturation at large V<sub>SD</sub>, are not included.</p></details>`;
    return;
  }
  $('modelCard').innerHTML = `${head}
  ${more}
  <details class="fold" open><summary>Gate and carriers</summary>
  <p>${enc ? 'Graphene between two hBN crystals: flat, clean and sealed from the air. ' : ''}The gate charges the graphene like a capacitor. Several dielectrics in the stack act in series${enc ? ' (here the bottom hBN and the oxide)' : ''}:</p>
  ${series}
  <p>Charge balance, with the residual doping n<sub>imp</sub>, the trapped charge n<sub>t</sub> and the quantum capacitance of the Dirac cone:</p>
  ${eqBox(R`\frac{C_\text{g} V_\text{g}}{e} = n + n_\text{imp} + n_\text{t} + \frac{C_\text{g} E_F(n)}{e^2}`)}
  ${eqBox(R`E_F = \op{sgn}(n)\, ħ v_F \sqrt{π |n|}`)}
  <p>The Dirac point (n = 0) lies at V<sub>D</sub> = e(n<sub>imp</sub>+n<sub>t</sub>)/C<sub>g</sub>; p-type doping puts it at positive V<sub>g</sub>.${enc ? ' Encapsulated graphene is almost undoped: V<sub>D</sub> near 0 V.' : ''}</p></details>
  <details class="fold"><summary>Conductivity</summary>
  ${eqBox(R`\frac{1}{σ} = \frac{1}{e\, μ_\text{C}\, n_\text{eff}} + ρ_\text{LA} + ρ_\text{sr} + ρ_\text{size}`)}
  ${eqBox(R`n_\text{eff} = \sqrt{n^2 + n_0^2 + n_\text{th}^2}`)}
  <p>Matthiessen's rule: the scattering mechanisms add. Charged impurities, corrugation and the remote surface phonons of the dielectric give mobilities that do not depend on n; they combine as</p>
  ${eqBox(R`\frac{1}{μ_\text{C}} = \frac{1}{μ_\text{imp}} + \frac{1}{μ_\text{corr}} + \frac{1}{μ_\text{SPP}}`)}
  <p>${enc ? 'Between hBN the impurity, corrugation and remote-phonon terms nearly vanish: what is left is the graphene\'s own acoustic phonons' : 'The graphene\'s own acoustic phonons'} (ρ<sub>LA</sub> ≈ 50 Ω) and short-range defects (ρ<sub>sr</sub>), a resistivity that does not depend on n. Two things keep σ finite at the Dirac point: electron–hole puddles (n<sub>0</sub>) and the carriers that temperature excites, n<sub>th</sub> = (π/6)(kT/ħv<sub>F</sub>)² ≈ 8·10¹⁰ cm⁻² at 300 K. ${enc ? 'Between hBN the puddles are fewer than n<sub>th</sub>: the Dirac point is thermal, and conducts several times better than 4e²/h (a peak of 1–2 kΩ per square, not 6.5 kΩ). Cooling the sample would sharpen it.' : 'On oxide the puddles are far more numerous than n<sub>th</sub>, and σ<sub>min</sub> ≈ 4e²/h.'}</p>
  <p><b>Size limit.</b> The mean free path is l = (ħ/e)·μ·√(πn)${enc ? ': about a micrometre here, as large as the device' : ''}. When l approaches the channel width W the carriers scatter at the edges, which adds</p>
  ${eqBox(R`ρ_\text{size} = \frac{h}{2 e^2 k_F W} \quad \text{with } k_F = \sqrt{π n_\text{eff}}`)}
  <p>${enc ? 'For this device it is a large part of the resistance: the transport is partly ballistic, and the mobility you extract depends on the width of the channel.' : 'On oxide l is tens of nanometres and this term is negligible; in clean graphene between hBN it matters.'} Truly ballistic effects (electron focusing, negative bend resistance) are beyond this diffusive model.</p></details>
  <details class="fold"><summary>Hysteresis</summary>
  <p>Traps near the graphene (water, oxide defects) take up a share α of the gate charge, with delays of seconds (τ<sub>fast</sub>) and minutes (τ<sub>slow</sub>):</p>
  ${trapEq}
  <p>The trapped charge screens the gate. Sweeping up, the traps still hold the charge of the negative gate: the Dirac point appears earlier than sweeping down.${enc ? ' Sealed between hBN there is very little of it.' : ''}</p></details>
  ${breakdown}
  <details class="fold"><summary>Contacts and the FEM</summary>
  <p>The current spreads through the graphene and the metal, two sheets joined ${enc ? 'along the etched edge of the stack, where the metal meets the graphene\'s edge (a one-dimensional <b>edge contact</b>, ρ<sub>edge</sub> in Ω·µm): the top of the graphene is covered by hBN' : 'where the metal lies on the graphene by the contact resistivity ρ<sub>c</sub> (Ω·µm²)'}. The finite-element model solves</p>
  ${eqBox(R`∇·(σ\, ∇φ) = 0`)}
  <p>with one square element per voxel column of the rebuilt device. ${enc ? 'The metal dopes only the first ≈ 20 nm of graphene at the edge.' : 'Graphene under a contact is doped by the metal, and the doping fades into the channel over ≈ 60 nm.'}</p></details>`;
}
// the background theory as a scrollable window, for the material and with the numbers of this device
function openTheory() {
  const d = app.dev, p = app.probes;
  const html = theoryHtml({
    kind: isTmd() ? 'tmd' : 'graphene', enc: !isTmd() && app.fab?.sub === 'encapsulated', layers: d?.chLayers || 1, eg: app.fab?.central?.eg,
    stack: (d?.stackLayers || []).filter((l) => !l.gate).map((l) => ({ name: l.name, tNm: l.tNm, eps: l.eps })), C: d?.capMedian || 0, widthNm: d?.widthNm || 0,
    nsq: app.nsq, sName: p.S ? d.electrodes[p.S.e]?.name : '', dName: p.D ? d.electrodes[p.D.e]?.name : '',
  });
  openModal(html, (mEl) => { mEl.classList.add('wide', 'theory'); mEl.scrollTop = 0; app.theorySims = mountTheorySims(mEl, () => $('modalBack').classList.contains('show'), { tmd: isTmd() }); });
}
const LOCK = '● ● ●';
function renderHidden() {
  const c = app.chip, f = app.fab;
  if (!c) { $('hiddenCard').innerHTML = '<h3>This chip</h3><p class="hint">Load a working device.</p>'; return; }
  const show = app.revealed, tm = c.kind === 'tmd';
  const v = (s) => (show ? `<td class="v">${s}</td>` : `<td class="v locked">${LOCK}</td>`);
  const VD0 = diracVoltage(app.dev, c, 0), C = app.dev.capMedian;
  const tail = [
    ['Trap share α', `${c.alpha.toFixed(3)}`],
    ['τ<sub>fast</sub> / τ<sub>slow</sub>', `${c.tauFast.toFixed(1)} s / ${c.tauSlow.toFixed(0)} s`],
  ];
  // the contacts, electrode by electrode: now and then one comes out bad
  const contacts = app.dev.electrodes.filter((e) => e.touches).map((e) => {
    const q = c.contactQ?.[e.id], g = contactGrade(q);
    return [`Contact ${e.name}`, g === 'good' ? 'good' : g === 'open' ? '<b style="color:var(--fail)">no contact</b>' : `<b style="color:var(--warn)">${g}</b>: ${(1 / q).toPrecision(2)} × the resistance`];
  });
  let rows;
  if (tm) {
    const ss = Math.LN10 * KT_EV * (1 + (QE * c.dit) / C) * 1000, rsh = 1 / (QE * c.nRefC * c.mu), rcw = Math.sqrt(c.rhoC * rsh) * 1e3;
    rows = [
      ['Donors n<sub>D</sub>', `${(c.nD / 1e16).toFixed(2)}·10¹² cm⁻² (V<sub>th</sub> ≈ ${VD0.toFixed(1)} V)`],
      ['Layers, gap', `${c.layers}, ≈ ${c.eg} eV (g<sub>v</sub> = ${c.gv}, m* = ${c.mEff} m<sub>0</sub>)`],
      ['μ<sub>imp</sub> (charged impurities)', `${c.muParts.imp.toFixed(0)} cm²/Vs`],
      ['μ<sub>ph</sub> (MoS₂ phonons)', `${c.muParts.ph.toFixed(0)} cm²/Vs`],
      ['μ<sub>SPP</sub> (dielectric phonons)', Number.isFinite(c.muParts.spp) ? `${c.muParts.spp.toFixed(0)} cm²/Vs` : 'none'],
      ['μ<sub>sr</sub> (short-range)', `${c.muParts.sr.toFixed(0)} cm²/Vs`],
      ['→ μ', `${c.muCm2.toFixed(1)} cm²/Vs`],
      ['Interface traps D<sub>it</sub>', `${(c.dit / 1e16).toFixed(2)}·10¹² cm⁻²eV⁻¹ (SS ≈ ${ss >= 1000 ? (ss / 1000).toFixed(2) + ' V' : ss.toFixed(0) + ' mV'}/decade)`],
      ...tail,
      ['Contact ρ<sub>c</sub> at 5·10¹² cm⁻²', `${(c.rhoC * 1e12).toFixed(0)} Ω·µm² (R<sub>c</sub>·W ≈ ${rcw.toFixed(1)} kΩ·µm)`],
      ...contacts,
      ['Breakdown', `${(app.dev.vbdNom * c.ebdScale).toFixed(0)} V`],
    ];
  } else {
    rows = [
      ['Residual doping n<sub>imp</sub>', `${(c.nImp / 1e16).toFixed(2)}·10¹² cm⁻² (V<sub>D</sub> ≈ ${VD0.toFixed(1)} V)`],
      ['μ<sub>imp</sub> (charged impurities)', `${c.muParts.imp.toFixed(0)} cm²/Vs`],
      ['μ<sub>corr</sub> (corrugation)', `${c.muParts.corr.toPrecision(2)} cm²/Vs`],
      ['μ<sub>SPP</sub> (dielectric phonons)', Number.isFinite(c.muParts.spp) ? `${c.muParts.spp.toPrecision(2)} cm²/Vs` : 'none'],
      ['ρ<sub>LA</sub> (acoustic phonons)', `${c.rhoLA.toFixed(0)} Ω (μ ${c.muParts.la.toPrecision(2)} at 10¹²)`],
      ['ρ<sub>sr</sub> (short-range)', `${c.rhoShort.toFixed(0)} Ω`],
      ['ρ<sub>size</sub> at 10¹² (width ' + (c.lc * 1e9).toFixed(0) + ' nm)', `${c.rhoSizeRef.toFixed(0)} Ω`],
      ['→ μ at 10¹² cm⁻²', `${c.muEffRef.toFixed(0)} cm²/Vs`],
      ['σ at the Dirac point', `${(c.sigmaDirac / G0_4).toFixed(2)}·4e²/h${c.n0 > 0 ? '' : ' (thermal)'}`],
      ['Puddles n<sub>0</sub>', c.n0 > 0 ? `${(c.n0 / 1e16).toFixed(3)}·10¹² cm⁻²` : 'below the thermal carriers'],
      ['Thermal carriers n<sub>th</sub>', `${(c.nth / 1e16).toFixed(3)}·10¹² cm⁻² (300 K)`],
      ...tail,
      f.sub === 'encapsulated' && app.dev.edgeContact.length ? ['Edge contact ρ<sub>edge</sub>', `${(c.rhoEdge * 1e6).toFixed(0)} Ω·µm`] : ['Contact ρ<sub>c</sub>', `${(c.rhoC * 1e12).toFixed(0)} Ω·µm²`],
      ['Doping under the metal', `${(c.pUnder / 1e16).toFixed(1)}·10¹² cm⁻² ${c.pUnder >= 0 ? 'holes' : 'electrons'}`],
      ...contacts,
      ['Breakdown', `${(app.dev.vbdNom * c.ebdScale).toFixed(0)} V`],
    ];
  }
  const hasData = app.runs.some((r) => r.pts.length >= 10);
  const btn = !settings.allowReveal ? '<p class="hint">Revealing is switched off for this session.</p>'
    : show ? '<button class="btn small" id="btnHide">Hide again</button>'
    : `<button class="btn small" id="btnReveal" ${hasData ? '' : 'disabled'}>Reveal</button> <span class="hint">${hasData ? 'compare with your own analysis first' : 'measure first'}</span>`;
  const find = tm ? 'the threshold voltage, the slope above it, the subthreshold swing, the hysteresis' : 'the Dirac point, the minimum conductivity, the slope, the hysteresis';
  $('hiddenCard').innerHTML = mathify(`<h3>This chip <span class="q" data-tip="The properties of this chip, set by how it was made (substrate, resist residue, contact cleaning, contact metal) plus a chip-to-chip spread. They are hidden: find them from your measurements (${find}), then compare.">?</span></h3>
    <table class="hid">${rows.map(([k, s]) => `<tr><td>${k}</td>${v(s)}</tr>`).join('')}</table><div style="margin-top:.45rem;">${btn}</div>
    ${show ? `<details class="fold" open style="margin-top:.45rem;"><summary>Why: from the recipe</summary><ul>${f.reasons.map((r) => `<li>${esc(r.text)}</li>`).join('')}</ul><p class="hint">Typical literature values, with a chip-to-chip spread; not a calibration of any one cleanroom.</p></details>` : ''}`);
  $('btnReveal') && ($('btnReveal').onclick = () => { app.revealed = true; renderHidden(); });
  $('btnHide') && ($('btnHide').onclick = () => { app.revealed = false; renderHidden(); });
}
// a first analysis of the latest run. Graphene: Dirac points, hysteresis, field-effect mobility, σ_min.
// MoS₂: threshold voltage (linear extrapolation), hysteresis, field-effect mobility, subthreshold swing, on/off.
function renderHelper() {
  const card = $('helperCard');
  if (!settings.showHelper) { card.hidden = true; return; }
  card.hidden = false;
  const tm = isTmd();
  const run = [...app.runs].reverse().find((r) => !r.single && r.pts.length > 10);
  if (!run || !app.dev?.capMedian) { card.innerHTML = `<h3>Analysis</h3><p class="hint">After a run: ${tm ? 'the threshold voltage, the hysteresis, the field-effect mobility, the subthreshold swing and the on/off ratio' : 'the Dirac points, the hysteresis and the field-effect mobility'}.</p>`; return; }
  const C = app.dev.capMedian, lastSweep = Math.max(...run.pts.map((p) => p.sweep));
  const legs = [1, -1].map((dir) => run.pts.filter((p) => p.sweep === lastSweep && p.dir === dir));
  const dirName = run.sw.stop >= run.sw.start ? ['up', 'down'] : ['down', 'up'];
  const rows = [], G = (p) => p.I / p.Vsd;
  let tip, note;
  if (tm) {
    // the steepest point of G(V_g) on each leg; its tangent meets G = 0 at V_th
    const fit = legs.map((leg) => {
      let best = null;
      for (let i = 2; i < leg.length - 2; i++) { const dV = leg[i + 2].Vg - leg[i - 2].Vg, gm = dV ? (G(leg[i + 2]) - G(leg[i - 2])) / dV : 0; if (gm > 0 && (!best || gm > best.gm)) best = { gm, vth: leg[i].Vg - G(leg[i]) / gm }; }
      return best;
    });
    fit.forEach((b, k) => { if (b) rows.push([`V_th sweeping ${dirName[k]}`, `${b.vth.toFixed(1)} V`]); });
    if (fit[0] && fit[1]) rows.push(['Hysteresis ΔV_th', `${Math.abs(fit[1].vth - fit[0].vth).toFixed(1)} V`]);
    if (fit[0]) rows.push([`n_D − n_t ≈ −C_g·V_th/e (${dirName[0]})`, `${((-C * fit[0].vth) / QE / 1e16).toFixed(2)}·10¹² cm⁻²`]);
    if (fit[0] && Number.isFinite(run.nsq)) rows.push(['μ_FE (two-probe)', `${(((run.nsq * fit[0].gm) / C) * 1e4).toFixed(1)} cm²/Vs`]);
    // subthreshold swing: the steepest decade of |I| between the noise floor and 1 % of the on current
    const leg = legs[0], I = (p) => Math.abs(p.I), Imax = Math.max(...leg.map(I)), Imin = Math.min(...leg.map(I));
    let ss = Infinity;
    for (let i = 0; i + 2 < leg.length; i++) { const a = I(leg[i]), b = I(leg[i + 2]); if (Math.min(a, b) < 3e-11 || Math.max(a, b) > 0.01 * Imax) continue; const dl = Math.abs(Math.log10(b / a)); if (dl > 0.05) ss = Math.min(ss, Math.abs(leg[i + 2].Vg - leg[i].Vg) / dl); }
    rows.push(['Subthreshold swing', Number.isFinite(ss) ? (ss >= 1 ? `${ss.toFixed(2)} V/decade` : `${(ss * 1000).toFixed(0)} mV/decade`) : '— (no points between off and on)']);
    const floor = Imin < 1e-11;
    rows.push(['On/off ratio', Imax > 0 ? `${floor ? '≥ ' : ''}10^${Math.log10(Imax / Math.max(Imin, 5e-12)).toFixed(1)}${floor ? ' (off current below the noise)' : ''}` : '—']);
    tip = `Read off Run ${run.id}, last sweep. V_th: the tangent at the steepest point of G(V_g), extended to G = 0. μ_FE = (L/W)(1/C_g)·max dG/dV_g. The subthreshold swing is the gate voltage per decade of current below threshold (use the log scale). Two-probe numbers include the Schottky contacts, which for MoS₂ are often the larger part: μ_FE comes out too low. Four-probe data avoid that.`;
    note = `Run ${run.id}, sweep ${lastSweep}. Two-probe values include the contacts: μ_FE is then a lower bound.`;
  } else {
    const vd = legs.map((leg) => { if (leg.length < 5) return NaN; const m = leg.reduce((a, b) => (b.Vsd / b.I > a.Vsd / a.I ? b : a)); return m.Vg; });
    if (Number.isFinite(vd[0])) rows.push([`V_D sweeping ${dirName[0]}`, `${vd[0].toFixed(1)} V`]);
    if (Number.isFinite(vd[1])) rows.push([`V_D sweeping ${dirName[1]}`, `${vd[1].toFixed(1)} V`]);
    if (Number.isFinite(vd[0]) && Number.isFinite(vd[1])) rows.push(['Hysteresis ΔV_D', `${Math.abs(vd[1] - vd[0]).toFixed(1)} V`]);
    const vdm = vd.filter(Number.isFinite); if (vdm.length) rows.push(['n_imp ≈ C·V_D/e', `${((C * (vdm.reduce((a, b) => a + b) / vdm.length)) / QE / 1e16).toFixed(2)}·10¹² cm⁻²`]);
    // μ_FE = (L/W)(1/C) max|dG/dVg| on the first leg, two-probe (contacts included → a lower bound)
    const leg = legs[0];
    if (leg.length > 6 && Number.isFinite(run.nsq)) {
      let best = 0;
      for (let i = 2; i < leg.length - 2; i++) { const dG = G(leg[i + 2]) - G(leg[i - 2]), dV = leg[i + 2].Vg - leg[i - 2].Vg; if (dV) best = Math.max(best, Math.abs(dG / dV)); }
      rows.push(['μ_FE (two-probe)', `${((run.nsq * best) / C * 1e4).toFixed(0)} cm²/Vs`]);
    }
    const gmin = Math.min(...leg.map(G));
    if (Number.isFinite(run.nsq)) rows.push(['σ_min (two-probe)', `${((gmin * run.nsq) / G0_4).toFixed(2)}·4e²/h`]);
    tip = `Read off Run ${run.id}, last sweep. V_D: where the two-probe resistance peaks. μ_FE = (L/W)(1/C_g)·max|dG/dV_g|. Both two-probe numbers include the contact resistance, so μ_FE and σ_min come out too low. Four-probe data avoid that.`;
    note = `Run ${run.id}, sweep ${lastSweep}. Two-probe values include the contacts: μ_FE is then a lower bound.`;
  }
  card.innerHTML = `<h3>Analysis <span class="q" data-tip="${tip}">?</span></h3>
    <div class="readout">${rows.map(([k, v]) => `<span class="k">${k}</span><span class="v">${v}</span>`).join('')}</div><p class="hint" style="margin-top:.35rem;">${note}</p>`;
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
  chipState(); renderChips();
  renderCards(); renderSweepSummary(); renderPlots(); renderReadout(); renderDevInfo(); renderHidden(); renderHelper(); pushField();
  $('viewInfo').textContent = viewModeInfo();
  if (viewMode === '3d') iso.draw();
}

// ------------------------------------------------------------------ export
function exportCsv() {
  const runs = app.runs.filter((r) => r.pts.length);
  if (!runs.length) { toast('Nothing measured yet.'); return; }
  const d = app.dev, lines = [];
  lines.push(`# 2D FET transport lab — measured transfer curves`);
  if (d) lines.push(`# channel: ${d.kind === 'tmd' ? `MoS2, ${d.chLayers === 1 ? 'monolayer' : d.chLayers + ' layers'}` : app.fab?.sub === 'encapsulated' ? 'graphene between hBN' : 'graphene'}`);
  lines.push(`# exported ${new Date().toISOString()}`);
  lines.push(`# recipe: ${app.recipeName}`);
  if (d?.capMedian) lines.push(`# gate stack: ${d.mainStack}; C_g = ${(d.capMedian * 1e5).toFixed(3)} nF/cm^2 (${(d.capMedian / QE / 1e15).toFixed(4)}e11 cm^-2/V)`);
  for (const r of runs) {
    lines.push(`# run ${r.id}: chip ${r.chip}; probes ${PROBES.filter((k) => r.probes[k]).map((k) => `${k}=${r.electrodes[k] || d.electrodes[r.probes[k].e]?.name || '?'}(${(r.probes[k].x / 1000).toFixed(3)},${(r.probes[k].z / 1000).toFixed(3)} um)`).join(' ')}; bias ${r.bias.mode === 'I' ? `I = ${si(r.bias.value, 'A')}` : `V = ${si(r.bias.value, 'V')}`}; ${r.single ? 'single readings' : `sweep ${r.sw.start} to ${r.sw.stop} V, step ${r.sw.step} V, dwell ${r.sw.dwell} s, ${r.sw.sweeps} sweep(s)${r.sw.loop ? ' (loops)' : ''}`}; L/W(S-D) = ${Number.isFinite(r.nsq) ? r.nsq.toFixed(4) : 'n/a'}`);
  }
  const head = ['run', 'sweep', 'direction', 't_s', 'Vg_V', 'I_A', 'V_SD_V', 'V_12_V', 'G_2p_S', 'R_2p_Ohm', 'G_4p_S', 'R_4p_Ohm', 'compliance', 'I_G_A', 'dielectric'];
  if (settings.csvModel) { head.push('n_channel_cm-2', 'EF_channel_eV'); lines.push(`# EF_channel_eV: ${isTmd() ? 'E_F - E_c (from the conduction-band edge)' : 'E_F from the Dirac point'}`); }
  lines.push(head.join(','));
  for (const r of runs) for (const p of r.pts) {
    const row = [r.id, p.sweep, p.dir > 0 ? 'fwd' : 'bwd', p.t.toFixed(2), p.Vg.toFixed(4), p.I.toExponential(6), p.Vsd.toExponential(6), Number.isFinite(p.V12) ? p.V12.toExponential(6) : '', (p.I / p.Vsd).toExponential(6), (p.Vsd / p.I).toExponential(6), Number.isFinite(p.V12) ? (p.I / p.V12).toExponential(6) : '', Number.isFinite(p.V12) ? (p.V12 / p.I).toExponential(6) : '', p.comp ? 1 : 0, Number.isFinite(p.IG) ? p.IG.toExponential(4) : '', p.bd || 'intact'];
    if (settings.csvModel) row.push((p.nCh / 1e4).toExponential(5), p.EF.toFixed(5));
    lines.push(row.join(','));
  }
  const base = (app.recipeName || '2d-fet').replace(/\.json$/i, '').replace(/[^\w.-]+/g, '_');
  download(`${base}_chip-${app.chipCode}.csv`, lines.join('\n') + '\n');
}

// ------------------------------------------------------------------ settings and help
function openSettings() {
  const ck = (k, label, tip) => `<label class="check"><input type="checkbox" data-k="${k}" ${settings[k] ? 'checked' : ''} ${LOCKED ? 'disabled' : ''}><span>${label}${tip ? `<br><span class="hint">${tip}</span>` : ''}</span></label>`;
  openModal(`<h2>Settings</h2>
    <h4>Teaching options</h4>
    ${LOCKED ? '<p class="hint">These options were set by the link you opened (lock=1) and cannot be changed here.</p>' : ''}
    ${ck('allowReveal', 'Allow revealing the chip\'s hidden parameters', 'After a measurement, a Reveal button shows doping, mobility terms, traps and contacts, with the reasons from the recipe.')}
    ${ck('showHelper', 'Show the analysis helper', 'Graphene: Dirac points, hysteresis, field-effect mobility. MoS₂: threshold, subthreshold swing, on/off ratio, mobility. Read off the last run; switch off when students should do this themselves.')}
    ${ck('showBand', 'Show the band diagram and the model readings (n, E_F)', 'These are model quantities; they also show where the Dirac point (graphene) or the band edge (MoS₂) is.')}
    ${ck('showMaps', 'Show the FEM field maps (potential, current, carriers)')}
    ${ck('breakdown', 'The gate dielectric can break down (soft leak or hard short)', 'Off: the gate supply is clamped just below the breakdown voltage instead.')}
    ${ck('badContacts', 'Chips can have bad contacts', 'About one electrode in ten comes out poor (5–100 times the contact resistance), very poor, or with no contact at all. Applies to chips built from now on. Off: every contact is as the recipe makes it.')}
    ${ck('csvModel', 'Include the model columns (n, E_F) in the CSV export')}
    <h4>Chip</h4>
    <div class="row"><span>Chip code</span><input class="field" id="setChip" style="width:7rem;" value="${esc(app.chipCode)}" ${app.dev?.ok ? '' : 'disabled'}><button class="btn small" id="setChipGo" ${app.dev?.ok ? '' : 'disabled'}>Use this chip</button></div>
    <p class="hint">The same recipe and chip code always give the same chip. For a class: give everyone the same code (or none, for a different chip each).</p>
    <h4>Links for a class</h4>
    <p class="hint">Add to the page address, e.g. <code>?reveal=0&amp;helper=0&amp;lock=1</code>. Keys: reveal, helper, band, maps, breakdown, badcontacts, csvmodel (1 or 0), chip=CODE, example=two|hall|bn|mos2, lock=1.</p>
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
  openModal(`<h2>2D FET — transport lab</h2>
    <p>Measure the gate-dependent conductance of a field-effect transistor with a two-dimensional channel that you designed and "made" in <b>EBL Workbench</b>. Three kinds of channel are understood: <b>graphene</b> on a dielectric, graphene between hBN (<b>hBN/graphene/hBN</b>), and <b>MoS₂</b> (bare or between hBN). The physics, the plots and the texts follow the material of the device you load. A sample with both graphene and MoS₂ is a heterostructure: the calculations are not yet capable of handling such more complex systems, and the app says so.</p>
    <h4>How to</h4>
    <p><b>1 · Device</b> — load the recipe (Fab Studio → Download recipe). The app rebuilds the device with the Workbench's fab engine and checks it: the 2D material, electrodes touching it, a current path, the gate dielectric and its breakdown.<br>
    <b>2 · Wiring</b> — put the needles S, D (current) and V1, V2 (voltmeter) on the electrodes: <b>Place</b>, then click on metal; drag to move. Choose the source (current or voltage) and its compliance.<br>
    <b>3 · Gate sweep</b> — start, stop, step, dwell per point, number of sweeps.<br>
    <b>4 · Measure</b> — Run. Each run is kept; export them as CSV for your analysis.</p>
    <h4>What is simulated</h4>
    <p>The transfer curve comes from a finite-element solution of the current through the channel and the metal, on the rebuilt device (one element per voxel column). Doping, mobility (Matthiessen's rule), trap hysteresis and contact resistance follow from the recipe, with a chip-to-chip spread. Room temperature, small bias (linear response), diffusive transport.</p>
    <p><b>Graphene</b>: a Dirac cone with electrons and holes, a Dirac point shifted by doping, a minimum conductivity near 4e²/h. Between hBN the mean free path reaches the channel width, and scattering at the edges is added as a size limit.<br><b>MoS₂</b>: an n-type semiconductor with a gap; a threshold voltage, a subthreshold swing set by interface traps, an on/off ratio of many decades (use the log scale), mobilities of 10–100 cm²/Vs, and Schottky contacts that switch off with the channel.</p>
    <p class="hint">The material parameters are typical literature values, not a calibration of any one cleanroom. Truly ballistic effects in clean graphene, and the non-linear I–V of Schottky contacts, are not included.</p>
    <h4>Mouse</h4>
    <p>Device view: click to place a needle, drag a needle to move it, hover for the position and the local field. 3D: drag to rotate, scroll to zoom. Transfer curve: hover for the values, click a point for its maps.</p>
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
$('btnTheory').onclick = openTheory;
$('modelCard').addEventListener('click', (e) => { if (e.target.id === 'lnkTheory') { e.preventDefault(); openTheory(); } });
$('btnHelp').onclick = openHelp; $('brand').onclick = openHelp;
$('qtySel').onchange = renderPlots; $('unitSel').onchange = renderPlots; $('tcLog').onchange = renderPlots;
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
  $('brand').innerHTML = '2D FET <small>transport lab · in EBL Workbench</small>';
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
window.__fet2d = window.__gfet = api;
return api;
}
