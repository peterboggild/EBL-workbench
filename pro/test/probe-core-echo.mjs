import { startCore } from '../desktop/core.mjs';
const core = await startCore({ log: (s) => console.log(s) });
console.log('hello:', core.version, [...core.supports].join(','), JSON.stringify(core.limits));
const data = new Float64Array(1e6).map((_, i) => i);
const r = await core.request('echo', { n: 5, data, text: 'hi' });
console.log('echo:', Array.from(r.data).join(' '), 'sumIn', r.sumIn, '(want', (1e6 - 1) * 1e6 / 2, ')', r.text, r.data instanceof Float64Array);
try { await core.request('nope', {}); } catch (e) { console.log('error path:', e.message); }
try { await core.request('pecSolve', { token: 99, prob: {} }); } catch (e) { console.log('error path 2:', e.message); }
const r2 = await core.request('echo', { n: 1 });
console.log('still alive after errors:', r2.data.length === 1);
core.close();
