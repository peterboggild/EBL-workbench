// Pattern Studio — warnings, common mistakes and pitfalls (verified against the code 2026-10-07).
export const segments = [
  { id: 'intro', text: "Pattern Studio is where the design starts, and most mistakes made here only show up later, in the exposure or at the machine. Here are the ones to know about." },
  { id: 'rel', text: "First: the dose on a shape is a design dose, relative to the nominal dose of one hundred. It is not the dose the resist receives. The real dose is set later: by the exposure scale in Fab Studio, the dose in the Analysis tab, and RESIST in the JEOL tab. Compare a hundred with P M M A's clearing dose of hundreds, and you would conclude that nothing develops.",
    sub: "First: a shape's dose is a design dose, relative to the nominal 100 — not what the resist receives. The real dose is set later: the exposure scale (Fab Studio), the Analysis dose, RESIST (JEOL tab)." },
  { id: 'nominal', text: "Second: changing the nominal dose does not change the shapes you have drawn. It is the dose new shapes start with, and imported shapes too, and the reference the exported dose table is divided by.",
    sub: "Second: changing the nominal dose does not change existing shapes. It is what new and imported shapes start with, and the reference of the exported dose table." },
  { id: 'hide', text: "Third: hiding a layer only hides it on the screen. It is still written, and still in every exposure calculation. The exposed area below does not change.",
    sub: "Third: hiding a layer only hides it on screen — it is still written and still in every calculation. The exposed area does not change." },
  { id: 'purpose', text: "Fourth: only the special layers are never written. The marker layer, device areas, and P E C zones. Every layer you add or import is exposed, whatever you call it. In an imported G D S file, the chip frame, alignment marks and labels drawn as shapes are all exposed.",
    sub: "Fourth: only the special layers (marker, device areas, PEC zones) are never written. Every layer you add or import is exposed, whatever its name — in an imported GDS, frames, marks and labels drawn as shapes are exposed too." },
  { id: 'overlap', text: "Fifth: two shapes that overlap are written twice where they overlap, and the overlap gets double dose. Fuse them into one object, and the overlap is written once. Note that a fused object gets a single dose, the average of its members.",
    sub: "Fifth: overlapping shapes are written twice where they overlap — double dose. Fuse them to write the overlap once; a fused object gets one dose, the mean of its members." },
  { id: 'pershape', text: "Sixth: a per-shape correction stays on the shapes when you move or resize them. Those written doses were solved for the old layout. Run the correction again after every change.",
    sub: "Sixth: a per-shape correction stays on the shapes when you move or resize them — solved for the old layout. Run it again after every change." },
  { id: 'gds', text: "Seventh: G D S files carry no doses. Every imported shape gets the one nominal dose in the import dialog. A file corrected by another program arrives uncorrected, unless you also give its dose table. And an import replaces your layout, and cannot be undone.",
    sub: "Seventh: GDS carries no doses — every imported shape gets the import dialog's nominal dose. A file corrected elsewhere arrives uncorrected unless you give its dose table. Import replaces the layout and cannot be undone." },
  { id: 'export', text: "Eighth: exporting a design G D S writes the geometry only. Doses you set by hand, and dose ramps, are not in the file. For a corrected pattern, export the dose classes, with their table.",
    sub: "Eighth: a design GDS export writes geometry only — hand-set doses and dose ramps are not in it. For a corrected pattern, export the dose classes with their table." },
  { id: 'save', text: "And last: autosave keeps one copy, in this browser only. New and Demo overwrite it, large layouts do not fit in it, and another computer will not see it. Save writes a file you can keep.",
    sub: "Last: autosave keeps one copy, in this browser only — New and Demo overwrite it, large layouts don't fit, other computers don't see it. Save writes a file." },
  { id: 'outro', text: "Keep these in mind, and the numbers further down the line will mean what you think they mean." },
];

export async function run(r) {
  const W2S = (x, y) => r.ev(`(() => { const p = window.__workbench.editor._test.w2s(${x}, ${y}), b = document.getElementById('layoutCanvas').getBoundingClientRect(); return { x: b.left + p.x, y: b.top + p.y }; })()`);
  const shape0 = async () => { const q = await r.ev(`(() => { const s = window.__workbench.editor._test.shapes()[0]; return { x: s.cx, y: s.cy }; })()`); return W2S(q.x, q.y); };
  r.titleCard('⚠ Warnings, common mistakes and pitfalls<small>Pattern Studio · EBL Workbench tutorial</small>', 2.6);
  await r.idle(2.6);
  await r.segment('intro', async () => { await r.moveTo(await r.at('#layoutCanvas', null, 100, 0), 1.0); });
  await r.segment('rel', async () => {
    await r.moveTo(await shape0(), 0.9); await r.click(); await r.idle(0.4);
    r.highlight('#selDose', 4); await r.moveTo(await r.at('#selDose'), 0.9); await r.idle(1.5);
    r.highlight('#tabs button[data-tab="fab"]', 1.5); await r.moveTo(await r.at('#tabs button[data-tab="fab"]'), 0.6); await r.moveTo(await r.at('#tabs button[data-tab="analysis"]'), 0.5); await r.moveTo(await r.at('#tabs button[data-tab="jeol"]'), 0.5);
  });
  await r.segment('nominal', async () => { await r.type('#nominalDose', '200', 0.7); r.highlight('#layoutCanvas', 2.5); await r.moveTo(await shape0(), 0.8); await r.idle(1.0); await r.type('#nominalDose', '100', 0.6); await r.scrollTop(0.6); });
  await r.segment('hide', async () => {
    r.highlight('#stCounts', 2); await r.moveTo(await r.at('#stCounts'), 0.7); await r.idle(0.4);
    await r.clickEl('#layerList .item[data-i="0"] input.vis', null, 0.7); await r.idle(0.4);
    r.highlight('#layoutCanvas', 2.5); await r.moveTo(await r.at('#layoutCanvas', null, 60, -60), 0.8); await r.idle(1.2);
    r.highlight('#stCounts', 3); await r.moveTo(await r.at('#stCounts'), 0.8); await r.idle(1.5);
    await r.clickEl('#layerList .item[data-i="0"] input.vis', null, 0.6); await r.scrollTop(0.4);
  });
  await r.segment('purpose', async () => { r.highlight('#layerList', 6); await r.moveTo(await r.at('#layerList', null, 40, 0), 1.0); await r.moveTo(await r.at('#layerList', null, 80, 30), 1.6); });
  await r.segment('overlap', async () => { r.highlight('#btnFuse', 3); await r.moveTo(await r.at('#btnFuse'), 1.0); await r.idle(1.0); await r.moveTo(await shape0(), 0.8); });
  await r.segment('pershape', async () => { r.highlight('#tabs button[data-tab="exposure"]', 3); await r.moveTo(await r.at('#tabs button[data-tab="exposure"]'), 0.9); await r.idle(1.0); });
  await r.segment('gds', async () => { r.highlight('#btnImportGds', 4); await r.moveTo(await r.at('#btnImportGds'), 0.9); await r.idle(1.5); });
  await r.segment('export', async () => { r.highlight('#btnExportGds', 4); await r.moveTo(await r.at('#btnExportGds'), 0.9); await r.idle(1.2); });
  await r.segment('save', async () => { r.highlight('#stSave', 2.5); await r.moveTo(await r.at('#stSave'), 0.9); await r.idle(0.8); r.highlight('#btnSave', 2.5); await r.moveTo(await r.at('#btnSave'), 0.8); });
  await r.segment('outro', async () => { await r.moveTo(await r.at('#layoutCanvas', null, 100, 0), 1.0); });
}
