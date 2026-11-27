/*
 * mixing.js — paint-mixing recipes. For every palette colour it looks for a mix of the user's base paints (up to 4)
 * in small whole-number parts, then turns the paint estimate into measured amounts: needle-free dosing syringes
 * (1–60 ml) for small volumes, measuring cups and jugs for larger ones.
 * Original code for this project (MIT License, see LICENSE).
 *
 * Model: single-constant Kubelka–Munk theory (P. Kubelka & F. Munk, "Ein Beitrag zur Optik der Farbanstriche", 1931)
 * applied to each linear-RGB channel, a common approximation of subtractive pigment mixing
 * (K/S of a mix = concentration-weighted sum of the K/S of its paints).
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

  /** preset: 'basic' | 'primary' | 'all' -> [{ id, name: null, hex, on }] */
  function defaultPaints(preset) {
    return BASES.map(([id, hex, , basic]) => ({ id, name: null, hex, on: preset === 'all' ? true : preset === 'primary' ? PRIMARY.has(id) : !!basic }));
  }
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
      out.push({ id, name: name || null, hex: U.hex(U.parseHex(p.hex)), on: p.on !== false });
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

  function prepare(paints) {
    return paints.map((p) => {
      const rgb = U.parseHex(p.hex);
      return { src: p, rgb, ks: [ksOf(toLin(rgb[0])), ksOf(toLin(rgb[1])), ksOf(toLin(rgb[2]))] };
    });
  }
  /** Linear RGB of a mix: bases[], indices[], parts[] */
  function mixLin(bases, idx, parts) {
    let r = 0, g = 0, b = 0, t = 0;
    for (let i = 0; i < idx.length; i++) { const k = bases[idx[i]].ks, p = parts[i]; r += p * k[0]; g += p * k[1]; b += p * k[2]; t += p; }
    return [rOf(r / t), rOf(g / t), rOf(b / t)];
  }
  function mixHex(bases, idx, parts) { const m = mixLin(bases, idx, parts); return U.hex(m.map(toSrgb)); }

  // allocation-free versions for the search loops
  const LAB = [0, 0, 0];
  /** Squared CIE76 distance between the mix and `t` (Lab); fills LAB with the mix colour. */
  function mixDist2(bases, idx, parts, t) {
    let r = 0, g = 0, b = 0, s = 0;
    for (let i = 0; i < idx.length; i++) { const k = bases[idx[i]].ks, p = parts[i]; r += p * k[0]; g += p * k[1]; b += p * k[2]; s += p; }
    r = rOf(r / s); g = rOf(g / s); b = rOf(b / s);
    const fx = fLab((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
    const fy = fLab(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
    const fz = fLab((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
    LAB[0] = 116 * fy - 16; LAB[1] = 500 * (fx - fy); LAB[2] = 200 * (fy - fz);
    const dl = LAB[0] - t[0], da = LAB[1] - t[1], db = LAB[2] - t[2];
    return dl * dl + da * da + db * db;
  }

  // ------------------------------------------------------------------ recipe search
  const gcd2 = (a, b) => { while (b) { const r = a % b; a = b; b = r; } return a; };
  /** All vectors of k positive integers whose sum is <= maxT, with their total and whether they are in lowest terms (memoised). */
  const compCache = new Map();
  function compositions(k, maxT) {
    const key = k + ':' + maxT;
    if (compCache.has(key)) return compCache.get(key);
    const out = [], cur = new Array(k);
    (function rec(i, left) {
      if (i === k) {
        let g = cur[0], tot = 0; for (const x of cur) { g = gcd2(g, x); tot += x; }
        out.push({ p: cur.slice(), tot, prim: g === 1 });
        return;
      }
      for (let p = 1; p <= left - (k - i - 1); p++) { cur[i] = p; rec(i + 1, left - p); }
    })(0, maxT);
    compCache.set(key, out);
    return out;
  }
  function combinations(n, k) {
    const out = [], cur = [];
    (function rec(start) {
      if (cur.length === k) { out.push(cur.slice()); return; }
      for (let i = start; i < n; i++) { cur.push(i); rec(i + 1); cur.pop(); }
    })(0);
    return out;
  }
  // coarse pass: proportions up to 8 parts; fine pass: up to 50 parts for 2 paints (pale tints need a lot of white)
  const COARSE_T = 8, FINE_T = [0, 1, 50, 30, 20], PART_PENALTY = 0.035;

  /**
   * Best recipe for one target colour.
   * Returns { idx:[base indices], parts:[ints], total, dE, mix:'#hex' } (parts reduced to lowest terms).
   */
  function solve(targetRgb, bases, maxK) {
    const n = bases.length;
    if (!n) return null;
    const tLab = labRgb(targetRgb);
    const kMax = Math.max(1, Math.min(4, maxK, n));
    const perK = [];
    let prevTop = null;
    for (let k = 1; k <= kMax; k++) {
      // candidate subsets: every combination up to 3 paints; 4 paints extend the best triples
      let subsets;
      if (k <= 3) subsets = combinations(n, k);
      else {
        const seen = new Set(); subsets = [];
        for (const s of prevTop || []) for (let j = 0; j < n; j++) {
          if (s.includes(j)) continue;
          const t = s.concat([j]).sort((a, b) => a - b), key = t.join(',');
          if (!seen.has(key)) { seen.add(key); subsets.push(t); }
        }
      }
      const coarse = compositions(k, k === 1 ? 1 : COARSE_T);
      const scored = [];
      for (const s of subsets) {
        let best = Infinity;
        for (const c of coarse) { const d = mixDist2(bases, s, c.p, tLab); if (d < best) best = d; }
        scored.push([best, s]);
      }
      scored.sort((a, b) => a[0] - b[0]);
      const top = scored.slice(0, k === 3 ? 12 : 6).map((x) => x[1]);
      prevTop = top;
      // refine the best subsets with finer proportions: fast CIE76 pre-filter, then CIEDE2000 plus a small
      // penalty per part so that simpler recipes win when they are about as close
      const fine = compositions(k, FINE_T[k]);
      const s76 = new Float64Array(fine.length);
      let bestK = null;
      for (const s of top) {
        let min76 = Infinity;
        for (let j = 0; j < fine.length; j++) {
          const c = fine[j];
          if (!c.prim) { s76[j] = Infinity; continue; } // same proportion as a smaller recipe
          s76[j] = Math.sqrt(mixDist2(bases, s, c.p, tLab)) + PART_PENALTY * c.tot;
          if (s76[j] < min76) min76 = s76[j];
        }
        for (let j = 0; j < fine.length; j++) {
          if (s76[j] > min76 + 3) continue;
          const c = fine[j];
          mixDist2(bases, s, c.p, tLab);
          const dE = deltaE2000(tLab, LAB);
          const score = dE + PART_PENALTY * c.tot;
          if (!bestK || score < bestK.score) bestK = { idx: s, parts: c.p, total: c.tot, dE, score };
        }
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
  const TOOLS = [
    { id: 'syr1', max: 1, step: 0.05 }, { id: 'syr5', max: 5, step: 0.2 }, { id: 'syr10', max: 10, step: 0.5 },
    { id: 'syr20', max: 20, step: 1 }, { id: 'syr60', max: 60, step: 2 }, { id: 'cup250', max: 250, step: 10 },
    { id: 'jug1000', max: 1000, step: 25 }, { id: 'bucket', max: Infinity, step: 100 },
  ];
  const toolFor = (v) => TOOLS.find((t) => v <= t.max + 1e-9);

  /**
   * Turns a recipe into amounts. needMl: paint the design needs; minMl: smallest batch the user wants to mix.
   * Returns { needMl, batchMl, partMl, items: [{ base, parts, ml, tool, step }] }.
   */
  function measure(recipe, needMl, minMl) {
    const pmin = Math.min(...recipe.parts);
    const target = Math.max(needMl, minMl || 0);
    let batch = Math.max(target, (MIN_DOSE * recipe.total) / pmin), items, batchMl;
    const amounts = (bt) => recipe.idx.map((b, i) => {
      const v = (bt * recipe.parts[i]) / recipe.total;
      const tool = toolFor(v);
      const ml = Math.max(tool.step, Math.round(v / tool.step) * tool.step); // nearest mark keeps the proportion
      return { base: b, parts: recipe.parts[i], ml: +ml.toFixed(2), tool: tool.id, step: tool.step };
    });
    // rounding every amount to its tool's marks can fall short of what is needed: grow the batch until it does not
    for (let k = 0; k < 12; k++) {
      items = amounts(batch);
      batchMl = items.reduce((a, x) => a + x.ml, 0);
      if (batchMl >= target - 1e-9) break;
      batch *= Math.max(1.02, target / batchMl);
    }
    return { needMl, batchMl, partMl: batch / recipe.total, items };
  }

  PPN.mixing = { BASES, BASE_IDS, MAX_PAINTS, defaultPaints, pigmentOf, validatePaints, prepare, solve, measure, quality, deltaE2000, labRgb, mixHex, TOOLS };
})(window.PPN = window.PPN || {});
