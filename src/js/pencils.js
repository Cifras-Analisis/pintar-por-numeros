/*
 * pencils.js — colouring with a box of 24 coloured pencils (Prismacolor Junior) instead of paint: which pencils to
 * layer, in which order and how hard to press for every colour.
 * Original code for this project (MIT License, see LICENSE). Not affiliated with or endorsed by Prismacolor; the
 * brand is only named to say which box the list describes.
 *
 * Pencil colours: estimates of each pencil pressed firmly on white paper, from the leads and barrels seen in a shop's
 * product photos (the maker publishes no values). The user can correct each one with a swatch.
 * Model: one layer covers a fraction of the paper that depends on the pressure (Murray–Davies with the Yule–Nielsen
 * correction, n = 2); where it covers, the wax lets part of the layer below show through (product of reflectances) and
 * hides the rest. It is an approximation, so the guide always asks for a test swatch.
 */
(function (PPN) {
  'use strict';
  const U = PPN.util, MIX = PPN.mixing;
  // id, colour on paper, name printed on the pencil (or a descriptive one: read = 0), on, note
  const LIST = [
    ['rosaFuerte', '#d63a7c', 1, 1], ['carmin', '#a02c3c', 0, 1], ['rojo', '#c23430', 1, 1], ['ladrillo', '#8a4534', 1, 1],
    ['durazno', '#f8bd90', 0, 1], ['naranja', '#f07a38', 1, 1], ['rojoNaranja', '#e8532f', 0, 1], ['amarillo', '#f3bf1e', 0, 1],
    ['verdeJungla', '#1fae8c', 1, 1], ['verde', '#2a6b40', 1, 1], ['verdeOliva', '#4a5440', 0, 1], ['azul', '#1c7fb0', 0, 1],
    ['azulOscuro', '#36407f', 0, 1], ['azulMarino', '#2f3550', 0, 1], ['mora', '#5e2f45', 1, 1], ['violeta', '#62428a', 1, 1],
    ['cafeClaro', '#76573a', 0, 1], ['cafe', '#553c30', 1, 1], ['gris', '#67625f', 0, 1], ['sepia', '#463c34', 0, 1],
    ['negro', '#322e2c', 1, 1], ['blanco', '#f4f2ea', 0, 0, 'blend'], ['oro', '#a98a5c', 1, 0, 'metal'], ['plata', '#9c9a93', 0, 0, 'metal'],
  ];
  const IDS = LIST.map((p) => p[0]);
  /** Fraction of the paper covered at each pressure: very light, light, medium, firm, strong. */
  const LEVELS = [0.2, 0.4, 0.6, 0.8, 0.97];
  const HIDE = 0.3, MAX_WAX = 2.2;

  const defaults = () => LIST.map(([id, hex, , on]) => ({ id, hex, on: !!on }));
  const info = (id) => { const p = LIST[IDS.indexOf(id)]; return { printed: !!p[2], note: p[4] || '' }; };
  /** Clean list from a project file (every known pencil, valid colours), or null. */
  function validate(list) {
    if (!Array.isArray(list) || list.length > LIST.length) return null;
    const by = new Map();
    for (const p of list) { if (!p || typeof p !== 'object' || !IDS.includes(p.id) || typeof p.hex !== 'string' || !U.parseHex(p.hex)) return null; by.set(p.id, p); }
    return defaults().map((d) => { const p = by.get(d.id); return p ? { id: d.id, hex: U.hex(U.parseHex(p.hex)), on: p.on === true } : d; });
  }

  const toLin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const toSrgb = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  /** One more layer of a pencil (linear colour p, coverage a) over what is already there. */
  function layer(under, p, a) {
    return under.map((r, c) => {
      const covered = p[c] * (HIDE + (1 - HIDE) * r);
      return Math.pow((1 - a) * Math.sqrt(r) + a * Math.sqrt(covered), 2);
    });
  }
  const WHITE = [1, 1, 1];

  /** Everything that does not depend on the colour wanted: single pencils and pairs, light pencil first. */
  function prepare(list) {
    const pens = [];
    list.forEach((p, i) => { if (!p.on) return; const lin = U.parseHex(p.hex).map(toLin); pens.push({ i, lin, lum: 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2] }); });
    pens.sort((a, b) => b.lum - a.lum);
    const mk = (idx, lev, lin) => ({ idx, lev, lin, lab: MIX.labRgb(lin.map(toSrgb)) });
    const blank = mk([], [], WHITE), singles = [], pairs = [];
    pens.forEach((p, k) => LEVELS.forEach((a, l) => singles.push(mk([k], [l], layer(WHITE, p.lin, a)))));
    for (const s of singles) for (let k = s.idx[0] + 1; k < pens.length; k++) LEVELS.forEach((a, l) => {
      if (LEVELS[s.lev[0]] + a <= MAX_WAX) pairs.push(mk([s.idx[0], k], [s.lev[0], l], layer(s.lin, pens[k].lin, a)));
    });
    return { pens, mk, blank, singles, pairs };
  }
  function build(P, idx, lev) { let r = WHITE; idx.forEach((k, j) => { r = layer(r, P.pens[k].lin, LEVELS[lev[j]]); }); return P.mk(idx, lev, r); }

  /** Best recipe: { layers: [{ i, level }] light to dark, mix: '#hex', dE }. No layers = leave the paper white. */
  function solve(rgb, P) {
    const t = MIX.labRgb(rgb), d76 = (x) => (x.lab[0] - t[0]) ** 2 + (x.lab[1] - t[1]) ** 2 + (x.lab[2] - t[2]) ** 2;
    const top = (list, n) => list.map((x) => [d76(x), x]).sort((a, b) => a[0] - b[0]).slice(0, n).map((q) => q[1]);
    const best = (list) => { let b = null; for (const x of list) { const dE = MIX.deltaE2000(t, x.lab); if (!b || dE < b.dE) b = { x, dE }; } return b; };
    const found = [best([P.blank]), P.singles.length && best(top(P.singles, 12)), P.pairs.length && best(top(P.pairs, 40))];
    if (P.pens.length > 2) {
      const tri = [], seen = new Set();
      const add = (idx, lev) => {
        const key = idx.join() + '/' + lev.join();
        if (seen.has(key) || lev.reduce((a, l) => a + LEVELS[l], 0) > MAX_WAX) return;
        seen.add(key); tri.push(build(P, idx, lev));
      };
      for (const p of top(P.pairs, 14)) for (let k = 0; k < P.pens.length; k++) {
        if (p.idx.includes(k)) continue;
        const idx = p.idx.concat(k).sort((a, b) => a - b), at = idx.indexOf(k);
        for (let l = 0; l < LEVELS.length; l++) { const lev = p.lev.slice(); lev.splice(at, 0, l); add(idx, lev); }
      }
      // small changes of pressure around the best ones
      for (let r = 0; r < 3; r++) for (const x of top(tri, 6)) for (let j = 0; j < 3; j++) for (const s of [-1, 1]) {
        const lev = x.lev.slice(); lev[j] += s; if (lev[j] >= 0 && lev[j] < LEVELS.length) add(x.idx, lev);
      }
      found.push(best(top(tri, 40)));
    }
    // fewer pencils win unless one more is clearly closer
    const ok = found.filter(Boolean), min = Math.min(...ok.map((f) => f.dE));
    const f = ok.find((q) => q.dE <= min + 1.2 || q.dE < 1.5);
    return { layers: f.x.idx.map((k, j) => ({ i: P.pens[k].i, level: f.x.lev[j] })), mix: U.hex(f.x.lin.map(toSrgb)), dE: f.dE };
  }

  PPN.pencils = { IDS, LEVELS, defaults, info, validate, prepare, solve };
})(window.PPN = window.PPN || {});
