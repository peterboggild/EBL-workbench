// Profile a running Node process from outside (it may be stuck in synchronous code): start it with
// --inspect=PORT, then  node test/prof-attach.mjs PORT SECONDS  prints the top self-time functions.
const PORT = +(process.argv[2] || 9230), SECS = +(process.argv[3] || 30);
const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
const ws = new WebSocket(list[0].webSocketDebuggerUrl);
let id = 0; const wait = new Map();
const send = (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m.result); wait.delete(m.id); } };
await new Promise((r) => { ws.onopen = r; });
await send('Profiler.enable');
await send('Profiler.start');
await new Promise((r) => setTimeout(r, SECS * 1000));
const { profile } = await send('Profiler.stop');
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const dt = (profile.endTime - profile.startTime) / profile.samples.length;
const self = new Map(), incl = new Map(), parent = new Map();
for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
const key = (n) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`;
for (const s of profile.samples) {
  let n = byId.get(s); self.set(key(n), (self.get(key(n)) || 0) + dt);
  const seen = new Set();
  for (let id2 = s; id2 != null; id2 = parent.get(id2)) { const k = key(byId.get(id2)); if (!seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) || 0) + dt); } }
}
console.log('self time:');
for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(`  ${(v / 1e6).toFixed(2).padStart(7)} s  ${k}`);
console.log('inclusive (call chain):');
for (const [k, v] of [...incl].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(`  ${(v / 1e6).toFixed(2).padStart(7)} s  ${k}`);
ws.close();
