// MP4 defragmenter for the browser: Chromium's MediaRecorder writes a FRAGMENTED MP4 (an empty moov,
// then moof + mdat pairs), which PowerPoint refuses ("cannot insert a video from the selected file").
// defragment(u8) rewrites it as an ordinary MP4 — one moov with full sample tables at the front, then one
// mdat; the samples are copied byte for byte, nothing is re-encoded. Throws on anything it does not
// understand (the caller keeps the original).
//
// Ported 2026-12-10 from Screenshooter (00 VSCODE/Screenshooter/app/mp4fix.js, Node, verified there with
// PowerPoint over COM): the algorithm below is that file's, unchanged; Buf supplies the few Buffer methods
// it uses on a plain Uint8Array. Gate G23 checks the two give identical bytes.

class Buf extends Uint8Array {
  static alloc(n) { return new Buf(n); }
  static from(x, enc) {
    if (typeof x === 'string') { const b = new Buf(x.length); for (let i = 0; i < x.length; i++) b[i] = x.charCodeAt(i) & 255; return b; }
    const b = new Buf(x.length); b.set(x); return b;
  }
  static concat(list) { let n = 0; for (const p of list) n += p.length; const b = new Buf(n); let o = 0; for (const p of list) { b.set(p, o); o += p.length; } return b; }
  get dv() { return new DataView(this.buffer, this.byteOffset, this.byteLength); }
  readUInt32BE(i) { return this.dv.getUint32(i); }
  readInt32BE(i) { return this.dv.getInt32(i); }
  readBigUInt64BE(i) { return this.dv.getBigUint64(i); }
  writeUInt32BE(v, i = 0) { this.dv.setUint32(i, v >>> 0); return i + 4; }
  writeInt32BE(v, i = 0) { this.dv.setInt32(i, v | 0); return i + 4; }
  writeBigUInt64BE(v, i = 0) { this.dv.setBigUint64(i, BigInt(v)); return i + 8; }
  write(s, i = 0) { for (let k = 0; k < s.length; k++) this[i + k] = s.charCodeAt(k) & 255; return s.length; }
  toString(enc, s = 0, e = this.length) { let r = ''; for (let k = s; k < e; k++) r += String.fromCharCode(this[k]); return r; }
}
const Buffer = Buf;

function boxes(b, s, e) {
  const out = [];
  let i = s;
  while (i + 8 <= e) {
    let n = b.readUInt32BE(i), h = 8;
    const type = b.toString('latin1', i + 4, i + 8);
    if (n === 1) { n = Number(b.readBigUInt64BE(i + 8)); h = 16; } else if (n === 0) n = e - i;
    if (n < h || i + n > e) throw new Error('bad box ' + type + ' at ' + i);
    out.push({ type, start: i, body: i + h, end: i + n });
    i += n;
  }
  return out;
}
const child = (b, box, type) => boxes(b, box.body, box.end).find(x => x.type === type);
const need = (x, what) => { if (!x) throw new Error('missing ' + what); return x; };

function box(type, ...parts) {
  const body = Buffer.concat(parts);
  const h = Buffer.alloc(8);
  h.writeUInt32BE(body.length + 8, 0); h.write(type, 4, 'latin1');
  return Buffer.concat([h, body]);
}
function full(type, ver, flags, ...parts) {
  const vf = Buffer.alloc(4); vf.writeUInt32BE(((ver & 255) << 24) | (flags & 0xffffff), 0);
  return box(type, vf, ...parts);
}
const u32 = (...v) => { const x = Buffer.alloc(4 * v.length); v.forEach((n, k) => x.writeUInt32BE(n >>> 0, 4 * k)); return x; };
const i32 = (...v) => { const x = Buffer.alloc(4 * v.length); v.forEach((n, k) => x.writeInt32BE(n | 0, 4 * k)); return x; };

// Rewrites the duration field of mvhd / tkhd / mdhd in a copy of the box.
function withDuration(b, bx, dur) {
  const c = Buffer.from(b.subarray(bx.start, bx.end));
  const h = bx.body - bx.start, ver = c[h];
  const at = { mvhd: ver ? 24 : 16, mdhd: ver ? 24 : 16, tkhd: ver ? 28 : 20 }[bx.type];
  if (ver) c.writeBigUInt64BE(BigInt(dur), h + at); else c.writeUInt32BE(Math.min(dur, 0xffffffff), h + at);
  return c;
}

function defragment(b) {
  const top = boxes(b, 0, b.length);
  const moov = need(top.find(x => x.type === 'moov'), 'moov');
  const mvhd = need(child(b, moov, 'mvhd'), 'mvhd');
  const movieScale = b.readUInt32BE(mvhd.body + (b[mvhd.body] ? 20 : 12));

  // Tracks and their defaults (trex).
  const tracks = new Map();
  for (const t of boxes(b, moov.body, moov.end).filter(x => x.type === 'trak')) {
    const tkhd = need(child(b, t, 'tkhd'), 'tkhd');
    const id = b.readUInt32BE(tkhd.body + (b[tkhd.body] ? 20 : 12));
    const mdia = need(child(b, t, 'mdia'), 'mdia');
    const mdhd = need(child(b, mdia, 'mdhd'), 'mdhd');
    const scale = b.readUInt32BE(mdhd.body + (b[mdhd.body] ? 20 : 12));
    tracks.set(id, { id, trak: t, tkhd, mdia, mdhd, scale, samples: [], next: null, def: { dur: 0, size: 0, flags: 0 } });
  }
  if (!tracks.size) throw new Error('no tracks');
  const mvex = child(b, moov, 'mvex');
  if (mvex) for (const x of boxes(b, mvex.body, mvex.end).filter(x => x.type === 'trex')) {
    const tr = tracks.get(b.readUInt32BE(x.body + 4));
    if (tr) tr.def = { dur: b.readUInt32BE(x.body + 12), size: b.readUInt32BE(x.body + 16), flags: b.readUInt32BE(x.body + 20) };
  }

  // Every sample of every fragment: where it is, how big, how long, sync or not.
  for (const moof of top.filter(x => x.type === 'moof')) {
    let prevEnd = moof.start;
    for (const traf of boxes(b, moof.body, moof.end).filter(x => x.type === 'traf')) {
      const tfhd = need(child(b, traf, 'tfhd'), 'tfhd');
      const fl = b.readUInt32BE(tfhd.body) & 0xffffff;
      const tr = tracks.get(b.readUInt32BE(tfhd.body + 4));
      if (!tr) throw new Error('fragment for an unknown track');
      let p = tfhd.body + 8, base = (fl & 0x20000) ? moof.start : prevEnd;
      const def = { ...tr.def };
      if (fl & 1) { base = Number(b.readBigUInt64BE(p)); p += 8; }
      if (fl & 2) p += 4;
      if (fl & 8) { def.dur = b.readUInt32BE(p); p += 4; }
      if (fl & 0x10) { def.size = b.readUInt32BE(p); p += 4; }
      if (fl & 0x20) { def.flags = b.readUInt32BE(p); p += 4; }
      const tfdt = child(b, traf, 'tfdt');
      if (tfdt) {
        const t0 = b[tfdt.body] ? Number(b.readBigUInt64BE(tfdt.body + 4)) : b.readUInt32BE(tfdt.body + 4);
        if (tr.next === null) tr.first = t0;
        else if (tr.samples.length && t0 !== tr.next) {
          // A gap or overlap between fragments: the previous sample takes it up.
          const last = tr.samples[tr.samples.length - 1];
          last.dur = Math.max(1, last.dur + (t0 - tr.next));
        }
        tr.next = t0;
      } else if (tr.next === null) { tr.next = 0; tr.first = 0; }
      let pos = base;
      for (const trun of boxes(b, traf.body, traf.end).filter(x => x.type === 'trun')) {
        const vf = b.readUInt32BE(trun.body), ver = vf >>> 24, rf = vf & 0xffffff;
        const count = b.readUInt32BE(trun.body + 4);
        let q = trun.body + 8, firstFlags = null;
        if (rf & 1) { pos = base + b.readInt32BE(q); q += 4; }
        if (rf & 4) { firstFlags = b.readUInt32BE(q); q += 4; }
        let chunk = null;
        for (let k = 0; k < count; k++) {
          let dur = def.dur, size = def.size, flags = k === 0 && firstFlags !== null ? firstFlags : def.flags, cts = 0;
          if (rf & 0x100) { dur = b.readUInt32BE(q); q += 4; }
          if (rf & 0x200) { size = b.readUInt32BE(q); q += 4; }
          if (rf & 0x400) { flags = b.readUInt32BE(q); q += 4; }
          if (rf & 0x800) { cts = ver ? b.readInt32BE(q) : b.readUInt32BE(q); q += 4; }
          if (pos + size > b.length) throw new Error('sample outside the file');
          if (!chunk) { chunk = { track: tr, time: tr.next / tr.scale, samples: [] }; tr.chunks = tr.chunks || []; tr.chunks.push(chunk); }
          const s = { pos, size, dur, sync: !(flags & 0x10000), cts };
          tr.samples.push(s); chunk.samples.push(s);
          pos += size; tr.next += dur;
        }
      }
      prevEnd = pos;
    }
  }

  const live = [...tracks.values()].filter(t => t.samples.length);
  if (!live.length) throw new Error('no samples');

  // Sample data in time order across the tracks (interleaved, as players like).
  const chunks = live.flatMap(t => t.chunks).sort((a, c) => a.time - c.time);

  function buildMoov(chunkOffsets, wide) {
    const traks = [];
    let movieDur = 0;
    for (const tr of live) {
      const S = tr.samples;
      const mediaDur = S.reduce((n, s) => n + s.dur, 0);
      const start = tr.first || 0;   // media time of the first sample
      const trackDur = Math.round((mediaDur + start) / tr.scale * movieScale);
      movieDur = Math.max(movieDur, trackDur);
      const stts = []; for (const s of S) { const l = stts[stts.length - 1]; if (l && l[1] === s.dur) l[0]++; else stts.push([1, s.dur]); }
      const anyCts = S.some(s => s.cts), negCts = S.some(s => s.cts < 0);
      const ctts = []; if (anyCts) for (const s of S) { const l = ctts[ctts.length - 1]; if (l && l[1] === s.cts) l[0]++; else ctts.push([1, s.cts]); }
      const sync = S.every(s => s.sync) ? null : S.map((s, k) => s.sync ? k + 1 : 0).filter(Boolean);
      const stsc = []; tr.chunks.forEach((c, k) => { const l = stsc[stsc.length - 1]; if (!l || l[1] !== c.samples.length) stsc.push([k + 1, c.samples.length, 1]); });
      const offs = tr.chunks.map(c => chunkOffsets.get(c));
      const old = need(child(b, need(child(b, need(child(b, tr.mdia, 'minf'), 'minf'), 'stbl'), 'stbl'), 'stsd'), 'stsd');
      const stbl = box('stbl',
        Buffer.from(b.subarray(old.start, old.end)),
        full('stts', 0, 0, u32(stts.length), u32(...stts.flat())),
        ...(anyCts ? [full('ctts', negCts ? 1 : 0, 0, u32(ctts.length), Buffer.concat(ctts.map(([n, o]) => Buffer.concat([u32(n), i32(o)]))))] : []),
        ...(sync ? [full('stss', 0, 0, u32(sync.length), u32(...sync))] : []),
        full('stsc', 0, 0, u32(stsc.length), u32(...stsc.flat())),
        full('stsz', 0, 0, u32(0, S.length), u32(...S.map(s => s.size))),
        wide ? full('co64', 0, 0, u32(offs.length), Buffer.concat(offs.map(o => { const x = Buffer.alloc(8); x.writeBigUInt64BE(BigInt(o)); return x; })))
             : full('stco', 0, 0, u32(offs.length), u32(...offs)));
      // minf and mdia keep everything but the sample table, which is replaced.
      const minf = need(child(b, tr.mdia, 'minf'), 'minf');
      const minfNew = box('minf', ...boxes(b, minf.body, minf.end).map(x => x.type === 'stbl' ? stbl : Buffer.from(b.subarray(x.start, x.end))));
      const mdiaNew = box('mdia', ...boxes(b, tr.mdia.body, tr.mdia.end).map(x =>
        x.type === 'mdhd' ? withDuration(b, x, mediaDur) : x.type === 'minf' ? minfNew : Buffer.from(b.subarray(x.start, x.end))));
      // A track that starts later than the others waits with an empty edit.
      const edts = start > 0 ? [box('edts', full('elst', 0, 0, u32(2), u32(Math.round(start / tr.scale * movieScale)), i32(-1), u32(0x10000),
        u32(Math.round(mediaDur / tr.scale * movieScale)), i32(0), u32(0x10000)))] : [];
      traks.push(box('trak', ...boxes(b, tr.trak.body, tr.trak.end).filter(x => x.type !== 'edts').flatMap(x =>
        x.type === 'tkhd' ? [withDuration(b, x, trackDur), ...edts] : x.type === 'mdia' ? [mdiaNew] : [Buffer.from(b.subarray(x.start, x.end))])));
    }
    const rest = boxes(b, moov.body, moov.end).filter(x => !['mvhd', 'trak', 'mvex'].includes(x.type)).map(x => Buffer.from(b.subarray(x.start, x.end)));
    return box('moov', withDuration(b, mvhd, movieDur), ...traks, ...rest);
  }

  const ftyp = box('ftyp', Buffer.from('isom', 'latin1'), u32(0x200), Buffer.from('isomiso2avc1mp41', 'latin1'));
  const dataLen = chunks.reduce((n, c) => n + c.samples.reduce((m, s) => m + s.size, 0), 0);
  const big = dataLen + 16 > 0xffffffff;
  const mdatHead = big ? 16 : 8;
  // The moov's size does not depend on the offset values, so build it once
  // to measure, then again with the real offsets.
  const place = (moovLen) => {
    const m = new Map(); let o = ftyp.length + moovLen + mdatHead;
    for (const c of chunks) { m.set(c, o); o += c.samples.reduce((n, s) => n + s.size, 0); }
    return m;
  };
  const wide = ftyp.length + 1e6 + mdatHead + dataLen > 0xffffffff;
  const probe = buildMoov(place(0), wide);
  const moovOut = buildMoov(place(probe.length), wide);
  if (moovOut.length !== probe.length) throw new Error('moov size changed');

  const head = Buffer.alloc(mdatHead);
  if (big) { head.writeUInt32BE(1, 0); head.write('mdat', 4, 'latin1'); head.writeBigUInt64BE(BigInt(dataLen + 16), 8); }
  else { head.writeUInt32BE(dataLen + 8, 0); head.write('mdat', 4, 'latin1'); }
  const parts = [ftyp, moovOut, head];
  for (const c of chunks) for (const s of c.samples) parts.push(b.subarray(s.pos, s.pos + s.size));
  return Buffer.concat(parts);
}

// u8: the fragmented file (Uint8Array or ArrayBuffer) → a Uint8Array of the ordinary MP4
export function defragmentMP4(u8) {
  const b = Buf.from(u8 instanceof ArrayBuffer ? new Uint8Array(u8) : u8);
  return new Uint8Array(defragment(b));
}
