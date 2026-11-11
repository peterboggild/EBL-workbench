// JEOL 9500 — plan a write: the pattern, RESIST, the beam condition and the 10 ns limit, where the time goes.
export const segments = [
  { id: 'intro', text: "The J E O L tab plans a write of your pattern on the J B X ninety-five hundred F S at D T U Nanolab: the beam current, the write time, the dose ranks and the job files. Its tab is amber: a machine-specific module.",
    sub: "The JEOL tab plans a write of your pattern on the JBX-9500FS at DTU Nanolab — beam current, write time, dose ranks, job files. Its tab is amber: a machine-specific module." },
  { id: 'pattern', text: "First, the pattern. Here, the demo's shapes at their design doses: the exposed area, the number of doses and ranks, the figures and the writing fields. Layers that are not written, like device areas, are named.",
    sub: "First, the pattern — here the demo at its design doses: exposed area, doses and ranks, figures, writing fields. Layers that are not written (device areas) are named." },
  { id: 'resist', text: "Then RESIST: the absolute dose at which the nominal dose is written. Take it from your dose test, or from the Analysis tab. Here, three hundred micro coulombs per square centimetre.",
    sub: "Then RESIST: the absolute dose at which the nominal is written — from your dose test or the Analysis tab. Here, 300 µC/cm²." },
  { id: 'sweep', text: "Which current? The table shows the same job at every beam condition. Higher current writes faster, until the shortest shot, at the lowest dose rank, drops below the ten nanosecond limit of the scanner. Those rows are marked. The fastest safe one is suggested; click a row to use it.",
    sub: "Which current? The same job at every beam condition: higher current writes faster, until the shortest shot drops below the 10 ns limit (marked). The fastest safe one is suggested; click a row to use it." },
  { id: 'shot', text: "The line below the beam settings shows the shot: the beam pitch, STDCUR, ten percent above the nominal current, and the shot times over the ranks.",
    sub: "Below the beam settings: the beam pitch, STDCUR (10 % above nominal), and the shot times over the ranks." },
  { id: 'pitch', text: "A larger beam pitch means fewer shots, each one longer. From four to eight nanometres, every shot is four times longer, and higher currents become possible. Choose the pitch for your smallest feature, not for speed alone.",
    sub: "A larger beam pitch: fewer, longer shots. From 4 to 8 nm every shot is 4× longer and higher currents become possible. Choose the pitch for your smallest feature, not for speed alone." },
  { id: 'time', text: "Where the time goes: the beam on time, figure settling, stage moves between fields, the calibrations at the start and every five minutes, and the loading of the cassette. For small patterns, the overheads dominate.",
    sub: "Where the time goes: beam on, figure settling, stage moves, the calibrations (at the start and every ~5 min), and loading. For small patterns, the overheads dominate." },
  { id: 'array', text: "Placement: an array of copies, three by two here. The write time scales with the copies; the initial calibration does not." },
  { id: 'outro', text: "The next tutorial turns this plan into the job files: the dose ranks, the jobdeck and the schedule." },
];

export async function run(r) {
  const bub = (sel, type = 'input') => r.ev(`document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new Event(${JSON.stringify(type)}, { bubbles: true }))`);
  const typeJ = async (sel, v, sec) => { await r.type(sel, v, sec); await bub(sel, 'input'); await bub(sel, 'change'); await r.idle(0.3); };
  const row = (cal) => r.ev(`(() => { const t = document.querySelector('#jlSweep tr[data-cal="${cal}"]'); t.scrollIntoView({ block: 'nearest' }); const b = t.getBoundingClientRect(); return { x: b.left + 60, y: b.top + b.height / 2 }; })()`);
  r.titleCard('Plan a write: current and write time<small>JEOL 9500 · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="jeol"]', null, 1.0); await r.idle(0.5); r.highlight('.machine-banner', 4); await r.moveTo(await r.at('.machine-banner', null, 150), 1.0); });
  await r.segment('pattern', async () => { r.highlight('#jlPattern', 6); await r.moveTo(await r.at('#jlPattern', null, 60), 0.9); await r.moveTo(await r.at('#jlPattern', null, 220, 10), 2.0); });
  await r.segment('resist', async () => { await typeJ('#jlBase', '300', 0.7); r.highlight('#jlBase', 2.5); await r.idle(0.6); });
  await r.segment('sweep', async () => {
    await r.ensureVisible('#jlSweep'); r.highlight('#jlSweep', 6); await r.moveTo(await r.at('#jlSweep', null, 60, -40), 0.9); await r.moveTo(await r.at('#jlSweep', null, 60, 60), 1.6);
    const ok = await r.ev(`(() => { const t = [...document.querySelectorAll('#jlSweep tr[data-cal]')].find((x) => /fastest/.test(x.innerText)); return t ? t.dataset.cal : null; })()`);
    if (ok) { await r.moveTo(await row(ok), 0.8); await r.click(); await r.idle(0.6); }
  });
  await r.segment('shot', async () => { await r.scrollTop(0.6); r.highlight('#jlShot', 4); await r.moveTo(await r.at('#jlShot', null, 60), 0.9); await r.idle(1.5); });
  await r.segment('pitch', async () => { await typeJ('#jlPitch', '8', 0.6); r.highlight('#jlShot', 3); await r.moveTo(await r.at('#jlShot', null, 60), 0.7); await r.idle(0.8); await r.ensureVisible('#jlSweep'); r.highlight('#jlSweep', 2.5); await r.moveTo(await r.at('#jlSweep'), 0.8); await r.scrollTop(0.5); await typeJ('#jlPitch', '4', 0.5); });
  await r.segment('time', async () => { r.highlight('#jlTimePanel', 8); await r.moveTo(await r.at('#jlTime', null, 40, -20), 0.9); await r.moveTo(await r.at('#jlTime', null, 120, 40), 2.0); });
  await r.segment('array', async () => { await r.ensureVisible('#jlNX'); await typeJ('#jlNX', '3', 0.6); await typeJ('#jlNY', '2', 0.5); await typeJ('#jlDX', '5000', 0.5); await typeJ('#jlDY', '5000', 0.5); await r.scrollTop(0.5); r.highlight('#jlTimePanel', 2.5); await r.moveTo(await r.at('#jlTime'), 0.8); });
  await r.segment('outro', async () => { await r.ensureVisible('#jlRanks'); r.highlight('#jlRanks', 2.5); await r.moveTo(await r.at('#jlRanks'), 0.9); });
}
