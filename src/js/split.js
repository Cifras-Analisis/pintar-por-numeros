/*
 * split.js — divides large areas of one colour into medium-sized pieces, so the uncoloured drawing gives fewer hints
 * of the picture. The colours do not change: only extra lines (and numbers) inside areas that were already one colour.
 * Works on any graph of cells: pixels (organic areas) or tiles (all the other shapes).
 * Original code for this project (MIT License, see LICENSE).
 */
(function (PPN) {
  'use strict';
  const U = PPN.util;

  /** Area (mm²) aimed at for each piece: about 1/20 of the long side across, i.e. some 300 pieces for a whole canvas. */
  const pieceArea = (W, H, smallest) => Math.max(Math.pow(Math.max(W, H) / 20, 2), 4 * (smallest || 0));

  /** Smooth value noise in -1..1, used to bend the straight cuts of organic areas. */
  function noise2(rand) {
    const N = 64, g = Float32Array.from({ length: N * N }, () => rand() * 2 - 1);
    const s = (t) => t * t * (3 - 2 * t);
    return (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), fx = s(x - xi), fy = s(y - yi);
      const at = (i, j) => g[(((j % N) + N) % N) * N + (((i % N) + N) % N)];
      return (at(xi, yi) * (1 - fx) + at(xi + 1, yi) * fx) * (1 - fy) + (at(xi, yi + 1) * (1 - fx) + at(xi + 1, yi + 1) * fx) * fy;
    };
  }

  /**
   * comp: component (area) of every cell, or -1; count: number of components; x, y, area: arrays or functions of the
   * cell; each(i, cb): neighbours of a cell; target: piece area; bend: strength of the wavy cuts (0 = straight).
   * Returns { comp, count } with the large components divided. Every piece is connected.
   */
  function divide(o) {
    const n = o.comp.length, out = Int32Array.from(o.comp), rand = U.rng(o.seed || 1);
    const size = new Float64Array(o.count), num = new Int32Array(o.count);
    for (let i = 0; i < n; i++) if (o.comp[i] >= 0) { size[o.comp[i]] += o.area(i); num[o.comp[i]]++; }
    let next = o.count;
    const cell = Math.sqrt(o.target), warp = o.bend ? [noise2(rand), noise2(rand)] : null;
    const px = (i) => o.x(i) + (warp ? o.bend * cell * warp[0](o.x(i) / cell * 1.3, o.y(i) / cell * 1.3) : 0);
    const py = (i) => o.y(i) + (warp ? o.bend * cell * warp[1](o.x(i) / cell * 1.3, o.y(i) / cell * 1.3) : 0);
    const lists = new Map();
    for (let c = 0; c < o.count; c++) if (size[c] > 1.7 * o.target && num[c] > 1) lists.set(c, { nodes: new Int32Array(num[c]), k: 0 });
    for (let i = 0; i < n; i++) { const l = lists.get(o.comp[i]); if (l) l.nodes[l.k++] = i; }
    const piece = new Int32Array(n).fill(-1);
    for (const [c, { nodes }] of lists) {
      // evenly spread centres (a few Lloyd rounds on a sample of the cells)
      const k = Math.min(nodes.length, Math.max(2, Math.round(size[c] / o.target)));
      const step = Math.max(1, Math.floor(nodes.length / Math.max(3000, k * 25)));
      const sx = [], sy = [], sa = [];
      for (let q = Math.floor(step / 2); q < nodes.length; q += step) { sx.push(px(nodes[q])); sy.push(py(nodes[q])); sa.push(o.area(nodes[q])); }
      let cx = [], cy = [];
      for (let j = 0; j < k; j++) {
        let best = 0, bd = -1;
        for (let t = 0; t < 6; t++) {
          const q = Math.floor(rand() * sx.length);
          let d = Infinity; for (let m = 0; m < j; m++) d = Math.min(d, (cx[m] - sx[q]) ** 2 + (cy[m] - sy[q]) ** 2);
          if (d > bd) { bd = d; best = q; }
        }
        cx.push(sx[best]); cy.push(sy[best]);
      }
      let near = nearest(cx, cy, cell);
      for (let it = 0; it < 6; it++) {
        const mx = new Float64Array(k), my = new Float64Array(k), mw = new Float64Array(k);
        for (let q = 0; q < sx.length; q++) { const j = near(sx[q], sy[q]); mx[j] += sx[q] * sa[q]; my[j] += sy[q] * sa[q]; mw[j] += sa[q]; }
        for (let j = 0; j < k; j++) if (mw[j] > 0) { cx[j] = mx[j] / mw[j]; cy[j] = my[j] / mw[j]; }
        near = nearest(cx, cy, cell);
      }
      for (const i of nodes) piece[i] = near(px(i), py(i));

      // connected parts of each piece; crumbs join the neighbour they touch most
      const part = new Map(), areas = [], members = [], stack = [];
      for (const s of nodes) {
        if (part.has(s)) continue;
        const id = areas.length; let a = 0; const list = [];
        part.set(s, id); stack.push(s);
        while (stack.length) {
          const i = stack.pop(); a += o.area(i); list.push(i);
          o.each(i, (j) => { if (o.comp[j] === c && piece[j] === piece[i] && !part.has(j)) { part.set(j, id); stack.push(j); } });
        }
        areas.push(a); members.push(list);
      }
      const order = areas.map((a, id) => id).sort((a, b) => areas[a] - areas[b]);
      for (const id of order) {
        if (areas[id] >= 0.4 * o.target) break;
        const touch = new Map();
        for (const i of members[id]) o.each(i, (j) => { if (o.comp[j] === c) { const p = part.get(j); if (p !== id) touch.set(p, (touch.get(p) || 0) + 1); } });
        let to = -1, most = 0; for (const [p, v] of touch) if (v > most) { most = v; to = p; }
        if (to < 0) continue;
        for (const i of members[id]) { part.set(i, to); members[to].push(i); }
        areas[to] += areas[id]; members[id] = [];
      }
      let first = true;
      for (const list of members) { if (!list.length) continue; const id = first ? c : next++; first = false; for (const i of list) out[i] = id; }
    }
    return { comp: out, count: next };
  }

  /** Nearest centre, looking only at the grid cells around the point. */
  function nearest(cx, cy, s) {
    const x0 = Math.min(...cx), y0 = Math.min(...cy), nx = Math.floor((Math.max(...cx) - x0) / s) + 1, ny = Math.floor((Math.max(...cy) - y0) / s) + 1;
    const grid = Array.from({ length: nx * ny }, () => []);
    for (let j = 0; j < cx.length; j++) grid[Math.floor((cy[j] - y0) / s) * nx + Math.floor((cx[j] - x0) / s)].push(j);
    return (x, y) => {
      const gx = U.clamp(Math.floor((x - x0) / s), 0, nx - 1), gy = U.clamp(Math.floor((y - y0) / s), 0, ny - 1);
      let best = 0, bd = Infinity;
      for (let r = 0; r <= Math.max(nx, ny); r++) {
        if (bd < Infinity && r > 1 && bd <= ((r - 1) * s) ** 2) break;
        for (let j = Math.max(0, gy - r); j <= Math.min(ny - 1, gy + r); j++) for (let i = Math.max(0, gx - r); i <= Math.min(nx - 1, gx + r); i++) {
          if (Math.max(Math.abs(i - gx), Math.abs(j - gy)) !== r) continue;
          for (const q of grid[j * nx + i]) { const d = (cx[q] - x) ** 2 + (cy[q] - y) ** 2; if (d < bd) { bd = d; best = q; } }
        }
      }
      return best;
    };
  }

  PPN.split = { divide, pieceArea };
})(window.PPN = window.PPN || {});
