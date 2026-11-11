// JEOL 9500 — warnings, common mistakes and pitfalls (verified against the code 2026-10-07).
export const segments = [
  { id: 'intro', text: "The JEOL tab plans a real write. A mistake here costs machine time, so these are the things to check." },
  { id: 'machine', text: "First: it is machine-specific. The time model and the beam conditions are those of the J B X ninety-five hundred F S at D T U Nanolab, fitted to its own write-time estimates. For another machine, even another ninety-five hundred, the numbers will not apply.",
    sub: "First: it is machine-specific — the JBX-9500FS at DTU Nanolab, its beam conditions, and a time model fitted to its own estimates. For another machine, even another 9500, the numbers will not apply." },
  { id: 'resist', text: "Second: RESIST. The Workbench's doses are relative to the nominal dose, one hundred. RESIST is the absolute dose, in micro coulombs per square centimetre, at which that nominal is written, and every rank is a percentage of it. Left blank, the doses are taken as absolute: a hundred micro coulombs. The shot times, the write time and the suggested beam are only right once RESIST is your real dose.",
    sub: "Second: RESIST — the absolute dose (µC/cm²) at which the nominal 100 is written; every rank is a % of it. Blank: the doses are taken as absolute (100 µC/cm²). Shot times, write time and the suggested beam are right only once RESIST is your real dose." },
  { id: 'shot', text: "Third: the ten nanosecond limit. The shortest shot, at the lowest dose rank, must stay above ten nanoseconds, or the exposure fails. A higher current writes faster, until it breaks the limit. The table of currents marks the ones that do; the problems panel turns red.",
    sub: "Third: the 10 ns limit. The shortest shot (the lowest rank) must stay above 10 ns or the exposure fails. Higher current writes faster — until it breaks the limit. The table marks those currents; the Problems panel turns red." },
  { id: 'std', text: "Fourth: STDCUR, the current the machine uses to compute the shot time, is set ten percent above the nominal current, so a slightly strong beam cannot break the limit. Type your own only if you know why; a new beam condition puts it back to automatic.",
    sub: "Fourth: STDCUR — the current used to compute the shot time — is 10 % above nominal, so a slightly strong beam cannot break the limit. Type your own only if you know why; a new beam condition resets it to automatic." },
  { id: 'notw', text: "Fifth: markers, device areas and high resolution zones are not written. The pattern line says which layers were left out." },
  { id: 'beamer', text: "Sixth: the pattern file itself, the v thirty, is still made in BEAMER, from the dose class G D S. Rank number k must be dose class k. Check that mapping once on a test job before you trust it with a real one.",
    sub: "Sixth: the pattern file (.v30) is still made in BEAMER, from the dose-class GDS. Rank k must be dose class k — check the mapping once on a test job before a real one." },
  { id: 'names', text: "Seventh: the names follow LabAdviser's rules. The magazine: at most nine capital letters and digits, starting with a letter. The jobdeck file: at most twenty-four characters, no capitals, no spaces. Break a rule, and the problems panel says so." ,
    sub: "Seventh: names follow LabAdviser's rules — magazine ≤ 9 capitals and digits, starting with a letter; jobdeck file ≤ 24 characters, no capitals, no spaces. Break one and Problems says so." },
  { id: 'hand', text: "Eighth: the files are for a first print. Alignment to marks, G L M DET and CHIP AL, is added by hand, following LabAdviser. And SCHD, ACHK and wrtest are run at the machine, before your session.",
    sub: "Eighth: the files are for a first print. Alignment (GLMDET, CHIPAL) is added by hand, following LabAdviser; SCHD, ACHK and wrtest are run at the machine, before your session." },
  { id: 'time', text: "Ninth: the write time is an estimate. It is close to JEOL's own when the doses and figure counts agree, but the field count is approximate, and the loading time is one measured value. Load JEOL's wrtest estimate to compare, line by line, and compare like with like.",
    sub: "Ninth: the write time is an estimate — close to JEOL's own when doses and figures agree; the field count is approximate, the loading time one measured value. Load JEOL's wrtest CSV to compare, like with like." },
  { id: 'pitch', text: "Last: the beam pitch here is this tab's own. Pattern Studio's layer beam step, used for the shot count in the Exposure tab, is separate; if they differ, the two estimates differ too." ,
    sub: "Last: the beam pitch here is this tab's own; Pattern Studio's layer beam step (used by the Exposure tab's shot count) is separate — if they differ, so do the estimates." },
  { id: 'outro', text: "Plan here, check at the machine, and write a test job first." },
];

export async function run(r) {
  const bub = (sel, type = 'input') => r.ev(`document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new Event(${JSON.stringify(type)}, { bubbles: true }))`);
  const typeJ = async (sel, v, sec) => { await r.type(sel, v, sec); await bub(sel, 'input'); await bub(sel, 'change'); await r.idle(0.3); };
  const row = (cal) => r.ev(`(() => { const t = document.querySelector('#jlSweep tr[data-cal="${cal}"]'); t.id = 'tutRow'; t.scrollIntoView({ block: 'nearest' }); const b = t.getBoundingClientRect(); return { x: b.left + 60, y: b.top + b.height / 2 }; })()`);
  r.titleCard('⚠ Warnings, common mistakes and pitfalls<small>JEOL 9500 · EBL Workbench tutorial</small>', 2.6);
  await r.idle(2.6);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="jeol"]', null, 1.0); await r.idle(0.6); });
  await r.segment('machine', async () => { r.highlight('.machine-banner', 6); await r.moveTo(await r.at('.machine-banner', null, 150), 1.0); await r.idle(1.5); await r.moveTo(await r.at('.machine-chip'), 0.8); });
  await r.segment('resist', async () => {
    r.highlight('#jlBase', 3); await r.moveTo(await r.at('#jlBase'), 0.8); await r.idle(0.6);
    r.highlight('#jlShot', 2.5); await r.moveTo(await r.at('#jlShot'), 0.7); await r.idle(0.8);
    await typeJ('#jlBase', '1000', 0.6); r.highlight('#jlShot', 2.5); await r.moveTo(await r.at('#jlShot'), 0.6); await r.idle(0.8);
    r.highlight('#jlTimePanel', 2.5); await r.moveTo(await r.at('#jlTime'), 0.8);
  });
  await r.segment('shot', async () => {
    await r.ensureVisible('#jlSweep'); r.highlight('#jlSweep', 4); await r.moveTo(await r.at('#jlSweep', null, 60, 0), 0.8); await r.idle(0.8);
    const bad = await r.ev(`(() => { const t = document.querySelector('#jlSweep tr.bad'); return t ? t.dataset.cal : null; })()`);
    if (bad) { await r.moveTo(await row(bad), 0.8); await r.click(); await r.idle(0.6); await r.ensureVisible('#jlChecks'); r.highlight('#jlChecks', 3); await r.moveTo(await r.at('#jlChecks'), 0.8); await r.idle(1.2); }
    const ok = await r.ev(`(() => { const t = [...document.querySelectorAll('#jlSweep tr[data-cal]')].find((x) => /fastest/.test(x.innerText)); return t ? t.dataset.cal : null; })()`);
    if (ok) { await r.ensureVisible('#jlSweep'); await r.moveTo(await row(ok), 0.8); await r.click(); await r.idle(0.5); }
  });
  await r.segment('std', async () => { await r.scrollTop(0.6); r.highlight('#jlStd', 3); await r.moveTo(await r.at('#jlStd'), 0.8); await r.idle(0.8); r.highlight('#jlShot', 2.5); await r.moveTo(await r.at('#jlShot'), 0.7); });
  await r.segment('notw', async () => { r.highlight('#jlPattern', 4); await r.moveTo(await r.at('#jlPattern', null, 120), 0.9); await r.idle(1.0); });
  await r.segment('beamer', async () => { await r.ensureVisible('#jlV30Name'); r.highlight('#jlV30Name', 5); await r.moveTo(await r.at('#jlV30Name'), 1.0); await r.idle(1.5); r.highlight('#jlRanks', 2.5); await r.ensureVisible('#jlRanks'); await r.moveTo(await r.at('#jlRanks'), 0.8); });
  await r.segment('names', async () => {
    await r.scrollTop(0.6); await typeJ('#jlMag', 'my job', 0.6); await r.ensureVisible('#jlChecks'); r.highlight('#jlChecks', 3); await r.moveTo(await r.at('#jlChecks'), 0.8); await r.idle(1.0);
    await r.scrollTop(0.5); await typeJ('#jlMag', 'TESTJOB1', 0.6); await r.ensureVisible('#jlChecks'); r.highlight('#jlChecks', 2); await r.moveTo(await r.at('#jlChecks'), 0.6);
  });
  await r.segment('hand', async () => { await r.scrollTop(0.5); await r.ensureVisible('#jlX0'); r.highlight('#jlX0', 2.5); await r.moveTo(await r.at('#jlX0'), 0.8); await r.idle(0.8); await r.ensureVisible('#jlCsv'); r.highlight('#jlCsv', 3); await r.moveTo(await r.at('#jlCsv'), 0.9); });
  await r.segment('time', async () => { await r.scrollTop(0.5); r.highlight('#jlTimePanel', 4.5); await r.moveTo(await r.at('#jlTime', null, 100, 40), 0.9); await r.idle(1.5); await r.ensureVisible('#jlCsv'); r.highlight('#jlCsv', 2.5); await r.moveTo(await r.at('#jlCsv'), 0.8); });
  await r.segment('pitch', async () => { await r.scrollTop(0.5); r.highlight('#jlPitch', 3); await r.moveTo(await r.at('#jlPitch'), 0.8); await r.idle(1.0); });
  await r.segment('outro', async () => { r.highlight('#jlChecks', 2.5); await r.moveTo(await r.at('#jlChecks'), 0.9); });
}
