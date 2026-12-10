/*
 * mixing.js — paint-mixing recipes. For every palette colour it looks for a mix of the user's base paints (up to 4)
 * in small whole-number parts, then turns the paint estimate into measured amounts: needle-free dosing syringes
 * (1–60 ml) for small volumes, measuring cups and jugs for larger ones.
 * Original code for this project (MIT License, see LICENSE).
 *
 * Model: single-constant Kubelka–Munk theory (P. Kubelka & F. Munk, "Ein Beitrag zur Optik der Farbanstriche", 1931)
 * applied to each linear-RGB channel, a common approximation of subtractive pigment mixing
 * (K/S of a mix = concentration-weighted sum of the K/S of its paints). It was checked against the classic results
 * painters know (blue + yellow = green, magenta + yellow = red, magenta + cyan = violet, complementaries = greys and
 * browns, yellow + black = olive, white keeps the hue); a smooth spectral reconstruction was tried and did worse
 * (it turned yellow + ultramarine blue-grey), so it is not used.
 * Search: for every combination of up to 4 paints the proportions are optimised continuously (compass search on
 * log-ratios, up to 300:1 so very light tints are reachable), then turned into simple whole parts.
 * Colour difference: CIEDE2000 (CIE 142-2001), written from the formulas in G. Sharma, W. Wu & E. N. Dalal,
 * "The CIEDE2000 color-difference formula: implementation notes", Color Research & Application 30(1), 2005.
 * Base paint colours are generic approximations of common artists' acrylic pigments; real paints differ by brand,
 * so the guide always asks for a test swatch.
 */
(function (PPN) {
  'use strict';
  const U = PPN.util;

  // ------------------------------------------------------------------ base paints (editable by the user)
  // id, approximate sRGB of the paint applied at full strength, Colour Index pigment, part of the basic set
  const BASES = [
    ['white', '#f4f3ee', 'PW6', 1], ['black', '#232222', 'PBk9', 1],
    ['lemon', '#f0e01e', 'PY3', 1], ['yellow', '#f6b500', 'PY74', 1], ['orange', '#ec5a14', 'PO73', 0],
    ['red', '#d42a23', 'PR112', 1], ['magenta', '#b0245e', 'PR122', 1], ['violet', '#3e2459', 'PV23', 0],
    ['ultramarine', '#233a93', 'PB29', 1], ['cyan', '#0081c0', 'PB15:3', 1], ['green', '#00664e', 'PG7', 0],
    ['ochre', '#c68e3a', 'PY42', 1], ['sienna', '#8b3e22', 'PBr7', 1], ['umber', '#4b3324', 'PBr7', 1],
  ];
  const BASE_IDS = BASES.map((b) => b[0]);
  const PRIMARY = new Set(['white', 'black', 'lemon', 'magenta', 'cyan']);
  const MAX_PAINTS = 30;

  /** preset: 'basic' | 'primary' | 'all' -> [{ id, name: null, hex, on, strength: 1 }] */
  function defaultPaints(preset) {
    return BASES.map(([id, hex, , basic]) => ({ id, name: null, hex, on: preset === 'all' ? true : preset === 'primary' ? PRIMARY.has(id) : !!basic, strength: 1 }));
  }
  // tinting strength of a paint compared with what its colour suggests (1 = as calculated), set with the strength test
  const STRENGTH_MIN = 0.1, STRENGTH_MAX = 10;
  const STRENGTH_STEPS = [0.25, 0.35, 0.5, 0.7, 1, 1.4, 2, 2.8, 4];
  const cleanStrength = (v) => (typeof v === 'number' && isFinite(v) ? U.clamp(v, STRENGTH_MIN, STRENGTH_MAX) : 1);
  const pigmentOf = (id) => { const b = BASES.find((x) => x[0] === id); return b ? b[2] : ''; };

  /** Validates a list coming from a project file. Returns a clean list or null. */
  function validatePaints(list) {
    if (!Array.isArray(list) || !list.length || list.length > MAX_PAINTS) return null;
    const out = [];
    for (const p of list) {
      if (!p || typeof p !== 'object' || typeof p.hex !== 'string' || !U.parseHex(p.hex)) return null;
      const id = typeof p.id === 'string' && BASE_IDS.includes(p.id) ? p.id : null;
      const name = typeof p.name === 'string' ? p.name.replace(/[\u0000-\u001f<>]/g, '').slice(0, 40) : null;
      if (!id && !name) return null;
      out.push({ id, name: name || null, hex: U.hex(U.parseHex(p.hex)), on: p.on !== false, strength: cleanStrength(p.strength) });
    }
    return out;
  }

  // ------------------------------------------------------------------ colour math
  const toLin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const toSrgb = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  // real paint films always reflect a little of every channel (about 2 %); without this floor a strong paint could
  // never be tinted to a pastel however much white is added
  const RMIN = 0.02, RMAX = 0.998;
  const ksOf = (r) => { r = U.clamp(r, RMIN, RMAX); return ((1 - r) * (1 - r)) / (2 * r); };
  const rOf = (ks) => 1 + ks - Math.sqrt(ks * ks + 2 * ks);
  const fLab = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  function labLin(r, g, b) {
    const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
    const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
    const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
    const fx = fLab(x), fy = fLab(y), fz = fLab(z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }
  const labRgb = (rgb) => labLin(toLin(rgb[0]), toLin(rgb[1]), toLin(rgb[2]));

  function deltaE2000(l1, l2) {
    const L1 = l1[0], a1 = l1[1], b1 = l1[2], L2 = l2[0], a2 = l2[1], b2 = l2[2];
    const rad = Math.PI / 180, P25 = 6103515625; // 25^7
    const Cb = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2, Cb7 = Math.pow(Cb, 7);
    const G = 0.5 * (1 - Math.sqrt(Cb7 / (Cb7 + P25)));
    const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
    const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
    const hue = (b, a) => { if (a === 0 && b === 0) return 0; const h = Math.atan2(b, a) / rad; return h < 0 ? h + 360 : h; };
    const h1p = hue(b1, a1p), h2p = hue(b2, a2p);
    const dLp = L2 - L1, dCp = C2p - C1p, prod = C1p * C2p;
    let dhp = 0;
    if (prod !== 0) { dhp = h2p - h1p; if (dhp > 180) dhp -= 360; else if (dhp < -180) dhp += 360; }
    const dHp = 2 * Math.sqrt(prod) * Math.sin((dhp / 2) * rad);
    const Lbp = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2;
    let hbp = h1p + h2p;
    if (prod !== 0) { if (Math.abs(h1p - h2p) > 180) hbp += hbp < 360 ? 360 : -360; hbp /= 2; }
    const T = 1 - 0.17 * Math.cos((hbp - 30) * rad) + 0.24 * Math.cos(2 * hbp * rad) + 0.32 * Math.cos((3 * hbp + 6) * rad) - 0.2 * Math.cos((4 * hbp - 63) * rad);
    const dTheta = 30 * Math.exp(-Math.pow((hbp - 275) / 25, 2));
    const Cbp7 = Math.pow(Cbp, 7), RC = 2 * Math.sqrt(Cbp7 / (Cbp7 + P25));
    const l50 = (Lbp - 50) * (Lbp - 50);
    const SL = 1 + (0.015 * l50) / Math.sqrt(20 + l50), SC = 1 + 0.045 * Cbp, SH = 1 + 0.015 * Cbp * T;
    const RT = -Math.sin(2 * dTheta * rad) * RC;
    const tl = dLp / SL, tc = dCp / SC, th = dHp / SH;
    return Math.sqrt(tl * tl + tc * tc + th * th + RT * tc * th);
  }

  /**
   * w: the paint's strength. In two-constant Kubelka–Munk terms it is the paint's scattering relative to white's:
   * K/S of a mix = Σ c·w·(K/S) / Σ c·w, so a paint on its own keeps its colour while its weight in mixes changes.
   */
  function prepare(paints) {
    return paints.map((p) => {
      const rgb = U.parseHex(p.hex);
      return { src: p, rgb, w: cleanStrength(p.strength), ks: [ksOf(toLin(rgb[0])), ksOf(toLin(rgb[1])), ksOf(toLin(rgb[2]))] };
    });
  }
  /** Linear RGB of a mix: bases[], indices[], parts[] (volumes) */
  function mixLin(bases, idx, parts) {
    let r = 0, g = 0, b = 0, t = 0;
    for (let i = 0; i < idx.length; i++) { const B = bases[idx[i]], k = B.ks, p = parts[i] * B.w; r += p * k[0]; g += p * k[1]; b += p * k[2]; t += p; }
    return [rOf(r / t), rOf(g / t), rOf(b / t)];
  }
  function mixHex(bases, idx, parts) { const m = mixLin(bases, idx, parts); return U.hex(m.map(toSrgb)); }

  // allocation-free versions for the search loops
  const LAB = [0, 0, 0];
  /** Squared CIE76 distance between the mix and `t` (Lab); fills LAB with the mix colour. */
  function mixDist2(bases, idx, parts, t) {
    let r = 0, g = 0, b = 0, s = 0;
    for (let i = 0; i < idx.length; i++) { const B = bases[idx[i]], k = B.ks, p = parts[i] * B.w; r += p * k[0]; g += p * k[1]; b += p * k[2]; s += p; }
    r = rOf(r / s); g = rOf(g / s); b = rOf(b / s);
    const fx = fLab((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
    const fy = fLab(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
    const fz = fLab((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
    LAB[0] = 116 * fy - 16; LAB[1] = 500 * (fx - fy); LAB[2] = 200 * (fy - fz);
    const dl = LAB[0] - t[0], da = LAB[1] - t[1], db = LAB[2] - t[2];
    return dl * dl + da * da + db * db;
  }

  // ------------------------------------------------------------------ recipe search
  // Every combination of paints gets its best proportions from a continuous search over log-ratios (so pale tints
  // with a lot of white are reachable), and only then are the proportions turned into small whole parts.
  const MAX_RATIO = 300; // largest number of parts in a recipe (and so the largest ratio, 300:1)
  const ULIM = Math.log(MAX_RATIO);
  const gcd2 = (a, b) => { while (b) { const r = a % b; a = b; b = r; } return a; };
  function combinations(n, k) {
    const out = [], cur = [];
    (function rec(start) {
      if (cur.length === k) { out.push(cur.slice()); return; }
      for (let i = start; i < n; i++) { cur.push(i); rec(i + 1); cur.pop(); }
    })(0);
    return out;
  }
  /** CIEDE2000 between the target and the mix of bases[idx] in proportions w (any positive scale). */
  function evalMix(bases, idx, w, tLab) { mixDist2(bases, idx, w, tLab); return deltaE2000(tLab, LAB); }
  /** Proportions from log-ratios: the first paint is the reference (weight 1). */
  const weightsOf = (u) => { const w = [1]; for (const x of u) w.push(Math.exp(x)); return w; };

  /** Compass search on the log-ratios from u0; returns the best proportions found for this subset. */
  function optimise(bases, idx, tLab, u0) {
    let u = u0.slice(), best = evalMix(bases, idx, weightsOf(u), tLab);
    for (let step = 1.5; step > 0.01;) {
      let moved = false;
      for (let i = 0; i < u.length; i++) {
        for (const s of [step, -step]) {
          const v = u.slice();
          v[i] = U.clamp(v[i] + s, -ULIM, ULIM);
          if (v[i] === u[i]) continue;
          const e = evalMix(bases, idx, weightsOf(v), tLab);
          if (e < best - 1e-9) { best = e; u = v; moved = true; }
        }
      }
      if (!moved) step /= 2;
    }
    return { idx, u, dE: best };
  }
  /** Best start of a grid of log-ratios (coarse look at the whole range before the local search). */
  function bestStart(bases, idx, tLab, grid) {
    const d = idx.length - 1;
    let best = null;
    const cur = new Array(d);
    (function rec(i) {
      if (i === d) { const e = evalMix(bases, idx, weightsOf(cur), tLab); if (!best || e < best.e) best = { e, u: cur.slice() }; return; }
      for (const g of grid) { cur[i] = g; rec(i + 1); }
    })(0);
    return best.u;
  }

  /** A round figure for a large part (290 rather than 286): easier to read and to measure. */
  const roundBig = (x) => (x > 100 ? Math.round(x / 10) * 10 : x > 20 ? Math.round(x / 5) * 5 : x);
  /**
   * Effort of a recipe, in ΔE units: the large part is a single measure, every extra small part asks for precision.
   * Real paints differ from the model by a few ΔE, so a simpler recipe wins unless a harder one is clearly closer.
   */
  const effort = (p) => {
    let tot = 0, max = 0; for (const x of p) { tot += x; if (x > max) max = x; }
    return 0.05 * (tot - max) + 0.003 * max + (roundBig(max) === max ? 0 : 0.2); // and 230 reads better than 229
  };

  /** Whole parts close to the proportions w (smallest part 1–3, ±1 adjustments, round big parts), scored by ΔE + effort. */
  function wholeParts(bases, idx, w, tLab) {
    const seen = new Set();
    let best = null;
    const consider = (p) => {
      if (p.some((x) => !(x >= 1))) return;
      let g = p[0]; for (const x of p) g = gcd2(g, x);
      if (g > 1) p = p.map((x) => x / g);
      const key = p.join(':');
      if (seen.has(key)) return;
      seen.add(key);
      let max = 0, min = Infinity, tot = 0; for (const x of p) { tot += x; if (x > max) max = x; if (x < min) min = x; }
      if (max > MAX_RATIO) return; // no part above 300 (it also keeps every ratio within 300:1)
      const dE = evalMix(bases, idx, p, tLab), score = dE + effort(p);
      if (!best || score < best.score) best = { idx, parts: p, total: tot, dE, score };
    };
    const wmin = Math.min(...w), wsum = w.reduce((a, x) => a + x, 0);
    for (let m = 1; m <= 3; m++) {
      const p = w.map((x) => Math.round((x / wmin) * m));
      consider(p);
      consider(p.map(roundBig));
      for (let i = 0; i < p.length; i++) for (const s of [-1, 1]) { const q = p.slice(); q[i] += s; consider(q); }
    }
    for (let t = 2; t <= 24; t++) consider(w.map((x) => Math.max(1, Math.round((x / wsum) * t))));
    return best;
  }

  /**
   * Best recipe for one target colour, with at most maxK paints.
   * Returns { idx:[base indices], parts:[ints], total, dE, mix:'#hex' } (parts in lowest terms, largest first).
   */
  function solve(targetRgb, bases, maxK) {
    const n = bases.length;
    if (!n) return null;
    const tLab = labRgb(targetRgb);
    const kMax = Math.max(1, Math.min(4, maxK, n));
    const byScore = (a, b) => a.dE - b.dE;
    const results = []; // per number of paints: continuous optima, best first
    // 1 paint
    results[1] = bases.map((b, i) => ({ idx: [i], u: [], dE: evalMix(bases, [i], [1], tLab) })).sort(byScore);
    // 2 paints: every pair, scanned over the whole ratio range then refined
    if (kMax >= 2) {
      const grid = []; for (let x = -ULIM; x <= ULIM + 1e-9; x += ULIM / 12) grid.push(x);
      results[2] = combinations(n, 2).map((idx) => optimise(bases, idx, tLab, bestStart(bases, idx, tLab, grid))).sort(byScore);
    }
    // 3 paints: every triple when there are not too many, otherwise the best pairs plus one more paint
    if (kMax >= 3) {
      let triples;
      if (n <= 16) triples = combinations(n, 3);
      else {
        const seen = new Set(); triples = [];
        for (const r of results[2].slice(0, 24)) for (let j = 0; j < n; j++) {
          if (r.idx.includes(j)) continue;
          const t = r.idx.concat([j]).sort((a, b) => a - b), key = t.join(',');
          if (!seen.has(key)) { seen.add(key); triples.push(t); }
        }
      }
      const grid = [-4, -2, 0, 2, 4];
      results[3] = triples.map((idx) => optimise(bases, idx, tLab, bestStart(bases, idx, tLab, grid))).sort(byScore);
    }
    // 4 paints: the best triples plus one more paint, starting from the triple's proportions
    if (kMax >= 4) {
      const seen = new Set(), quads = [];
      for (const r of results[3].slice(0, 8)) for (let j = 0; j < n; j++) {
        if (r.idx.includes(j)) continue;
        const idx = r.idx.concat([j]), key = idx.slice().sort((a, b) => a - b).join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        let best = null;
        for (const s of [-4, -2, 0]) { const o = optimise(bases, idx, tLab, r.u.concat([s])); if (!best || o.dE < best.dE) best = o; }
        quads.push(best);
      }
      results[4] = quads.sort(byScore);
    }
    // whole parts for the best few of each size
    const perK = [];
    for (let k = 1; k <= kMax; k++) {
      let bestK = null;
      for (const r of (results[k] || []).slice(0, 6)) {
        const w = wholeParts(bases, r.idx, weightsOf(r.u), tLab);
        if (w && (!bestK || w.score < bestK.score)) bestK = w;
      }
      if (bestK) perK.push(bestK);
    }
    // fewer paints win unless more paints are clearly closer
    const minDE = Math.min(...perK.map((r) => r.dE));
    const pick = perK.find((r) => r.dE <= minDE + 1.2 || r.dE < 1.5) || perK[perK.length - 1];
    // order: largest amount first (usually white / the light colour), strong paints last
    const order = pick.idx.map((b, i) => [b, pick.parts[i]]).sort((a, b) => b[1] - a[1]);
    const idx = order.map((x) => x[0]), parts = order.map((x) => x[1]);
    return { idx, parts, total: pick.total, dE: pick.dE, mix: mixHex(bases, idx, parts) };
  }

  /** CIEDE2000 quality band: 0 almost identical, 1 very close, 2 close (adjust when testing), 3 rough. */
  const quality = (dE) => (dE < 2 ? 0 : dE < 4.5 ? 1 : dE < 9 ? 2 : 3);

  // ------------------------------------------------------------------ measuring
  // smallest dose that is measured reliably with a 1 ml syringe and thick acrylic
  const MIN_DOSE = 0.1;
  // largest colour change (CIEDE2000) accepted between the measured amounts and the recipe
  const MEASURE_DE = 0.8;
  const TOOLS = [
    { id: 'syr1', max: 1, step: 0.05 }, { id: 'syr5', max: 5, step: 0.2 }, { id: 'syr10', max: 10, step: 0.5 },
    { id: 'syr20', max: 20, step: 1 }, { id: 'syr60', max: 60, step: 2 }, { id: 'cup250', max: 250, step: 10 },
    { id: 'jug1000', max: 1000, step: 25 }, { id: 'bucket', max: Infinity, step: 100 },
  ];
  const toolFor = (v) => TOOLS.find((t) => v <= t.max + 1e-9);

  /**
   * Turns a recipe into amounts. needMl: paint the design needs; minMl: smallest batch the user wants to mix;
   * bases (optional): the prepared paints, to check that the rounded amounts still give the recipe's colour.
   * Returns { needMl, batchMl, partMl, items: [{ base, parts, ml, tool, step }], dE } (dE: measured vs recipe).
   */
  function measure(recipe, needMl, minMl, bases) {
    const pmin = Math.min(...recipe.parts);
    const target = Math.max(needMl, minMl || 0);
    let batch = Math.max(target, (MIN_DOSE * recipe.total) / pmin), items, batchMl, dE = 0;
    const amounts = (bt) => recipe.idx.map((b, i) => {
      const v = (bt * recipe.parts[i]) / recipe.total;
      const tool = toolFor(v);
      const ml = Math.max(tool.step, Math.round(v / tool.step) * tool.step); // nearest mark keeps the proportion
      return { base: b, parts: recipe.parts[i], ml: +ml.toFixed(2), tool: tool.id, step: tool.step };
    });
    const ref = bases ? labRgb(U.parseHex(mixHex(bases, recipe.idx, recipe.parts))) : null;
    // rounding every amount to its tool's marks can fall short of what is needed or change the proportion (and so
    // the colour): grow the batch until it does neither
    for (let k = 0; k < 30; k++) {
      items = amounts(batch);
      batchMl = items.reduce((a, x) => a + x.ml, 0);
      dE = ref ? deltaE2000(ref, labRgb(U.parseHex(mixHex(bases, items.map((x) => x.base), items.map((x) => x.ml))))) : 0;
      const short = batchMl < target - 1e-9;
      if (!short && dE <= MEASURE_DE) break;
      batch *= short ? Math.max(1.02, target / batchMl) : 1.1;
    }
    return { needMl, batchMl, partMl: batch / recipe.total, items, dE };
  }

  // ------------------------------------------------------------------ strength test
  /** Colour of the test mix: 1 part of the paint (with strength w) and ratio parts of white. */
  function tint(paintHex, whiteHex, ratio, w) {
    const b = prepare([{ hex: whiteHex, strength: 1 }, { hex: paintHex, strength: w }]);
    return mixHex(b, [0, 1], [ratio, 1]);
  }
  /** Strength that best explains the user's dried test swatch; dE tells how well it fits at all. */
  function fitStrength(paintHex, whiteHex, ratio, swatchHex) {
    const t = labRgb(U.parseHex(swatchHex));
    const err = (lw) => deltaE2000(t, labRgb(U.parseHex(tint(paintHex, whiteHex, ratio, Math.exp(lw)))));
    let lo = Math.log(STRENGTH_MIN), hi = Math.log(STRENGTH_MAX);
    // coarse scan, then golden-section search around the best point
    let best = lo, bestE = Infinity;
    for (let i = 0; i <= 40; i++) { const x = lo + ((hi - lo) * i) / 40, e = err(x); if (e < bestE) { bestE = e; best = x; } }
    const step = (hi - lo) / 40;
    let a = Math.max(lo, best - step), c = Math.min(hi, best + step);
    const g = (Math.sqrt(5) - 1) / 2;
    for (let i = 0; i < 30; i++) {
      const x1 = c - g * (c - a), x2 = a + g * (c - a);
      if (err(x1) < err(x2)) c = x2; else a = x1;
    }
    const lw = (a + c) / 2, w = Math.exp(lw);
    return { w: +w.toFixed(2), dE: err(lw) };
  }

  PPN.mixing = { BASES, BASE_IDS, MAX_PAINTS, defaultPaints, pigmentOf, validatePaints, prepare, solve, measure, quality, deltaE2000, labRgb, mixHex, TOOLS, STRENGTH_STEPS, tint, fitStrength };
})(window.PPN = window.PPN || {});
