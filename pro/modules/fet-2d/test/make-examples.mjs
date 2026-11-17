// Writes the MoS₂ and hBN/graphene/hBN example recipes from the two graphene ones (same masks, same
// resist steps), and prints what the device reader makes of them.   node test/make-examples.mjs
import fs from 'node:fs';
import { createFabEngine } from '../src/core/ebw.js';
import { extractDevice } from '../src/core/device.js';

const dir = new URL('../examples/', import.meta.url);
const load = (f) => JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'));
const save = (f, r) => fs.writeFileSync(new URL(f, dir), JSON.stringify(r, null, 1) + '\n');
const clone = (o) => JSON.parse(JSON.stringify(o));
const step = (type, params = {}) => ({ type, params });

// MoS₂ transistor: the two-terminal device with a monolayer of MoS₂ and Au straight on it (no O₂ plasma)
const mos2 = clone(load('two-terminal.json'));
for (const s of mos2.steps) if (s.type === 'transfer_2d') s.params = { material: 'MOS2', flakeSize: s.params.flakeSize, layerThick: 1 };
mos2.steps = mos2.steps.filter((s) => !(s.type === 'deposit' && s.params.material === 'CR'));
save('mos2-transistor.json', mos2);

// hBN/graphene/hBN Hall bar with edge contacts: the bar is etched out of the stack with SF₆ (hBN) and
// O₂ plasma (graphene); the contact windows are etched through the stack, then metallised
const hall = load('hall-bar.json'), enc = clone(hall);
const spin = hall.steps.find((s) => s.type === 'spinresist'), develop = hall.steps.find((s) => s.type === 'develop');
const rect = (xNm, yNm, wNm, hNm) => ({ type: 'rect', xNm, yNm, wNm, hNm, dose: 400 });
const expose = (shapes) => step('expose', { source: 'custom', pattern: 'custom', dose: 400, maskShapes: shapes });
const through = [step('etch_sf6', { depth: 14 }), step('descum', { time: 40, rate: 0.5, grSecPerML: 10 }), step('etch_sf6', { depth: 14 }), step('descum', { time: 10, rate: 0.5, grSecPerML: 3 })];   // top hBN, graphene, bottom hBN, and an O₂ flash that leaves a fresh graphene edge
enc.steps = [
  hall.steps[0],                                                          // 90 nm SiO₂
  step('transfer_2d', { material: 'HBN_GRAPHENE_HBN', flakeSize: 1800, layerThick: 10 }),
  // 1. the mesa: everything but a 400 nm bar with two 200 nm voltage arms is etched away
  clone(spin), expose([rect(0, 0, 3000, 800), rect(0, 1200, 1100, 800), rect(1300, 1200, 400, 800), rect(1900, 1200, 1100, 800), rect(1100, 1650, 200, 350), rect(1700, 1650, 200, 350)]), clone(develop),
  ...through, step('strip'),
  // 2. the contacts: windows etched through the stack across the bar's ends and the arms, then Cr/Au
  clone(spin), expose([rect(300, 700, 700, 600), rect(2000, 700, 700, 600), rect(950, 1450, 400, 450), rect(1650, 1450, 400, 450)]), clone(develop),
  ...through, step('deposit', { material: 'CR', thickness: 5, method: 'directional' }), step('deposit', { material: 'AU', thickness: 60, method: 'directional' }), step('strip'),
];
save('hbn-graphene-hbn.json', enc);

for (const f of ['mos2-transistor.json', 'hbn-graphene-hbn.json']) {
  const rec = load(f), e = createFabEngine(), flow = e.replay(rec.substrate, rec.steps), dev = extractDevice(e, flow, rec);
  console.log(`\n${f}: kind ${dev.kind}, ok ${dev.ok}, layers ${dev.chLayers}, width ${dev.widthNm} nm, top hBN ${dev.fracTopHBN.toFixed(2)}, bottom hBN ${dev.fracBotHBN.toFixed(2)}`);
  for (const fl of flow) if (!fl.ok) console.log('  step failed:', fl.type, fl.error);
  for (const c of dev.checks) console.log(`  [${c.level}] ${c.title}: ${c.text}`);
}
