// Seeded random numbers: a device instance is fully given by its seed, so a teacher can ask for
// "instance K7Q2" and get the same chip again.

export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRng(seed) {
  const u = mulberry32(typeof seed === 'string' ? hashSeed(seed) : seed);
  let spare = null;
  const gauss = () => {
    if (spare !== null) { const s = spare; spare = null; return s; }
    let a, b, r;
    do { a = 2 * u() - 1; b = 2 * u() - 1; r = a * a + b * b; } while (r >= 1 || r === 0);
    const f = Math.sqrt((-2 * Math.log(r)) / r);
    spare = b * f; return a * f;
  };
  return {
    uniform: u,
    gauss,
    // a positive quantity with a relative spread (lognormal, median = 1)
    spread: (rel) => Math.exp(rel * gauss()),
    range: (a, b) => a + (b - a) * u(),
  };
}

// short, readable instance codes (no 0/O, 1/I)
const ALPH = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export function newInstanceCode() {
  let s = '';
  const buf = new Uint32Array(4);
  (globalThis.crypto || { getRandomValues: (b) => { for (let i = 0; i < b.length; i++) b[i] = (Math.random() * 2 ** 32) >>> 0; return b; } }).getRandomValues(buf);
  for (let i = 0; i < 4; i++) s += ALPH[buf[i] % ALPH.length];
  return s;
}
