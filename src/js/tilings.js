/*
 * tilings.js — builds the picture out of base shapes: squares, bricks, equilateral triangles, hexagons, rhombi,
 * octagons + squares, circles (square or hex packing), Voronoi cells and low-poly (Delaunay) triangles.
 * Original code for this project (MIT License, see LICENSE).
 * Uses: d3-delaunay (ISC, Observable / Mapbox) for Voronoi and Delaunay, and polylabel (ISC, Mapbox; TypeScript port
 * from drakarah/paintbynumbersgenerator, MIT) for label placement.
 */
(function (PPN) {
  'use strict';
  const U = PPN.util;
  const SQ3 = Math.sqrt(3);

  // ------------------------------------------------------------------ tile area per shape (for estimates)
  function tileArea(shape, s) {
    switch (shape) {
      case 'square': return s * s;
      case 'brick': return s * s / 2;
      case 'triangle': return SQ3 / 4 * s * s;
      case 'hexagon': return SQ3 / 2 * s * s;
      case 'rhombus': return s * s / 2;
      case 'octagon': return s * s / 2;
      case 'circles': return s * s;
      case 'circles-hex': return SQ3 / 2 * s * s;
      default: return s * s; // voronoi / lowpoly: s = typical cell size
    }
  }
  function estimate(shape, W, H, s) { return Math.ceil((W * H) / tileArea(shape, s)); }

  // ------------------------------------------------------------------ regular generators (coordinates from lattice indices)
  function genSquare(W, H, s) {
    const nx = Math.ceil(W / s), ny = Math.ceil(H / s), ox = (W - nx * s) / 2, oy = (H - ny * s) / 2;
    const X = (i) => ox + i * s, Y = (j) => oy + j * s, out = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) out.push([[X(i), Y(j)], [X(i + 1), Y(j)], [X(i + 1), Y(j + 1)], [X(i), Y(j + 1)]]);
    return out;
  }
  function genBrick(W, H, s) {
    const bh = s / 2, ny = Math.ceil(H / bh), nx = Math.ceil(W / s) + 1;
    const ox = (W - nx * s) / 2, oy = (H - ny * bh) / 2;
    const X = (k) => ox + k * (s / 2), Y = (j) => oy + j * bh, out = [];
    for (let j = 0; j < ny; j++) {
      const off = j & 1 ? -1 : 0;
      for (let i = 0; i <= nx; i++) {
        const L = 2 * i + off;
        // six vertices: the mid points of top/bottom match the corners of the bricks above/below
        out.push([[X(L), Y(j)], [X(L + 1), Y(j)], [X(L + 2), Y(j)], [X(L + 2), Y(j + 1)], [X(L + 1), Y(j + 1)], [X(L), Y(j + 1)]]);
      }
    }
    return out;
  }
  function genTriangle(W, H, s) {
    const th = s * SQ3 / 2, R = Math.ceil(H / th), nx = Math.ceil(W / s) + 3;
    const ox = (W - (nx - 1) * s) / 2, oy = (H - R * th) / 2;
    const P = (r, i) => [ox + (i + 0.5 * (r & 1)) * s, oy + r * th];
    const out = [];
    for (let r = 0; r < R; r++) {
      for (let i = 0; i < nx - 1; i++) {
        if ((r & 1) === 0) { out.push([P(r, i), P(r, i + 1), P(r + 1, i)]); out.push([P(r + 1, i), P(r, i + 1), P(r + 1, i + 1)]); }
        else { out.push([P(r, i), P(r + 1, i + 1), P(r + 1, i)]); out.push([P(r, i), P(r, i + 1), P(r + 1, i + 1)]); }
      }
    }
    return out;
  }
  function genHexagon(W, H, s) { // pointy-top, s = width across flats
    const R = s / SQ3, vs = 1.5 * R, ny = Math.ceil(H / vs) + 2, nx = Math.ceil(W / s) + 2;
    const ox = (W - (nx - 1) * s) / 2, oy = (H - (ny - 1) * vs) / 2, out = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const cx = ox + i * s + (j & 1) * s / 2, cy = oy + j * vs;
      out.push([[cx, cy - R], [cx + s / 2, cy - R / 2], [cx + s / 2, cy + R / 2], [cx, cy + R], [cx - s / 2, cy + R / 2], [cx - s / 2, cy - R / 2]]);
    }
    return out;
  }
  function genRhombus(W, H, s) { // diagonals = s
    const ny = Math.ceil(H / (s / 2)) + 2, nx = Math.ceil(W / s) + 2;
    const ox = (W - (nx - 1) * s) / 2, oy = (H - (ny - 1) * s / 2) / 2, h = s / 2, out = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const cx = ox + i * s + (j & 1) * h, cy = oy + j * h;
      out.push([[cx, cy - h], [cx + h, cy], [cx, cy + h], [cx - h, cy]]);
    }
    return out;
  }
  function genOctagon(W, H, s) { // truncated square tiling, s = octagon width
    const c = s / (2 + Math.SQRT2), hw = s / 2;
    const nx = Math.ceil(W / s) + 2, ny = Math.ceil(H / s) + 2;
    const ox = (W - (nx - 1) * s) / 2, oy = (H - (ny - 1) * s) / 2, out = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const cx = ox + i * s, cy = oy + j * s;
      out.push([[cx - hw + c, cy - hw], [cx + hw - c, cy - hw], [cx + hw, cy - hw + c], [cx + hw, cy + hw - c], [cx + hw - c, cy + hw], [cx - hw + c, cy + hw], [cx - hw, cy + hw - c], [cx - hw, cy - hw + c]]);
      const sx = cx + hw, sy = cy + hw;
      out.push([[sx, sy - c], [sx + c, sy], [sx, sy + c], [sx - c, sy]]);
    }
    return out;
  }
  const GENERATORS = { square: genSquare, brick: genBrick, triangle: genTriangle, hexagon: genHexagon, rhombus: genRhombus, octagon: genOctagon };

  // ------------------------------------------------------------------ seeds for Voronoi / low-poly
  function gradientMap(input) {
    const { width: w, height: h, data } = input;
    const gray = new Float32Array(w * h);
    for (let i = 0, p = 0; i < w * h; i++, p += 4) gray[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
    const g = new Float32Array(w * h);
    let max = 1e-6;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = -gray[i - w - 1] - 2 * gray[i - 1] - gray[i + w - 1] + gray[i - w + 1] + 2 * gray[i + 1] + gray[i + w + 1];
      const gy = -gray[i - w - 1] - 2 * gray[i - w] - gray[i - w + 1] + gray[i + w - 1] + 2 * gray[i + w] + gray[i + w + 1];
      const m = Math.sqrt(gx * gx + gy * gy); g[i] = m; if (m > max) max = m;
    }
    // soft normalisation (square root) so that medium edges also attract seeds
    for (let i = 0; i < g.length; i++) g[i] = Math.sqrt(g[i] / max);
    return g;
  }
  function makeSeeds(input, W, H, N, focus, rand) {
    const { width: w, height: h, mask } = input;
    const g = focus > 0 ? gradientMap(input) : null;
    const pts = [];
    let tries = 0;
    while (pts.length < N && tries < N * 400) {
      tries++;
      const x = rand() * W, y = rand() * H;
      const i = Math.min(h - 1, (y * h / H) | 0) * w + Math.min(w - 1, (x * w / W) | 0);
      if (mask && !mask[i]) continue;
      const p = g ? 0.04 + 0.96 * ((1 - focus) + focus * g[i]) : 1;
      if (rand() <= p) pts.push([x, y]);
    }
    return pts;
  }
  function resamplePerimeter(poly, step) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = Math.max(1, Math.round(len / step));
      for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
    }
    // drop points closer than step/2 (dense curved frames)
    const res = [];
    for (const p of out) if (!res.length || Math.hypot(p[0] - res[res.length - 1][0], p[1] - res[res.length - 1][1]) >= step * 0.5) res.push(p);
    return res;
  }

  // ------------------------------------------------------------------ frame handling
  function earClip(poly) {
    // returns triangles [[a,b,c], ...] as point arrays, each with flags of which edges are diagonals
    let pts = poly.map((p, i) => ({ p, i }));
    let area = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) area += pts[j].p[0] * pts[i].p[1] - pts[i].p[0] * pts[j].p[1];
    if (area < 0) pts.reverse();
    const n0 = poly.length, tris = [];
    const isEdge = (i, j) => Math.abs(i - j) === 1 || Math.abs(i - j) === n0 - 1;
    const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    let guard = 0;
    while (pts.length > 3 && guard++ < 100000) {
      let clipped = false;
      for (let k = 0; k < pts.length; k++) {
        const a = pts[(k + pts.length - 1) % pts.length], b = pts[k], c = pts[(k + 1) % pts.length];
        if (cross(a.p, b.p, c.p) <= 1e-12) continue;
        let inside = false;
        for (const q of pts) {
          if (q === a || q === b || q === c) continue;
          if (cross(a.p, b.p, q.p) >= 0 && cross(b.p, c.p, q.p) >= 0 && cross(c.p, a.p, q.p) >= 0) { inside = true; break; }
        }
        if (inside) continue;
        tris.push({ pts: [a.p, b.p, c.p], diag: [!isEdge(a.i, b.i), !isEdge(b.i, c.i), !isEdge(c.i, a.i)] });
        pts.splice(k, 1); clipped = true; break;
      }
      if (!clipped) break;
    }
    if (pts.length === 3) { const [a, b, c] = pts; tris.push({ pts: [a.p, b.p, c.p], diag: [!isEdge(a.i, b.i), !isEdge(b.i, c.i), !isEdge(c.i, a.i)] }); }
    return tris;
  }
  function onSegment(p, a, b, eps) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    if (L2 === 0) return false;
    const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2;
    if (t < -1e-6 || t > 1 + 1e-6) return false;
    const qx = a[0] + t * dx - p[0], qy = a[1] + t * dy - p[1];
    return qx * qx + qy * qy < eps * eps;
  }

  /** True when any edge of polygon `t` crosses an edge of polygon `fp` (fp edges filtered by bbox `bb` of t). */
  function edgesCross(t, fp, bb) {
    const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    for (let i = 0; i < fp.length; i++) {
      const a = fp[i], b = fp[(i + 1) % fp.length];
      if (Math.max(a[0], b[0]) < bb[0] || Math.min(a[0], b[0]) > bb[2] || Math.max(a[1], b[1]) < bb[1] || Math.min(a[1], b[1]) > bb[3]) continue;
      for (let k = 0; k < t.length; k++) {
        const p = t[k], q = t[(k + 1) % t.length];
        const d1 = cr(a, b, p), d2 = cr(a, b, q), d3 = cr(p, q, a), d4 = cr(p, q, b);
        if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) return true;
      }
    }
    return false;
  }

  /** Applies the frame to polygon tiles. Returns tiles [{ pieces: [pts...], internal: [[x1,y1,x2,y2]...] }]. */
  function applyFrame(polys, frame, mode, W, H) {
    const fp = PPN.frames.polygon(frame.shape, W, H, frame.opt);
    const fbb = U.bbox(fp);
    const convex = PPN.frames.isConvex(frame.shape);
    const tris = !convex && mode === 'clip' ? earClip(fp) : null;
    const eps = Math.max(W, H) * 1e-7;
    const out = [];
    for (const t of polys) {
      const bb = U.bbox(t);
      if (bb[2] < fbb[0] || bb[0] > fbb[2] || bb[3] < fbb[1] || bb[1] > fbb[3]) continue;
      const c = U.polyCentroid(t);
      if (mode !== 'clip') { if (U.pointInPoly(c[0], c[1], fp)) out.push({ pieces: [t], internal: [] }); continue; }
      let allIn = true, anyIn = false;
      for (const p of t) { if (U.pointInPoly(p[0], p[1], fp)) anyIn = true; else allIn = false; }
      let frameVertexInside = false;
      for (const q of fp) { if (q[0] > bb[0] && q[0] < bb[2] && q[1] > bb[1] && q[1] < bb[3] && U.pointInPoly(q[0], q[1], t)) { frameVertexInside = true; break; } }
      if (allIn && !convex && !frameVertexInside) {
        // a non-convex frame can still cut through a tile whose corners are all inside: test edge mid points
        for (let k = 0; k < t.length && allIn; k++) { const p = t[k], q = t[(k + 1) % t.length]; if (!U.pointInPoly((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, fp)) allIn = false; }
        if (allIn && !U.pointInPoly(c[0], c[1], fp)) allIn = false;
      }
      if (allIn && (convex || !frameVertexInside)) { out.push({ pieces: [t], internal: [] }); continue; }
      if (!anyIn && !frameVertexInside && !U.pointInPoly(c[0], c[1], fp) && !edgesCross(t, fp, bb)) continue;
      if (convex) {
        const piece = U.clipConvex(t, fp);
        if (piece.length >= 3 && U.polyArea(piece) > 1e-9) out.push({ pieces: [piece], internal: [] });
        continue;
      }
      const pieces = [], internal = [];
      for (const tri of tris) {
        const tb = U.bbox(tri.pts);
        if (tb[2] < bb[0] || tb[0] > bb[2] || tb[3] < bb[1] || tb[1] > bb[3]) continue;
        const piece = U.clipConvex(t, tri.pts);
        if (piece.length < 3 || U.polyArea(piece) < 1e-9) continue;
        pieces.push(piece);
        for (let k = 0; k < piece.length; k++) {
          const p = piece[k], q = piece[(k + 1) % piece.length];
          for (let e = 0; e < 3; e++) {
            if (!tri.diag[e]) continue;
            const a = tri.pts[e], b = tri.pts[(e + 1) % 3];
            if (onSegment(p, a, b, eps) && onSegment(q, a, b, eps)) { internal.push([p[0], p[1], q[0], q[1]]); break; }
          }
        }
      }
      if (pieces.length) out.push({ pieces, internal });
    }
    return out;
  }

  // ------------------------------------------------------------------ colour sampling
  function sampleTiles(tiles, input, W, H) {
    const { width: w, height: h, data, mask } = input;
    const kx = w / W, ky = h / H;
    const colours = new Array(tiles.length), weights = new Float64Array(tiles.length);
    for (let t = 0; t < tiles.length; t++) {
      let r = 0, g = 0, b = 0, n = 0, area = 0;
      for (const piece of tiles[t].pieces) {
        area += U.polyArea(piece);
        const bb = U.bbox(piece);
        const pw = (bb[2] - bb[0]) * kx, ph = (bb[3] - bb[1]) * ky;
        const step = Math.max(0.75, Math.min(pw, ph) / 6);
        const nx = Math.max(1, Math.ceil(pw / step)), ny = Math.max(1, Math.ceil(ph / step));
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
          const x = bb[0] + (i + 0.5) * (bb[2] - bb[0]) / nx, y = bb[1] + (j + 0.5) * (bb[3] - bb[1]) / ny;
          if (!U.pointInPoly(x, y, piece)) continue;
          const px = Math.min(w - 1, Math.max(0, (x * kx) | 0)), py = Math.min(h - 1, Math.max(0, (y * ky) | 0)), ii = py * w + px;
          if (mask && !mask[ii]) continue;
          const p = ii * 4; r += data[p]; g += data[p + 1]; b += data[p + 2]; n++;
        }
      }
      if (n === 0) { // tiny tile: nearest pixel at the centroid
        const c = U.polyCentroid(tiles[t].pieces[0]);
        const px = U.clamp((c[0] * kx) | 0, 0, w - 1), py = U.clamp((c[1] * ky) | 0, 0, h - 1), p = (py * w + px) * 4;
        r = data[p]; g = data[p + 1]; b = data[p + 2]; n = 1;
      }
      colours[t] = [r / n, g / n, b / n]; weights[t] = area; tiles[t].area = area;
    }
    return { colours, weights };
  }
  function sampleCircles(circles, input, W, H) {
    const { width: w, height: h, data, mask } = input;
    const kx = w / W, ky = h / H;
    const colours = [], weights = [];
    for (const c of circles) {
      let r = 0, g = 0, b = 0, n = 0;
      const rp = c[2] * kx, step = Math.max(0.75, rp / 3);
      for (let dy = -rp; dy <= rp; dy += step) for (let dx = -rp; dx <= rp; dx += step) {
        if (dx * dx + dy * dy > rp * rp) continue;
        const px = U.clamp((c[0] * kx + dx) | 0, 0, w - 1), py = U.clamp((c[1] * ky + dy) | 0, 0, h - 1), ii = py * w + px;
        if (mask && !mask[ii]) continue;
        const p = ii * 4; r += data[p]; g += data[p + 1]; b += data[p + 2]; n++;
      }
      if (!n) { const px = U.clamp((c[0] * kx) | 0, 0, w - 1), py = U.clamp((c[1] * ky) | 0, 0, h - 1), p = (py * w + px) * 4; r = data[p]; g = data[p + 1]; b = data[p + 2]; n = 1; }
      colours.push([r / n, g / n, b / n]); weights.push(Math.PI * c[2] * c[2]);
    }
    return { colours, weights };
  }

  // ------------------------------------------------------------------ topology (shared edges)
  function buildEdges(tiles, shortEdge) {
    const vid = new Map();
    const V = (x, y) => { const k = Math.round(x * 1000) + ',' + Math.round(y * 1000); let id = vid.get(k); if (id === undefined) { id = vid.size; vid.set(k, id); } return id; };
    const edges = new Map(); // numeric key -> {a, b, x1, y1, x2, y2, internal}
    const internalKeys = new Set();
    const key = (p, q) => { const i = V(p[0], p[1]), j = V(q[0], q[1]); return i < j ? i * 67108864 + j : j * 67108864 + i; };
    for (let t = 0; t < tiles.length; t++) {
      for (const seg of tiles[t].internal) internalKeys.add(key([seg[0], seg[1]], [seg[2], seg[3]]));
      for (const piece of tiles[t].pieces) {
        for (let k = 0; k < piece.length; k++) {
          const p = piece[k], q = piece[(k + 1) % piece.length];
          if (Math.abs(p[0] - q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9) continue;
          const ek = key(p, q);
          const e = edges.get(ek);
          if (!e) edges.set(ek, { a: t, b: -1, x1: p[0], y1: p[1], x2: q[0], y2: q[1] });
          else if (e.a === t) e.self = true; // two pieces of the same tile
          else if (e.b === -1) e.b = t;
        }
      }
    }
    const list = [];
    for (const [k, e] of edges) { e.internal = !!(e.self && e.b === -1) || internalKeys.has(k); list.push(e); }
    const nbr = tiles.map(() => []);
    // cells that only share a sliver of an edge look separate once drawn, so they do not count as neighbours
    for (const e of list) if (!e.internal && e.b >= 0 && e.a !== e.b && Math.hypot(e.x2 - e.x1, e.y2 - e.y1) >= shortEdge) { nbr[e.a].push(e.b); nbr[e.b].push(e.a); }
    return { edges: list, nbr };
  }

  function components(n, nbr, color) {
    const parent = new Int32Array(n); for (let i = 0; i < n; i++) parent[i] = i;
    const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
    for (let i = 0; i < n; i++) for (const j of nbr[i]) if (color[i] === color[j]) { const a = find(i), b = find(j); if (a !== b) parent[a] = b; }
    const comp = new Int32Array(n), ids = new Map();
    for (let i = 0; i < n; i++) { const r = find(i); let c = ids.get(r); if (c === undefined) { c = ids.size; ids.set(r, c); } comp[i] = c; }
    return { comp, count: ids.size };
  }

  function despeckle(n, nbr, color, palette, minTiles) {
    const labs = palette.map((c) => U.lab(c));
    for (let pass = 0; pass < 4; pass++) {
      const { comp, count } = components(n, nbr, color);
      const size = new Int32Array(count); for (let i = 0; i < n; i++) size[comp[i]]++;
      const members = Array.from({ length: count }, () => []);
      for (let i = 0; i < n; i++) if (size[comp[i]] < minTiles) members[comp[i]].push(i);
      let changed = false;
      for (let c = 0; c < count; c++) {
        if (!members[c].length) continue;
        const votes = new Map();
        for (const i of members[c]) for (const j of nbr[i]) if (comp[j] !== c) votes.set(color[j], (votes.get(color[j]) || 0) + 1);
        if (!votes.size) continue;
        const own = labs[color[members[c][0]]];
        let best = -1, bestV = -1, bestD = Infinity;
        for (const [col, v] of votes) { const d = U.labDist2(own, labs[col]); if (v > bestV || (v === bestV && d < bestD)) { best = col; bestV = v; bestD = d; } }
        for (const i of members[c]) color[i] = best;
        changed = true;
      }
      if (!changed) break;
    }
  }

  // ------------------------------------------------------------------ labels
  function label(rings, precision) {
    if (!rings.length) return null;
    const rs = rings.filter((r) => r.length >= 3).map((r) => r.map((p) => ({ x: p[0], y: p[1] })));
    if (!rs.length) return null;
    rs.sort((a, b) => { const A = U.bbox(a.map((p) => [p.x, p.y])), B = U.bbox(b.map((p) => [p.x, p.y])); return (B[2] - B[0]) * (B[3] - B[1]) - (A[2] - A[0]) * (A[3] - A[1]); });
    try {
      const r = window.PBN.polylabel(rs, precision);
      if (!isFinite(r.distance) || r.distance <= 0) return null;
      return { x: r.pt.x, y: r.pt.y, box: r.distance * Math.SQRT2 };
    } catch (e) { return null; }
  }

  // ------------------------------------------------------------------ build the shared result model
  function buildModel(tiles, topo, color, palette, merge, s, split) {
    const n = tiles.length;
    const regions = [];
    const segs = [], colourSegs = []; // colourSegs: only where the colour changes (coloured view of divided areas)
    const precision = Math.max(0.05, s / 10);
    if (merge) {
      let { comp, count } = components(n, topo.nbr, color);
      if (split) {
        const at = tiles.map((t) => U.polyCentroid(t.pieces[0]));
        ({ comp, count } = PPN.split.divide({ comp, count, target: split.target, seed: split.seed, bend: 0, x: (i) => at[i][0], y: (i) => at[i][1], area: (i) => tiles[i].area, each: (i, cb) => topo.nbr[i].forEach(cb) }));
      }
      const parts = Array.from({ length: count }, () => ({ d: '', area: 0, c: 0, boundary: [] }));
      for (let t = 0; t < n; t++) {
        const R = parts[comp[t]]; R.c = color[t]; R.area += tiles[t].area;
        for (const piece of tiles[t].pieces) R.d += U.polylineD(piece, true);
      }
      for (const e of topo.edges) {
        if (e.internal) continue;
        const ca = comp[e.a], cb = e.b >= 0 ? comp[e.b] : -1;
        if (ca === cb) continue;
        const sgm = [e.x1, e.y1, e.x2, e.y2];
        parts[ca].boundary.push(sgm); if (cb >= 0) parts[cb].boundary.push(sgm);
        segs.push(sgm);
        if (cb < 0 || color[e.a] !== color[e.b]) colourSegs.push(sgm);
      }
      for (const R of parts) {
        const rings = U.chainSegments(R.boundary);
        regions.push({ c: R.c, d: R.d, area: R.area, label: label(rings, precision) });
      }
    } else {
      for (let t = 0; t < n; t++) {
        let d = ''; let big = tiles[t].pieces[0], bigA = -1;
        for (const piece of tiles[t].pieces) { d += U.polylineD(piece, true); const a = U.polyArea(piece); if (a > bigA) { bigA = a; big = piece; } }
        regions.push({ c: color[t], d, area: tiles[t].area, label: label([big], precision) });
      }
      for (const e of topo.edges) if (!e.internal) segs.push([e.x1, e.y1, e.x2, e.y2]);
    }
    const lines = (list) => U.chainSegments(list).map((l) => U.polylineD(l, false));
    return { colors: palette, regions, outlines: lines(segs), colourOutlines: merge && split ? lines(colourSegs) : null };
  }

  // ------------------------------------------------------------------ main entry
  async function run(input, o, progress, token) {
    const W = o.W, H = o.H, s = Math.max(0.5, o.size);
    const shape = o.shape;
    const maxTiles = o.maxTiles || 80000;
    const frame = o.frame;
    const rand = U.rng(o.seed || 1);
    progress('tiles', 0);

    // ---------- circles (dots)
    if (shape === 'circles' || shape === 'circles-hex') {
      if (estimate(shape, W, H, s) > maxTiles * 1.3) throw Object.assign(new Error('too many tiles'), { i18n: 'err.tooManyTiles' });
      const fp = PPN.frames.polygon(frame.shape, W, H, frame.opt);
      const r = s * 0.47, circles = [];
      const hex = shape === 'circles-hex', dy = hex ? s * SQ3 / 2 : s;
      const ny = Math.ceil(H / dy) + 1, nx = Math.ceil(W / s) + 1;
      const ox = (W - (nx - 1) * s) / 2, oy = (H - (ny - 1) * dy) / 2;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const cx = ox + i * s + (hex && (j & 1) ? s / 2 : 0), cy = oy + j * dy;
        if (!U.pointInPoly(cx, cy, fp)) continue;
        if (o.edge !== 'clip') {
          let ok = true;
          for (let k = 0; k < 8 && ok; k++) { const a = k * Math.PI / 4; if (!U.pointInPoly(cx + r * Math.cos(a), cy + r * Math.sin(a), fp)) ok = false; }
          if (!ok) continue;
        }
        circles.push([cx, cy, r]);
      }
      if (circles.length > maxTiles) throw Object.assign(new Error('too many tiles'), { i18n: 'err.tooManyTiles' });
      if (!circles.length) throw Object.assign(new Error('no tiles'), { i18n: 'err.noTiles' });
      progress('sample', 0.3);
      const { colours, weights } = sampleCircles(circles, input, W, H);
      U.check(token); progress('kmeans', 0.4);
      const q = await PPN.palette.quantize(colours, weights, o, token);
      progress('labels', 0.9);
      const makeModel = (palette, assign) => ({
        kind: 'circles', colors: palette, outlines: [],
        regions: circles.map((c, i) => ({ c: assign[i], circle: c, area: weights[i], label: { x: c[0], y: c[1], box: c[2] * Math.SQRT2 } })),
      });
      const mergeCircles = async function (fi, ti) {
        if (!this.colors[fi] || !this.colors[ti] || fi === ti) return null;
        const a2 = Int32Array.from(this.__assign, (v) => (v === fi ? ti : v));
        const cp = PPN.palette.compact(this.colors, a2);
        const m = makeModel(cp.palette, cp.assign); m.merge = mergeCircles; m.__assign = cp.assign; m.tileCount = circles.length; return m;
      };
      const model = makeModel(q.palette, q.assign);
      model.merge = mergeCircles; model.__assign = q.assign;
      model.tileCount = circles.length;
      return model;
    }

    // ---------- polygon tiles
    let polys;
    if (shape === 'voronoi' || shape === 'lowpoly') {
      if (!window.d3 || !window.d3.Delaunay) throw Object.assign(new Error('d3-delaunay missing'), { i18n: 'err.noDelaunay' });
      const fp = PPN.frames.polygon(frame.shape, W, H, frame.opt);
      const areaFrame = U.polyArea(fp);
      const N = Math.max(8, Math.min(maxTiles, Math.round(areaFrame / (s * s))));
      let seeds = makeSeeds(input, W, H, N, U.clamp(o.edgeFocus || 0, 0, 1), rand);
      U.check(token);
      if (shape === 'voronoi') {
        for (let it = 0; it < (o.relax | 0); it++) {
          const vor = window.d3.Delaunay.from(seeds).voronoi([0, 0, W, H]);
          seeds = seeds.map((p, i) => {
            const cell = vor.cellPolygon(i);
            if (!cell) return p;
            const c = U.polyCentroid(cell.slice(0, -1));
            return U.pointInPoly(c[0], c[1], fp) ? c : p;
          });
          await U.delay(0); U.check(token); progress('tiles', 0.1 + 0.1 * it);
        }
        const vor = window.d3.Delaunay.from(seeds).voronoi([0, 0, W, H]);
        polys = [];
        for (let i = 0; i < seeds.length; i++) { const cell = vor.cellPolygon(i); if (cell && cell.length > 3) polys.push(cell.slice(0, -1)); }
      } else {
        const border = resamplePerimeter(fp, s);
        const pts = seeds.concat(border, o.edge === 'clip' ? [[0, 0], [W, 0], [W, H], [0, H]] : []);
        const del = window.d3.Delaunay.from(pts);
        polys = [];
        const T = del.triangles;
        for (let i = 0; i < T.length; i += 3) polys.push([pts[T[i]], pts[T[i + 1]], pts[T[i + 2]]]);
      }
    } else {
      const gen = GENERATORS[shape] || genSquare;
      if (estimate(shape, W, H, s) > maxTiles * 1.6) throw Object.assign(new Error('too many tiles'), { i18n: 'err.tooManyTiles' });
      polys = gen(W, H, s);
    }
    progress('tiles', 0.25);
    const tiles = applyFrame(polys, frame, shape === 'voronoi' ? 'clip' : o.edge, W, H);
    if (tiles.length > maxTiles) throw Object.assign(new Error('too many tiles'), { i18n: 'err.tooManyTiles' });
    if (!tiles.length) throw Object.assign(new Error('no tiles'), { i18n: 'err.noTiles' });
    await U.delay(0); U.check(token);
    progress('sample', 0.35);
    const { colours, weights } = sampleTiles(tiles, input, W, H);
    await U.delay(0); U.check(token);
    progress('kmeans', 0.45);
    const q = await PPN.palette.quantize(colours, weights, o, token);
    progress('topology', 0.7);
    const topo = buildEdges(tiles, Math.max(0.6, s * 0.12));
    let color = Int32Array.from(q.assign);
    let palette = q.palette;
    if ((o.despeckle | 0) >= 2) {
      despeckle(tiles.length, topo.nbr, color, palette, o.despeckle | 0);
      const cp = PPN.palette.compact(palette, color); palette = cp.palette; color = cp.assign;
    }
    await U.delay(0); U.check(token);
    progress('labels', 0.85);
    const merge = !!o.merge, split = o.split ? { target: PPN.split.pieceArea(W, H, tileArea(shape, s)), seed: o.seed } : null;
    const model = buildModel(tiles, topo, color, palette, merge, s, split);
    model.kind = 'tiles';
    model.tileCount = tiles.length;
    const mergeTiles = async function (fi, ti) {
      if (!this.colors[fi] || !this.colors[ti] || fi === ti) return null;
      const c2 = Int32Array.from(this.__color, (v) => (v === fi ? ti : v));
      const cp = PPN.palette.compact(this.colors, c2);
      const m = buildModel(tiles, topo, cp.assign, cp.palette, merge, s, split);
      m.kind = 'tiles'; m.tileCount = tiles.length; m.merge = mergeTiles; m.__color = cp.assign; return m;
    };
    model.merge = mergeTiles; model.__color = color;
    return model;
  }

  PPN.tiles = { run, estimate, label, SHAPES: ['square', 'brick', 'triangle', 'hexagon', 'rhombus', 'octagon', 'circles', 'circles-hex', 'voronoi', 'lowpoly'] };
})(window.PPN = window.PPN || {});
