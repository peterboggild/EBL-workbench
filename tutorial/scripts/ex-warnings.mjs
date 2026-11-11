// Exposure — warnings, common mistakes and pitfalls (verified against the code 2026-10-07).
export const segments = [
  { id: 'intro', text: "The Exposure tab shows the dose the resist really receives, and corrects it. Here is what can quietly go wrong." },
  { id: 'use', text: "First: running a correction only computes it. The map, the 3D view and Fab Studio still expose the uncorrected design, until you press Use as writing data. The status line says which is in use.",
    sub: "First: running a correction only computes it. The map, the 3D view and Fab Studio still expose the uncorrected design until you press 'Use as writing data'. The status line says which is in use." },
  { id: 'apply', text: "Use as writing data: now the correction is in use everywhere." },
  { id: 'stale', text: "Second: change the layout or the P S F, even one dose, and a fractured correction is taken out of use: the line turns amber, and the maps fall back to the design doses. Run it again. A per-shape correction, once applied, is not taken out of use: its doses stay on the shapes, solved for the old layout. Run that again yourself.",
    sub: "Second: change the layout or the PSF — even one dose — and a fractured correction is taken out of use (amber line, maps back to design doses). Run it again. Applied per-shape doses are NOT taken out: they stay, solved for the old layout. Re-run them yourself." },
  { id: 'methods', text: "Third: know what each method leaves uncorrected. The default corrects the long range only, the backscatter: edges, corners and narrow lines stay as under-exposed as forward scattering makes them. Quick gives each object one factor, from its centre. Per-shape gives one dose per object, and one dose for every copy in an array. Only fractured, edges, corners and interior, corrects the edges.",
    sub: "Third: what each method leaves out. Default: long range only — edges, corners, narrow lines stay under-exposed. Quick: one factor per object. Per-shape: one dose per object, one per array cell. Only 'Fractured — edges, corners, interior' corrects edges." },
  { id: 'half', text: "Fourth: the correction aims every edge at half the target dose. That is a convention, where the edge of a large pad lands. It is the real developed edge only if your resist clears at exactly that dose. The dotted line in the profile marks the convention, not the resist.",
    sub: "Fourth: the correction aims every edge at ½ of the target — a convention (where a large pad's edge lands). It is the real developed edge only if your resist clears exactly there. The dotted line marks the convention, not the resist." },
  { id: 'diag', text: "Fifth: read the result table. Not converged may come from a few control points held at the dose limit, usually stacked or overlapping shapes that no dose can fix; the table says where. Doses are capped at the maximum factor and rounded to a limited number of dose classes, and the error after rounding is the one that is written.",
    sub: "Fifth: read the result table. 'Not converged' may come from points held at the dose limit (stacked or overlapping shapes) — the table says where. Doses are capped and rounded to dose classes: the error after rounding is what gets written." },
  { id: 'touch', text: "Sixth: for per-shape correction, objects that touch or overlap break it. A lead touching an electrode gets a dose set at a poor point, sometimes far too low. Fuse them into one object.",
    sub: "Sixth: for per-shape correction, touching or overlapping objects break it — a lead touching an electrode can get far too low a dose. Fuse them into one object." },
  { id: 'three', text: "Seventh: in the 3D view, Delivered means delivered without any correction; choose Corrected to see the corrected result. And the clearing plane's percentage refers to Pattern Studio's nominal dose, not to the doses your shapes carry.",
    sub: "Seventh: in 3D, 'Delivered' is without correction — choose 'Corrected' to see the corrected result. The clearing plane's % refers to Pattern Studio's nominal dose, not your shapes' doses." },
  { id: 'time', text: "Eighth: the exposure time under Shots is beam-on time only, without settling or stage moves, from each layer's beam step and current, which default to five nanometres and two nanoamps if you never set them. For a real plan, use the JEOL tab.",
    sub: "Eighth: the time under Shots is beam-on only, from each layer's beam step and current (defaults 5 nm, 2 nA if never set). For a real plan, use the JEOL tab." },
  { id: 'save', text: "Last: large writing data is left out of the browser's autosave. After a long correction, press Save." },
  { id: 'outro', text: "A correction you have checked, in use, and saved: that is what the next tabs should see." },
];

export async function run(r) {
  const W2S = (x, y) => r.ev(`(() => { const p = window.__workbench.editor._test.w2s(${x}, ${y}), b = document.getElementById('layoutCanvas').getBoundingClientRect(); return { x: b.left + p.x, y: b.top + p.y }; })()`);
  const shape0 = async () => { const q = await r.ev(`(() => { const s = window.__workbench.editor._test.shapes()[0]; return { x: s.cx, y: s.cy }; })()`); return W2S(q.x, q.y); };
  r.titleCard('⚠ Warnings, common mistakes and pitfalls<small>Exposure · EBL Workbench tutorial</small>', 2.6);
  await r.idle(2.6);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="exposure"]', null, 1.0); await r.idle(0.8); });
  await r.segment('use', async () => {
    await r.choose('#exPcMethod', 'frac', 'Fractured — edges, corners, interior'); await r.clickEl('#exFrRun', null, 0.7);
    await r.skipUntil(`!document.getElementById('exFrApply').disabled`, '⏩ correcting — skipped in the video');
    await r.ensureVisible('#exFrStatus'); r.highlight('#exFrStatus', 4); await r.moveTo(await r.at('#exFrStatus'), 0.8); await r.idle(1.0);
  });
  await r.segment('apply', async () => { await r.clickEl('#exFrApply', null, 0.7); await r.idle(0.6); r.highlight('#exFrStatus', 2.5); await r.moveTo(await r.at('#exFrStatus'), 0.6); });
  await r.segment('stale', async () => {
    await r.clickEl('#tabs button[data-tab="layout"]', null, 0.8); await r.idle(0.4);
    await r.moveTo(await shape0(), 0.8); await r.click(); await r.idle(0.3); await r.type('#selDose', '110', 0.6);
    await r.clickEl('#tabs button[data-tab="exposure"]', null, 0.8); await r.idle(0.6);
    await r.ensureVisible('#exFrStatus'); r.highlight('#exFrStatus', 4); await r.moveTo(await r.at('#exFrStatus'), 0.8); await r.idle(1.5);
  });
  await r.segment('methods', async () => { await r.ensureVisible('#exPcMethod'); r.highlight('#exPcMethod', 8); await r.moveTo(await r.at('#exPcMethod'), 0.9); await r.idle(2.0); await r.moveTo(await r.at('#exPcMethod', null, 60, 0), 1.5); });
  await r.segment('half', async () => { await r.ensureVisible('#exChart'); r.highlight('#exChart', 6); await r.moveTo(await r.at('#exChart', null, 40, -10), 1.0); await r.moveTo(await r.at('#exChart', null, 140, 20), 1.6); });
  await r.segment('diag', async () => { await r.ensureVisible('#exFrTable'); r.highlight('#exFrTable', 7); await r.moveTo(await r.at('#exFrTable', null, 60, 0), 1.0); await r.moveTo(await r.at('#exFrTable', null, 120, 40), 2.0); });
  await r.segment('touch', async () => { await r.choose('#exPcMethod', 'shape', 'Per-shape'); await r.idle(0.4); await r.ensureVisible('#exRun'); r.highlight('#exRun', 2.5); await r.moveTo(await r.at('#exRun'), 0.8); await r.idle(0.8); });
  await r.segment('three', async () => { await r.ensureVisible('#ex3Field'); r.highlight('#ex3Field', 4); await r.moveTo(await r.at('#ex3Field'), 0.9); await r.idle(1.5); r.highlight('#ex3Canvas', 2.5); await r.moveTo(await r.at('#ex3Canvas'), 0.8); });
  await r.segment('time', async () => { await r.ensureVisible('#exShInfo'); r.highlight('#exShInfo', 4); await r.moveTo(await r.at('#exShInfo'), 0.9); await r.idle(1.2); });
  await r.segment('save', async () => { await r.scrollTop(0.6); r.highlight('#btnSave', 3); await r.moveTo(await r.at('#btnSave'), 0.9); });
  await r.segment('outro', async () => { await r.moveTo(await r.at('#exChart'), 1.0); });
}
