// JEOL 9500 — dose ranks, the corrected pattern as dose classes, the jobdeck and schedule, BEAMER, wrtest.
export const segments = [
  { id: 'intro', text: "A plan becomes a job through three files: the pattern, which BEAMER makes, and the jobdeck and the schedule, which this tab writes." },
  { id: 'ranks', text: "The dose ranks, MODULAT: each rank is a percentage of RESIST, written into the jobdeck. The machine multiplies every figure's shot time by its rank's factor. With design doses, each distinct dose becomes one rank.",
    sub: "The dose ranks (MODULAT): each rank is a % of RESIST, written into the jobdeck; the machine scales each figure's shot time by its rank. With design doses, each distinct dose is one rank." },
  { id: 'corr', text: "For a corrected pattern, run the fractured correction in the Exposure tab, and use it as writing data." },
  { id: 'classes', text: "Now the source is the fractured writing data: rank k is dose class k, the G D S datatype the dose-class export gives it. Unused classes are greyed out. Corrected patterns have ranks below a hundred percent: the shortest shot gets shorter, so check the current table again.",
    sub: "Now the source is the fractured writing data: rank k = dose class k (the GDS datatype of the dose-class export); unused classes are grey. Ranks below 100 % shorten the shortest shot — check the current table again." },
  { id: 'names', text: "Name the job by LabAdviser's rules: the magazine in capitals and digits, at most nine; the jobdeck file name in lower case, at most twenty-four characters. The problems panel checks them.",
    sub: "Name the job by LabAdviser's rules — magazine: capitals and digits, ≤ 9; jobdeck file: lower case, ≤ 24 characters. The Problems panel checks them." },
  { id: 'files', text: "The jobdeck and the schedule, as they will be written: the array, the ranks, the beam condition, RESIST, the shot pitch. Download both.",
    sub: "The jobdeck (.jdf) and schedule (.sdf) as written — array, ranks, CALPRM, RESIST, SHOT. Download both." },
  { id: 'beamer', text: "The pattern file itself comes from BEAMER. Export the dose-class G D S, import it in BEAMER with its datatypes as dose classes, and export J E O L fifty-two, with the shot ranks equal to the datatypes. Check that mapping once on a test job.",
    sub: "The pattern (.v30) comes from BEAMER: export the dose-class GDS, import it with datatypes as dose classes, export JEOL52 with shot ranks = datatypes. Check the mapping once on a test job." },
  { id: 'wrtest', text: "At the machine: S C H D the schedule, check the placement with A C H K, and run wrtest. Load its estimate here, and compare it with this one, line by line.",
    sub: "At the machine: SCHD the schedule, ACHK the placement, run wrtest — then load its CSV here to compare, line by line." },
  { id: 'outro', text: "All of this before your session at the machine: that is LabAdviser's rule, and a good one." },
];

export async function run(r) {
  const bub = (sel, type = 'input') => r.ev(`document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new Event(${JSON.stringify(type)}, { bubbles: true }))`);
  const typeJ = async (sel, v, sec) => { await r.type(sel, v, sec); await bub(sel, 'input'); await bub(sel, 'change'); await r.idle(0.3); };
  r.titleCard('Dose ranks and the job files<small>JEOL 9500 · EBL Workbench tutorial</small>', 2.4);
  await r.idle(2.4);
  await r.segment('intro', async () => { await r.clickEl('#tabs button[data-tab="jeol"]', null, 1.0); await typeJ('#jlBase', '300', 0.5); await r.idle(0.4); });
  await r.segment('ranks', async () => { await r.ensureVisible('#jlRanks'); r.highlight('#jlRanks', 7); await r.moveTo(await r.at('#jlRanks', null, 40, 0), 0.9); await r.moveTo(await r.at('#jlRanks', null, 160, 20), 2.0); });
  await r.segment('corr', async () => {
    await r.scrollTop(0.5); await r.clickEl('#tabs button[data-tab="exposure"]', null, 0.9); await r.idle(0.4);
    await r.choose('#exPcMethod', 'frac', 'Fractured — edges, corners, interior'); await r.clickEl('#exFrRun', null, 0.7);
    await r.skipUntil(`!document.getElementById('exFrApply').disabled`, '⏩ correcting — skipped in the video');
    await r.clickEl('#exFrApply', null, 0.7); await r.idle(0.5);
  });
  await r.segment('classes', async () => {
    await r.clickEl('#tabs button[data-tab="jeol"]', null, 0.9); await r.idle(0.6);
    r.highlight('#jlPattern', 3); await r.moveTo(await r.at('#jlPattern', null, 120), 0.9); await r.idle(0.8);
    await r.ensureVisible('#jlRanks'); r.highlight('#jlRanks', 3.5); await r.moveTo(await r.at('#jlRanks', null, 60, 0), 0.8); await r.idle(0.8);
    await r.ensureVisible('#jlSweep'); r.highlight('#jlSweep', 2.5); await r.moveTo(await r.at('#jlSweep'), 0.8);
  });
  await r.segment('names', async () => { await r.scrollTop(0.5); await r.ensureVisible('#jlMag'); await typeJ('#jlMag', 'MYCHIP1', 0.6); await typeJ('#jlJdf', 'mychip_corrected', 0.6); await r.ensureVisible('#jlChecks'); r.highlight('#jlChecks', 2.5); await r.moveTo(await r.at('#jlChecks'), 0.8); });
  await r.segment('files', async () => { await r.ensureVisible('#jlJdfText'); r.highlight('#jlJdfText', 3.5); await r.moveTo(await r.at('#jlJdfText', null, 40, 0), 0.9); await r.idle(0.8); r.highlight('#jlSdfText', 3); await r.moveTo(await r.at('#jlSdfText', null, 40, 0), 0.8); await r.idle(0.6); r.highlight('#jlDlJdf', 1.5); await r.moveTo(await r.at('#jlDlJdf'), 0.6); await r.moveTo(await r.at('#jlDlSdf'), 0.5); });
  await r.segment('beamer', async () => { r.highlight('#jlDlGds', 3); await r.moveTo(await r.at('#jlDlGds'), 0.8); await r.idle(0.6); await r.ensureVisible('#jlV30Name'); r.highlight('#jlV30Name', 4); await r.moveTo(await r.at('#jlV30Name'), 0.8); await r.idle(1.0); });
  await r.segment('wrtest', async () => { await r.ensureVisible('#jlCsv'); r.highlight('#jlCsv', 4); await r.moveTo(await r.at('#jlCsv'), 0.9); await r.idle(1.5); });
  await r.segment('outro', async () => { await r.scrollTop(0.6); r.highlight('#jlChecks', 2.5); await r.moveTo(await r.at('#jlChecks'), 0.9); });
}
