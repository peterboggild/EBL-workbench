// Gate G0c — the PSF models that are not sums of Gaussians (power-Gaussian, spline-based) and the
// Monte Carlo suggestions of the PSF tab. Normalisation against the closed form and numeric
// integration, the fits against their own tables, the manual settings through the exposure engine,
// and the suggestion table (made by tools/precompute-psf-suggestions.mjs) for sanity.

import { check, relErr, section, summary } from './lib.js';
import { plgAt, plgCumulative, plgTable, fitPLG, splineKnots, splineTable } from '../src/core/psf/models2.js';
import { makeAnalyticPSF, MODELS } from '../src/core/psf/analytic.js';
import { radialIntegral, cumulative, makePSF } from '../src/core/psf/psf.js';
import { fitGaussians } from '../src/core/psf/fit.js';
import { psfFromSettings, psfLabel } from '../src/core/psf/settings.js';
import { SUGGESTED, SUGGESTED_ENERGIES, suggestionFor } from '../src/core/psf/suggested.js';
import { makeLibrary } from '../src/core/geom/library.js';
import { makeRect } from '../src/core/geom/shapes.js';
import { createEngine } from '../src/core/exposure/engine.js';
import { defaultPsfSettings } from '../src/core/project.js';

const PLG = { alpha: 9.5, p: 2.4, beta: 3460, eta: 0.61 };
const frac = (r, f) => { const C = cumulative(r, f), t = C[C.length - 1]; return Array.from(C, (c) => c / t); };

section('power-Gaussian');
{
  check('the model list has PLG and spline as table models', MODELS.plg?.table && MODELS.spline?.table && Object.keys(MODELS).length === 5);
  const T = plgTable(PLG);
  const I = radialIntegral(T.r, T.f);
  check('PLG table integrates to 1', Math.abs(I - 1) < 2e-3, `∫ = ${I.toFixed(5)}`);
  const R = 50, n = 20000; let num = 0;
  for (let i = 0; i < n; i++) { const r = ((i + 0.5) / n) * R; num += 2 * Math.PI * r * plgAt(PLG, r) * (R / n); }
  check('PLG closed-form cumulative agrees with numeric integration (R = 50 nm)', relErr(num, plgCumulative(PLG, R)) < 1e-6, `${num.toFixed(6)} vs ${plgCumulative(PLG, R).toFixed(6)}`);
  check('PLG core is sharper than a Gaussian of the same α at the centre', plgAt({ ...PLG, eta: 0 }, 0) > 1 / (Math.PI * PLG.alpha ** 2));
  const g = { alpha: 9, beta: 3300, eta: 0.6 };
  const P = fitPLG(T.r, T.f, frac(T.r, T.f), g, 'energy');
  check('PLG fit recovers its own table (α, p, β, η within 2 %)',
    relErr(P.alpha, PLG.alpha) < 0.02 && relErr(P.p, PLG.p) < 0.02 && relErr(P.beta, PLG.beta) < 0.02 && relErr(P.eta, PLG.eta) < 0.02,
    `α ${P.alpha.toFixed(2)} p ${P.p.toFixed(3)} β ${P.beta.toFixed(0)} η ${P.eta.toFixed(3)}, rms ${P.rms.toExponential(1)}`);
}

section('spline-based');
{
  const ref = makeAnalyticPSF({ alpha: 8.4, beta: 3600, eta: 0.66, gamma: 85, nu: 0.12, model: 'triple' });
  const knots = splineKnots(ref.r, ref.f);
  check('knots are log-spaced and non-increasing', knots.length >= 20 && knots.every((k, i) => i === 0 || (k[0] > knots[i - 1][0] && k[1] <= knots[i - 1][1])), `${knots.length} knots`);
  const T = splineTable(knots);
  const I = radialIntegral(T.r, T.f);
  check('spline table integrates to 1', Math.abs(I - 1) < 1e-6, `∫ = ${I.toFixed(7)}`);
  const Fr = frac(ref.r, ref.f), CT = frac(T.r, T.f);
  let worst = 0, j = 0;
  for (let i = 0; i < ref.r.length; i++) { while (j < T.r.length - 1 && T.r[j + 1] < ref.r[i]) j++; if (ref.r[i] >= T.r[0] && ref.r[i] <= T.r[T.r.length - 1]) worst = Math.max(worst, Math.abs(CT[j] - Fr[i])); }
  check('spline follows a triple Gaussian: cumulative within 1 %', worst < 0.01, `worst ${(worst * 100).toFixed(2)} %`);
  const fs = fitGaussians(makePSF({ r: ref.r, f: ref.f }), { model: 'spline', objective: 'energy' });
  check('fitGaussians(spline) gives knots, a DG scale and a small rms', fs.knots?.length >= 20 && fs.terms?.length && fs.rms < 0.005, `rms ${(fs.rms * 100).toFixed(3)} %`);
}

section('manual settings through the engine');
{
  const lib = makeLibrary();
  lib.cells.TOP.shapes.push(makeRect(0, 0, 30000, 30000, 100));
  const base = { ...defaultPsfSettings(), mode: 'manual' };
  const cases = [['plg', { ...base, model: 'plg', ...PLG }], ['spline', { ...base, model: 'spline', knots: suggestionFor('spline', 30).knots, knotsFrom: 'the Monte Carlo at 30 keV' }]];
  for (const [name, st] of cases) {
    const psf = psfFromSettings(st);
    check(`${name}: manual settings give a normalised table PSF with a grid scale`, !psf.gauss && psf.fit?.terms?.length && Math.abs(radialIntegral(psf.r, psf.f) - 1) < 3e-3, psfLabel(psf));
    check(`${name}: the label names the model`, name === 'plg' ? /PLG.*p 2\.40/.test(psfLabel(psf)) : /Spline \(\d+ knots/.test(psfLabel(psf)), psfLabel(psf));
    const eng = createEngine({ library: lib, psf: st });
    const [d0] = eng.doseAt([[0, 0]]);
    const nominal = 100;
    check(`${name}: the centre of a 60 µm pad gets ≈ the full dose`, Number.isFinite(d0) && d0 > 0 && relErr(d0, nominal) < 0.05, `${d0.toFixed(2)} vs ${(+nominal).toFixed(2)}`);
  }
}

section('Monte Carlo suggestions');
{
  check('suggestions at 30, 50, 100 and 120 keV', SUGGESTED_ENERGIES.join() === '30,50,100,120', SUGGESTED_ENERGIES.join());
  check('every energy has every model', SUGGESTED_ENERGIES.every((E) => Object.keys(MODELS).every((m) => SUGGESTED.energies[E].fits[m])));
  check('made by the Workbench Monte Carlo (physics only)', /Monte Carlo/.test(SUGGESTED.physics) && SUGGESTED.electrons >= 1e5, `${SUGGESTED.electrons} electrons, ${SUGGESTED.stack}`);
  const dg = SUGGESTED_ENERGIES.map((E) => SUGGESTED.energies[E].fits.double);
  check('DG β grows with energy, α 5–15 nm, η 0.4–0.8', dg.every((f, i) => i === 0 || f.beta > dg[i - 1].beta) && dg.every((f) => f.alpha > 5 && f.alpha < 15 && f.eta > 0.4 && f.eta < 0.8),
    dg.map((f) => `β ${(f.beta / 1000).toFixed(1)} µm η ${f.eta}`).join('; '));
  const b100 = SUGGESTED.energies[100].fits.double.beta / 1000;
  check('DG β at 100 keV within 20 % of Owen’s 31 µm for Si (an independent check)', relErr(b100, 31.2) < 0.2, `${b100.toFixed(1)} µm`);
  check('richer models fit at least as well as DG', SUGGESTED_ENERGIES.every((E) => { const f = SUGGESTED.energies[E].fits; return f.triple.rms <= f.double.rms * 1.01 && f['gauss-exp'].rms <= f.double.rms * 1.01 && f.spline.rms <= f.double.rms; }));
  check('PLG exponent p between 1.5 and 4', SUGGESTED_ENERGIES.every((E) => { const p = SUGGESTED.energies[E].fits.plg.p; return p > 1.5 && p < 4; }));
  check('suggestionFor picks the nearest energy in log', suggestionFor('plg', 90).energyKeV === 100 && suggestionFor('double', 40).energyKeV === 50 && suggestionFor('double', 10).energyKeV === 30);
}

process.exitCode = summary('G0c PSF models (PLG, spline, suggestions)') ? 1 : 0;
