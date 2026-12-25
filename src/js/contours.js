/*
 * contours.js — turns a map of numbered areas (one id per pixel) into closed vector outlines.
 * The lines run along the pixel borders and are cut only where three or more areas meet. Each line is smoothed once,
 * with its two end points fixed, and shared by the two areas it separates: neighbouring areas therefore always use
 * exactly the same line and the same junctions, and every area closes.
 * Original code for this project (MIT License, see LICENSE).
 */
(function (PPN) {
  'use strict';

  function nearestOnPolygon(poly, x, y) {
    let bx = x, by = y, bd = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const ax = poly[j][0], ay = poly[j][1], dx = poly[i][0] - ax, dy = poly[i][1] - ay, l = dx * dx + dy * dy;
      const t = l ? Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / l)) : 0, qx = ax + t * dx, qy = ay + t * dy, d = (qx - x) ** 2 + (qy - y) ** 2;
      if (d < bd) { bd = d; bx = qx; by = qy; }
    }
    return [bx, by];
  }
  /** Averages every point with its neighbours `rounds` times (ends fixed), never moving it more than `limit`. */
  function smooth(pts, rounds, closed, limit) {
    const n = pts.length;
    let cur = pts;
    for (let r = 0; r < rounds; r++) {
      cur = cur.map((p, i) => {
        if (!closed && (i === 0 || i === n - 1)) return p;
        const a = cur[(i + n - 1) % n], b = cur[(i + 1) % n];
        let x = (a[0] + 2 * p[0] + b[0]) / 4, y = (a[1] + 2 * p[1] + b[1]) / 4;
        const dx = x - pts[i][0], dy = y - pts[i][1], d = Math.hypot(dx, dy);
        if (d > limit) { x = pts[i][0] + (dx * limit) / d; y = pts[i][1] + (dy * limit) / d; }
        return [x, y];
      });
    }
    return cur;
  }
  /** Ramer–Douglas–Peucker, ends kept; also right when both ends are the same point. */
  function simplify(pts, eps) {
    if (pts.length < 3) return pts;
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const st = [[0, pts.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(), A = pts[a], B = pts[b], dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy);
      let m = -1, md = eps;
      for (let i = a + 1; i < b; i++) {
        const ex = pts[i][0] - A[0], ey = pts[i][1] - A[1];
        const t = L > 1e-9 ? Math.min(1, Math.max(0, (ex * dx + ey * dy) / (L * L))) : 0;
        const d = Math.hypot(ex - t * dx, ey - t * dy);
        if (d > md) { md = d; m = i; }
      }
      if (m > 0) { keep[m] = 1; st.push([a, m], [m, b]); }
    }
    return pts.filter((p, i) => keep[i]);
  }

  /**
   * ids: Int32Array(w*h), -1 = outside the frame. count: number of areas. frame: polygon in mm; W, H: size in mm.
   * level: smoothing 0..6. Returns { arcs: [{ pts, l, r }], rings: per area, closed point lists } in mm.
   */
  function trace(ids, w, h, count, W, H, frame, level) {
    const kx = W / w, ky = H / h, cw = w + 1;
    const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : ids[y * w + x]);
    const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
    const left = (x, y, d) => (d === 0 ? at(x, y - 1) : d === 1 ? at(x, y) : d === 2 ? at(x - 1, y) : at(x - 1, y - 1));
    const right = (x, y, d) => (d === 0 ? at(x, y) : d === 1 ? at(x - 1, y) : d === 2 ? at(x - 1, y - 1) : at(x, y - 1));
    const border = (x, y, d) => left(x, y, d) !== right(x, y, d);
    const seen = new Uint8Array(cw * (h + 1)); // bit 1: line to the right of the corner, bit 2: line below it
    const mark = (x, y, d) => { if (d === 0) seen[y * cw + x] |= 1; else if (d === 1) seen[y * cw + x] |= 2; else if (d === 2) seen[y * cw + x - 1] |= 1; else seen[(y - 1) * cw + x] |= 2; };
    const done = (x, y, d) => (d === 0 ? seen[y * cw + x] & 1 : d === 1 ? seen[y * cw + x] & 2 : d === 2 ? seen[y * cw + x - 1] & 1 : seen[(y - 1) * cw + x] & 2);
    const degree = (x, y) => { let k = 0; for (let d = 0; d < 4; d++) if (border(x, y, d)) k++; return k; };
    const outer = (x, y) => at(x, y) < 0 || at(x - 1, y) < 0 || at(x, y - 1) < 0 || at(x - 1, y - 1) < 0;
    // points on the outer border go exactly onto the frame
    const place = (x, y) => (outer(x, y) ? nearestOnPolygon(frame, x * kx, y * ky) : [x * kx, y * ky]);
    const px = Math.max(kx, ky), arcs = [];
    const walk = (x0, y0, d0) => {
      const l = left(x0, y0, d0), r = right(x0, y0, d0), pts = [place(x0, y0)];
      let x = x0, y = y0, d = d0;
      for (;;) {
        mark(x, y, d); x += DX[d]; y += DY[d];
        pts.push(place(x, y));
        if ((x === x0 && y === y0) || degree(x, y) !== 2) break;
        for (let e = 0; e < 4; e++) if (e !== (d + 2) % 4 && border(x, y, e)) { d = e; break; }
      }
      const loop = x === x0 && y === y0 && degree(x, y) === 2;
      let q = pts;
      if (l >= 0 && r >= 0) {
        // the staircase of the pixels goes away with a couple of rounds; more rounds give rounder shapes
        if (loop) { q = smooth(pts.slice(0, -1), 2 + 3 * level, true, px * 1.1); q.push(q[0]); } else q = smooth(pts, 2 + 3 * level, false, px * 1.1);
        q = simplify(q, px * 0.12);
      } else q = simplify(pts, px * 0.03);
      arcs.push({ pts: q, l, r, a: y0 * cw + x0, b: y * cw + x });
    };
    for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) {
      const k = degree(x, y);
      if (k === 0 || k === 2) continue;
      for (let d = 0; d < 4; d++) if (border(x, y, d) && !done(x, y, d)) walk(x, y, d);
    }
    // closed lines that touch no junction (an area completely inside another one)
    for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) for (let d = 0; d < 2; d++) if (border(x, y, d) && !done(x, y, d)) walk(x, y, d);

    // rings: every area follows its lines with itself on the left, so holes run the other way round
    const own = Array.from({ length: count }, () => []);
    for (const a of arcs) {
      if (a.l >= 0) own[a.l].push({ pts: a.pts, a: a.a, b: a.b });
      if (a.r >= 0) own[a.r].push({ pts: a.pts.slice().reverse(), a: a.b, b: a.a });
    }
    const rings = own.map((list) => {
      const from = new Map(), out = [];
      for (const s of list) { const k = from.get(s.a); if (k) k.push(s); else from.set(s.a, [s]); }
      for (const s of list) {
        if (s.used) continue;
        const ring = []; let cur = s;
        while (cur && !cur.used) { cur.used = true; for (let i = 0; i < cur.pts.length - 1; i++) ring.push(cur.pts[i]); const nx = from.get(cur.b); cur = nx && nx.find((z) => !z.used); }
        if (ring.length > 2) out.push(ring);
      }
      return out;
    });
    return { arcs, rings };
  }

  /** 4-connected areas of equal colour. Returns { comp, count, color, size }; pixels of colour `outside` get -1. */
  function areas(color, w, h, outside) {
    const comp = new Int32Array(w * h).fill(-1), st = new Int32Array(w * h), cols = [], size = [];
    for (let s = 0; s < comp.length; s++) {
      if (comp[s] >= 0 || color[s] === outside) continue;
      const c = color[s], id = cols.length; let t = 0, k = 0;
      st[t++] = s; comp[s] = id;
      while (t) {
        const i = st[--t], x = i % w; k++;
        if (x > 0 && comp[i - 1] < 0 && color[i - 1] === c) { comp[i - 1] = id; st[t++] = i - 1; }
        if (x < w - 1 && comp[i + 1] < 0 && color[i + 1] === c) { comp[i + 1] = id; st[t++] = i + 1; }
        if (i >= w && comp[i - w] < 0 && color[i - w] === c) { comp[i - w] = id; st[t++] = i - w; }
        if (i + w < comp.length && comp[i + w] < 0 && color[i + w] === c) { comp[i + w] = id; st[t++] = i + w; }
      }
      cols.push(c); size.push(k);
    }
    return { comp, count: cols.length, color: cols, size };
  }

  PPN.contours = { trace, areas };
})(window.PPN = window.PPN || {});
