/*
 * frames.js — outer shape of the artwork (rectangle, circle, ellipse, heart, ...), in millimetres.
 * Original code for this project (MIT License, see LICENSE).
 * Heart curve: the classic parametric heart x = 16 sin^3 t, y = 13 cos t - 5 cos 2t - 2 cos 3t - cos 4t.
 * 'custom' is an outline the user draws over the photo, stored as points normalised to its bounding box (0..1).
 */
(function (PPN) {
  'use strict';
  const U = PPN.util;

  const SHAPES = ['rect', 'square', 'roundrect', 'circle', 'ellipse', 'hexagon', 'octagon', 'arch', 'heart', 'star', 'custom'];
  const MAX_POINTS = 400;
  const CONVEX = { rect: 1, square: 1, roundrect: 1, circle: 1, ellipse: 1, hexagon: 1, octagon: 1, arch: 1 };
  const FORCE_SQUARE = { square: 1, circle: 1 };

  function fitToBox(pts, W, H) {
    const [x0, y0, x1, y1] = U.bbox(pts);
    const sx = W / (x1 - x0), sy = H / (y1 - y0);
    return pts.map((p) => [(p[0] - x0) * sx, (p[1] - y0) * sy]);
  }

  /** Validates a drawn outline: 3..MAX_POINTS points [x, y] with 0 <= x, y <= 1. */
  function validPoints(p) {
    if (!Array.isArray(p) || p.length < 3 || p.length > MAX_POINTS) return false;
    for (const q of p) if (!Array.isArray(q) || q.length !== 2 || !U.isNum(q[0]) || !U.isNum(q[1]) || q[0] < 0 || q[0] > 1 || q[1] < 0 || q[1] > 1) return false;
    return true;
  }

  /** Dense polygon approximation of the frame (used for clipping, masks and point tests). */
  function polygon(shape, W, H, opt) {
    opt = opt || {};
    const N = 192;
    const pts = [];
    switch (shape) {
      case 'custom':
        if (validPoints(opt.points)) return opt.points.map((q) => [q[0] * W, q[1] * H]);
        return [[0, 0], [W, 0], [W, H], [0, H]];
      case 'circle':
      case 'ellipse':
        for (let i = 0; i < N; i++) { const a = (i / N) * 2 * Math.PI; pts.push([W / 2 + (W / 2) * Math.cos(a), H / 2 + (H / 2) * Math.sin(a)]); }
        return pts;
      case 'roundrect': {
        const r = Math.min(W, H) / 2 * U.clamp((opt.radius == null ? 15 : opt.radius) / 100, 0, 1);
        const q = 24;
        const corner = (cx, cy, a0) => { for (let i = 0; i <= q; i++) { const a = a0 + (i / q) * Math.PI / 2; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } };
        corner(W - r, r, -Math.PI / 2); corner(W - r, H - r, 0); corner(r, H - r, Math.PI / 2); corner(r, r, Math.PI);
        return pts;
      }
      case 'hexagon':
        if (H >= W) return [[W / 2, 0], [W, H / 4], [W, 3 * H / 4], [W / 2, H], [0, 3 * H / 4], [0, H / 4]];
        return [[W / 4, 0], [3 * W / 4, 0], [W, H / 2], [3 * W / 4, H], [W / 4, H], [0, H / 2]];
      case 'octagon': {
        const cx = W * (1 - Math.SQRT1_2), cy = H * (1 - Math.SQRT1_2);
        return [[cx, 0], [W - cx, 0], [W, cy], [W, H - cy], [W - cx, H], [cx, H], [0, H - cy], [0, cy]];
      }
      case 'arch': {
        const rx = W / 2, ry = Math.min(H, W / 2);
        pts.push([0, H]);
        for (let i = 0; i <= N / 2; i++) { const a = Math.PI + (i / (N / 2)) * Math.PI; pts.push([rx + rx * Math.cos(a), ry + ry * Math.sin(a)]); }
        pts.push([W, H]);
        return pts;
      }
      case 'heart': {
        for (let i = 0; i < N; i++) {
          const t = (i / N) * 2 * Math.PI;
          pts.push([16 * Math.pow(Math.sin(t), 3), -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]);
        }
        return fitToBox(pts, W, H);
      }
      case 'star': {
        const inner = U.clamp((opt.starInner == null ? 45 : opt.starInner) / 100, 0.15, 0.9);
        const k = Math.max(3, Math.min(24, Math.round(opt.starPoints || 5)));
        for (let i = 0; i < 2 * k; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / k; const r = i % 2 ? inner : 1;
          pts.push([r * Math.cos(a), r * Math.sin(a)]);
        }
        return fitToBox(pts, W, H);
      }
      default: // rect, square
        return [[0, 0], [W, 0], [W, H], [0, H]];
    }
  }

  /** Exact SVG path (arcs where possible) for output files. */
  function pathD(shape, W, H, opt) {
    const n = U.n;
    opt = opt || {};
    switch (shape) {
      case 'circle':
      case 'ellipse':
        return `M0 ${n(H / 2)}A${n(W / 2)} ${n(H / 2)} 0 1 0 ${n(W)} ${n(H / 2)}A${n(W / 2)} ${n(H / 2)} 0 1 0 0 ${n(H / 2)}Z`;
      case 'roundrect': {
        const r = Math.min(W, H) / 2 * U.clamp((opt.radius == null ? 15 : opt.radius) / 100, 0, 1);
        if (r <= 0) break;
        return `M${n(r)} 0H${n(W - r)}A${n(r)} ${n(r)} 0 0 1 ${n(W)} ${n(r)}V${n(H - r)}A${n(r)} ${n(r)} 0 0 1 ${n(W - r)} ${n(H)}H${n(r)}A${n(r)} ${n(r)} 0 0 1 0 ${n(H - r)}V${n(r)}A${n(r)} ${n(r)} 0 0 1 ${n(r)} 0Z`;
      }
      case 'arch': {
        const rx = W / 2, ry = Math.min(H, W / 2);
        return `M0 ${n(H)}V${n(ry)}A${n(rx)} ${n(ry)} 0 0 1 ${n(W)} ${n(ry)}V${n(H)}Z`;
      }
      case 'rect':
      case 'square':
        return `M0 0H${n(W)}V${n(H)}H0Z`;
      default:
        break;
    }
    return U.polylineD(polygon(shape, W, H, opt), true);
  }

  PPN.frames = {
    SHAPES,
    isConvex: (s) => !!CONVEX[s],
    forcesSquare: (s) => !!FORCE_SQUARE[s],
    polygon,
    pathD,
    validPoints,
    MAX_POINTS,
    contains: (shape, W, H, opt, x, y) => U.pointInPoly(x, y, polygon(shape, W, H, opt)),
  };
})(window.PPN = window.PPN || {});
