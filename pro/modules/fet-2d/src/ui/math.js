// Equations as MathML, written in a small TeX-like notation so that the source stays readable.
//   tex('σ = n e μ')                       inline:  <math>…</math>
//   tex('C_\\text{g} = \\frac{ε_0 ε_r}{d}', true)   display (block, centred)
// Notation: letters are identifiers (italic), digits numbers, the rest operators;
//   _x ^x _{…} ^{…}      sub- and superscripts (both on one base: x_a^b)
//   \frac{a}{b}  \sqrt{a}  \text{upright words}  {…} a group  \, a thin space  \quad a wide one
//   \op{ln} an upright function name;  \left( … \right) stretchy brackets around tall content
// Descriptive subscripts are upright by convention (V_\text{th}, n_\text{imp}); variables as subscripts
// stay italic (k_F, E_c).

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const OPS = new Set('=+−-·×/(),|±≈→≡<>≤≥≫≪∝:;!∇'.split(''));

function parse(s, i = 0, stop = '') {
  const out = [];
  const push = (node) => out.push(node);
  const atom = () => {                       // one atom at s[i], or null at the end / stop
    while (s[i] === ' ') i++;
    if (i >= s.length || (stop && s[i] === stop)) return null;
    const ch = s[i];
    if (ch === '{') { const r = parse(s, i + 1, '}'); i = r.i + 1; return `<mrow>${r.html}</mrow>`; }
    if (ch === '\\') {
      const m = /^\\([a-zA-Z]+|,|;)/.exec(s.slice(i)); const name = m ? m[1] : '';
      i += 1 + name.length;
      const arg = () => { while (s[i] === ' ') i++; const r = parse(s, i + 1, '}'); i = r.i + 1; return r; };
      const raw = () => { while (s[i] === ' ') i++; const j = s.indexOf('}', i); const t = s.slice(i + 1, j); i = j + 1; return t; };
      if (name === 'frac') { const a = arg(), b = arg(); return `<mfrac><mrow>${a.html}</mrow><mrow>${b.html}</mrow></mfrac>`; }
      if (name === 'sqrt') { const a = arg(); return `<msqrt>${a.html}</msqrt>`; }
      if (name === 'text') return `<mtext>${esc(raw()).replace(/^ | $/g, ' ')}</mtext>`;   // MathML trims spaces at the ends of text: keep them
      if (name === 'op') return `<mi mathvariant="normal">${esc(raw())}</mi>`;
      if (name === ',') return '<mspace width="0.17em"/>';
      if (name === ';') return '<mspace width="0.28em"/>';
      if (name === 'quad') return '<mspace width="1em"/>';
      if (name === 'left' || name === 'right') { const c = s[i++]; return `<mo stretchy="true">${esc(c)}</mo>`; }
      return `<mtext>\\${esc(name)}</mtext>`;
    }
    if (/[0-9]/.test(ch)) { const m = /^[0-9]+(\.[0-9]+)?/.exec(s.slice(i)); i += m[0].length; return `<mn>${m[0]}</mn>`; }
    i++;
    if ('()|[]'.includes(ch)) return `<mo stretchy="false">${esc(ch)}</mo>`;   // plain brackets keep their size; \left( … \right) stretch
    if (OPS.has(ch)) return `<mo>${esc(ch === '-' ? '−' : ch)}</mo>`;
    return `<mi>${esc(ch)}</mi>`;
  };
  for (;;) {
    let base = atom(); if (base === null) break;
    let sub = null, sup = null;
    for (;;) {
      while (s[i] === ' ') i++;
      if (s[i] === '_' && sub === null) { i++; sub = atom(); } else if (s[i] === '^' && sup === null) { i++; sup = atom(); } else break;
    }
    if (sub !== null && sup !== null) base = `<msubsup>${base}${sub}${sup}</msubsup>`;
    else if (sub !== null) base = `<msub>${base}${sub}</msub>`;
    else if (sup !== null) base = `<msup>${base}${sup}</msup>`;
    push(base);
  }
  return { html: out.join(''), i };
}

export function tex(src, display = false) {
  return `<math xmlns="http://www.w3.org/1998/Math/MathML"${display ? ' display="block"' : ''}><mrow>${parse(src).html}</mrow></math>`;
}
// Symbols written in running text as X<sub>y</sub> (and X<sub>y</sub><sup>z</sup>) become inline MathML, so
// that a symbol looks the same in a sentence as in the equations. A one-character subscript is a variable
// (italic: E_F, ε_0), a longer one a label (upright: V_th, n_imp).
export function mathify(html) {
  const part = (t) => (/^[A-Za-z0-9]$/.test(t) ? `{${t}}` : `\\text{${t}}`);
  return html.replace(/([A-Za-zα-ωΑ-Ωħ□])(\*?)<sub>([^<]{1,12})<\/sub>(?:<sup>([^<]{1,6})<\/sup>)?/g,
    (all, base, star, sb, sp) => tex(`${base}${star ? '^*' : ''}_${part(sb)}${sp ? `^{${sp}}` : ''}`));
}
// a display equation in its box; several lines: pass several strings
export const eqBox = (...lines) => `<div class="eq">${lines.map((l) => tex(l, true)).join('')}</div>`;
