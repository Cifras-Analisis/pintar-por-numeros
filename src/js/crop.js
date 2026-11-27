/*
 * crop.js — crop editor drawn over the whole photo.
 *   · "move" tool: drag the frame to move it, drag a corner, use the mouse wheel, pinch or the keyboard to resize it.
 *   · "free" tool: press and draw an outline freehand; it becomes the cut shape when released.
 *   · "poly" tool: click corner by corner; close with a double click, Enter or a click on the first point.
 * The editor only reads the layout and reports new zoom / pan values or a new outline through hooks; app.js owns the
 * settings. Everything is drawn on a local canvas; nothing leaves the browser.
 * Original code for this project (MIT License, see LICENSE).
 * Outline simplification: Ramer–Douglas–Peucker algorithm (Ramer 1972; Douglas & Peucker 1973).
 */
(function (PPN) {
  'use strict';
  const U = PPN.util;
  const ZMAX = 10, PAD = 26, HANDLE = 7, HIT = 18, MIN_STEP = 3;

  /** Part of the photo (image px) that the frame shows for layout L: the inverse of PPN.prep.compose. */
  function windowRect(iw, ih, L) {
    const A = L.W / L.H;
    const cw0 = L.fit === 'contain' ? Math.max(iw, ih * A) : Math.min(iw, ih * A);
    const z = U.clamp(L.zoom || 1, 1, ZMAX);
    const w = cw0 / z, h = w / A;
    return { x: (iw - w) / 2 * (1 + (L.panX || 0)), y: (ih - h) / 2 * (1 + (L.panY || 0)), w, h, cw0, A };
  }
  /** zoom / pan values that put the window's top-left corner at (x, y) with width w (clamped to the valid range). */
  function toSettings(iw, ih, cw0, A, x, y, w) {
    w = U.clamp(w, cw0 / ZMAX, cw0);
    const h = w / A;
    const pan = (pos, full, size) => { const d = full - size; return Math.abs(d) < 1e-9 ? 0 : U.clamp(2 * pos / d - 1, -1, 1); };
    return { zoom: cw0 / w, panX: pan(x, iw, w), panY: pan(y, ih, h) };
  }

  // ------------------------------------------------------------------ outline helpers
  function rdp(pts, eps) {
    if (pts.length < 3) return pts.slice();
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const stack = [[0, pts.length - 1]];
    while (stack.length) {
      const [a, b] = stack.pop();
      const [ax, ay] = pts[a], [bx, by] = pts[b];
      const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
      let best = -1, bi = -1;
      for (let i = a + 1; i < b; i++) {
        // closed outlines start and end on the same point: then measure the distance to that point
        const d = L < 1e-9 ? Math.hypot(pts[i][0] - ax, pts[i][1] - ay) : Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / L;
        if (d > best) { best = d; bi = i; }
      }
      if (best > eps) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  }
  /** Closed-outline simplification: at most `max` points, never collapsing below 3. */
  function simplify(pts, size, max) {
    const closed = pts.concat([pts[0]]);
    let eps = size * 0.0015, out = closed;
    for (let k = 0; k < 30; k++) {
      out = rdp(closed, eps);
      if (out.length - 1 <= max) break;
      eps *= 1.4;
    }
    out = out.slice(0, -1);
    return out.length >= 3 ? out : pts.slice(0, 3);
  }
  function selfCrosses(p) {
    const n = p.length;
    const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    for (let i = 0; i < n; i++) {
      const a = p[i], b = p[(i + 1) % n];
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue; // neighbours through the closing edge
        const c = p[j], d = p[(j + 1) % n];
        if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0]) ||
            Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1])) continue;
        const d1 = cr(a, b, c), d2 = cr(a, b, d), d3 = cr(c, d, a), d4 = cr(c, d, b);
        if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
      }
    }
    return false;
  }

  /**
   * Turns an outline in image px into frame settings, or returns { error: i18nKey }.
   * The new artwork proportion is the outline's bounding box; the window is placed exactly on that box (cover fit).
   */
  function shapeFromOutline(pts, iw, ih) {
    const clean = [];
    for (const q of pts) { const last = clean[clean.length - 1]; if (!last || Math.hypot(q[0] - last[0], q[1] - last[1]) > 0.5) clean.push(q); }
    if (clean.length < 3) return { error: 'crop.tooSmall' };
    let [x0, y0, x1, y1] = U.bbox(clean);
    const bw = x1 - x0, bh = y1 - y0;
    if (bw < 8 || bh < 8) return { error: 'crop.tooSmall' };
    const A = bw / bh;
    const cw0 = Math.min(iw, ih * A);
    if (cw0 / bw > ZMAX) return { error: 'crop.tooSmall' };
    const simple = simplify(clean, Math.max(bw, bh), PPN.frames.MAX_POINTS - 10);
    if (selfCrosses(simple)) return { error: 'crop.selfCross' };
    if (Math.abs(U.polyArea(simple)) < bw * bh * 0.02) return { error: 'crop.tooSmall' };
    const points = simple.map((q) => [+U.clamp((q[0] - x0) / bw, 0, 1).toFixed(4), +U.clamp((q[1] - y0) / bh, 0, 1).toFixed(4)]);
    return Object.assign({ points, A }, toSettings(iw, ih, cw0, A, x0, y0, bw));
  }

  // ------------------------------------------------------------------ editor
  /**
   * hooks: layout() -> {W,H,fit,zoom,panX,panY,frame,bg}; onMove({zoom,panX,panY}, final); onShape(result);
   *        onError(i18nKey); onState() (tool or drawing changed)
   */
  function create(canvas, hooks) {
    const ctx = canvas.getContext('2d');
    const ed = { src: null, iw: 0, ih: 0, tool: 'move', draw: null, hover: null, drag: null, view: null, pointers: new Map() };

    function bounds(L) {
      const R = windowRect(ed.iw, ed.ih, L);
      const ch0 = R.cw0 / R.A;
      return [Math.min(0, ed.iw - R.cw0), Math.min(0, ed.ih - ch0), Math.max(ed.iw, R.cw0), Math.max(ed.ih, ch0)];
    }
    function fit(L) {
      const cw = canvas.clientWidth, ch = canvas.clientHeight;
      const [bx0, by0, bx1, by1] = bounds(L);
      const s = Math.max(1e-6, Math.min((cw - 2 * PAD) / (bx1 - bx0), (ch - 2 * PAD) / (by1 - by0)));
      ed.view = { s, ox: (cw - (bx1 - bx0) * s) / 2 - bx0 * s, oy: (ch - (by1 - by0) * s) / 2 - by0 * s };
    }
    const toImg = (e) => { const r = canvas.getBoundingClientRect(), v = ed.view; return [(e.clientX - r.left - v.ox) / v.s, (e.clientY - r.top - v.oy) / v.s]; };
    const toScr = (p) => [ed.view.ox + p[0] * ed.view.s, ed.view.oy + p[1] * ed.view.s];
    const clampImg = (p) => [U.clamp(p[0], 0, ed.iw), U.clamp(p[1], 0, ed.ih)];

    function corners(R) { return [[R.x, R.y], [R.x + R.w, R.y], [R.x + R.w, R.y + R.h], [R.x, R.y + R.h]]; }
    function hitCorner(R, e) {
      const r = canvas.getBoundingClientRect();
      const px = e.clientX - r.left, py = e.clientY - r.top;
      const cs = corners(R);
      for (let i = 0; i < 4; i++) { const [sx, sy] = toScr(cs[i]); if (Math.abs(px - sx) <= HIT && Math.abs(py - sy) <= HIT) return i; }
      return -1;
    }

    function redraw() {
      const dpr = window.devicePixelRatio || 1;
      const cw = canvas.clientWidth, ch = canvas.clientHeight;
      if (!cw || !ch) return;
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) { canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr); }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!ed.src) return;
      const L = hooks.layout();
      fit(L);
      const v = ed.view, R = windowRect(ed.iw, ed.ih, L);
      const px = 1 / v.s; // one screen pixel in image px
      ctx.setTransform(dpr * v.s, 0, 0, dpr * v.s, dpr * v.ox, dpr * v.oy);
      if (L.fit === 'contain') { ctx.fillStyle = L.bg || '#ffffff'; ctx.fillRect(R.x, R.y, R.w, R.h); }
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(ed.src, 0, 0, ed.iw, ed.ih);
      const big = [-ed.iw * 4, -ed.ih * 4, ed.iw * 9, ed.ih * 9];
      if (ed.tool === 'move') {
        const frame = new Path2D();
        frame.addPath(new Path2D(PPN.frames.pathD(L.frame.shape, L.W, L.H, L.frame.opt)), new DOMMatrix().translate(R.x, R.y).scale(R.w / L.W, R.h / L.H));
        const dim = new Path2D(); dim.rect(big[0], big[1], big[2], big[3]); dim.addPath(frame);
        ctx.fillStyle = 'rgba(20,15,10,0.62)'; ctx.fill(dim, 'evenodd');
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 4 * px; ctx.stroke(frame);
        ctx.strokeStyle = '#c2410c'; ctx.lineWidth = 2 * px; ctx.stroke(frame);
        ctx.setLineDash([6 * px, 5 * px]); ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.2 * px;
        ctx.strokeRect(R.x, R.y, R.w, R.h); ctx.setLineDash([]);
        for (const [x, y] of corners(R)) {
          ctx.fillStyle = '#ffffff'; ctx.fillRect(x - HANDLE * px, y - HANDLE * px, 2 * HANDLE * px, 2 * HANDLE * px);
          ctx.strokeStyle = '#c2410c'; ctx.lineWidth = 2 * px; ctx.strokeRect(x - HANDLE * px, y - HANDLE * px, 2 * HANDLE * px, 2 * HANDLE * px);
        }
      } else {
        ctx.fillStyle = 'rgba(20,15,10,0.25)'; ctx.fillRect(0, 0, ed.iw, ed.ih);
        const d = ed.draw;
        if (d && d.pts.length) {
          const pts = d.pts.concat(ed.tool === 'poly' && ed.hover ? [ed.hover] : []);
          const p = new Path2D(); p.moveTo(pts[0][0], pts[0][1]);
          for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
          if (ed.tool === 'free' || pts.length > 2) { const f = new Path2D(p); f.closePath(); ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fill(f); }
          ctx.lineJoin = ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 4 * px; ctx.stroke(p);
          ctx.strokeStyle = '#c2410c'; ctx.lineWidth = 2 * px; ctx.stroke(p);
          if (ed.tool === 'poly') {
            d.pts.forEach((q, i) => {
              const r = (i === 0 && d.pts.length >= 3 ? 7 : 4) * px;
              ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, 2 * Math.PI);
              ctx.fillStyle = i === 0 ? '#c2410c' : '#ffffff'; ctx.fill();
              ctx.strokeStyle = i === 0 ? '#ffffff' : '#c2410c'; ctx.lineWidth = 1.5 * px; ctx.stroke();
            });
          }
        }
      }
    }

    function setTool(t) {
      ed.tool = t === 'free' || t === 'poly' ? t : 'move';
      ed.draw = null; ed.hover = null; ed.drag = null;
      canvas.style.cursor = ed.tool === 'move' ? 'move' : 'crosshair';
      redraw(); hooks.onState();
    }
    function finish() {
      const d = ed.draw;
      ed.draw = null; ed.hover = null;
      if (!d || d.pts.length < 3) { redraw(); hooks.onState(); if (d && d.pts.length) hooks.onError('crop.tooSmall'); return; }
      const res = shapeFromOutline(d.pts, ed.iw, ed.ih);
      if (res.error) { redraw(); hooks.onState(); hooks.onError(res.error); return; }
      ed.tool = 'move'; canvas.style.cursor = 'move';
      hooks.onShape(res);
      redraw(); hooks.onState();
    }
    function cancel() { ed.draw = null; ed.hover = null; redraw(); hooks.onState(); }
    function undoPoint() { if (ed.draw && ed.draw.pts.length) { ed.draw.pts.pop(); if (!ed.draw.pts.length) ed.draw = null; redraw(); hooks.onState(); } }

    // window changes (move tool)
    function applyWindow(x, y, w, final) {
      const L = hooks.layout(), R = windowRect(ed.iw, ed.ih, L);
      hooks.onMove(toSettings(ed.iw, ed.ih, R.cw0, R.A, x, y, w), final);
      redraw();
    }
    function zoomWindow(f, at, final) {
      const L = hooks.layout(), R = windowRect(ed.iw, ed.ih, L);
      const w = U.clamp(R.w * f, R.cw0 / ZMAX, R.cw0), k = w / R.w;
      const p = at || [R.x + R.w / 2, R.y + R.h / 2];
      applyWindow(p[0] - (p[0] - R.x) * k, p[1] - (p[1] - R.y) * k, w, final);
    }

    canvas.addEventListener('pointerdown', (e) => {
      if (!ed.src || e.button > 0) return;
      canvas.focus({ preventScroll: true });
      e.preventDefault();
      ed.pointers.set(e.pointerId, [e.clientX, e.clientY]);
      try { canvas.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
      const p = toImg(e);
      if (ed.tool === 'free') { ed.draw = { pts: [clampImg(p)] }; hooks.onState(); redraw(); return; }
      if (ed.tool === 'poly') {
        const q = clampImg(p);
        if (!ed.draw) ed.draw = { pts: [] };
        const pts = ed.draw.pts;
        // double click / double tap closes the outline (does not rely on the dblclick event, which touch screens lack)
        const now = performance.now(), prev = ed.lastTap;
        ed.lastTap = { t: now, x: e.clientX, y: e.clientY };
        if (prev && pts.length >= 3 && now - prev.t < 350 && Math.hypot(prev.x - e.clientX, prev.y - e.clientY) < 10) { finish(); return; }
        if (pts.length >= 3) { const [fx, fy] = toScr(pts[0]), [sx, sy] = toScr(q); if (Math.hypot(fx - sx, fy - sy) <= HIT) { finish(); return; } }
        const last = pts[pts.length - 1];
        if (!last || Math.hypot(last[0] - q[0], last[1] - q[1]) * ed.view.s > MIN_STEP) pts.push(q);
        hooks.onState(); redraw(); return;
      }
      const L = hooks.layout(), R = windowRect(ed.iw, ed.ih, L);
      if (ed.pointers.size === 2) {
        const [a, b] = [...ed.pointers.values()];
        ed.drag = { pinch: true, d0: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, R };
        return;
      }
      const c = hitCorner(R, e);
      if (c >= 0) {
        const cs = corners(R);
        ed.drag = { corner: c, anchor: cs[(c + 2) % 4], R, left: c === 0 || c === 3, top: c === 0 || c === 1 };
      } else ed.drag = { move: true, p0: p, R };
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!ed.src) return;
      if (ed.pointers.has(e.pointerId)) ed.pointers.set(e.pointerId, [e.clientX, e.clientY]);
      const p = toImg(e);
      if (ed.tool === 'free') {
        if (!ed.draw || !ed.pointers.has(e.pointerId)) return;
        const q = clampImg(p), last = ed.draw.pts[ed.draw.pts.length - 1];
        if (Math.hypot(last[0] - q[0], last[1] - q[1]) * ed.view.s >= MIN_STEP) { ed.draw.pts.push(q); redraw(); }
        return;
      }
      if (ed.tool === 'poly') { if (ed.draw) { ed.hover = clampImg(p); redraw(); } return; }
      const d = ed.drag;
      if (!d) { const L = hooks.layout(); const c = hitCorner(windowRect(ed.iw, ed.ih, L), e); canvas.style.cursor = c < 0 ? 'move' : c % 2 === 0 ? 'nwse-resize' : 'nesw-resize'; return; }
      if (d.pinch) {
        if (ed.pointers.size < 2) return;
        const [a, b] = [...ed.pointers.values()];
        const f = d.d0 / (Math.hypot(a[0] - b[0], a[1] - b[1]) || 1);
        const w = U.clamp(d.R.w * f, d.R.cw0 / ZMAX, d.R.cw0);
        applyWindow(d.R.x + (d.R.w - w) / 2, d.R.y + (d.R.h - w / d.R.A) / 2, w, false);
        return;
      }
      if (d.move) { applyWindow(d.R.x + (p[0] - d.p0[0]), d.R.y + (p[1] - d.p0[1]), d.R.w, false); return; }
      // corner: keep the opposite corner fixed and the artwork proportion
      const A = d.R.A, ax = d.anchor[0], ay = d.anchor[1];
      let w = Math.max(Math.abs(p[0] - ax), Math.abs(p[1] - ay) * A);
      if (hooks.layout().fit !== 'contain') w = Math.min(w, d.left ? ax : ed.iw - ax, (d.top ? ay : ed.ih - ay) * A);
      w = U.clamp(w, d.R.cw0 / ZMAX, d.R.cw0);
      applyWindow(d.left ? ax - w : ax, d.top ? ay - w / A : ay, w, false);
    });
    const release = (e) => {
      const had = ed.pointers.delete(e.pointerId);
      if (!had) return;
      if (ed.tool === 'free') { if (ed.draw) finish(); return; }
      if (ed.tool === 'move' && ed.drag) {
        if (ed.drag.pinch && ed.pointers.size) { const L = hooks.layout(); ed.drag = { move: true, p0: toImg({ clientX: [...ed.pointers.values()][0][0], clientY: [...ed.pointers.values()][0][1] }), R: windowRect(ed.iw, ed.ih, L) }; return; }
        ed.drag = null;
        const L = hooks.layout();
        hooks.onMove({ zoom: L.zoom, panX: L.panX, panY: L.panY }, true);
      }
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('pointerleave', () => { if (ed.tool === 'poly' && ed.hover) { ed.hover = null; redraw(); } });
    canvas.addEventListener('dblclick', (e) => { if (ed.tool === 'poly' && ed.draw) { e.preventDefault(); finish(); } });
    let wheelTimer = 0;
    canvas.addEventListener('wheel', (e) => {
      if (!ed.src || ed.tool !== 'move') return;
      e.preventDefault();
      zoomWindow(e.deltaY < 0 ? 1 / 1.08 : 1.08, toImg(e), false);
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => { const L = hooks.layout(); hooks.onMove({ zoom: L.zoom, panX: L.panX, panY: L.panY }, true); }, 250);
    }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
      if (!ed.src) return;
      if (ed.tool === 'poly' && ed.draw) {
        if (e.key === 'Enter') { e.preventDefault(); finish(); return; }
        if (e.key === 'Backspace') { e.preventDefault(); undoPoint(); return; }
      }
      if (ed.tool !== 'move') { if (e.key === 'Escape') { e.preventDefault(); cancel(); } return; }
      const L = hooks.layout(), R = windowRect(ed.iw, ed.ih, L), st = R.w * (e.shiftKey ? 0.1 : 0.02);
      const mv = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
      if (mv) { e.preventDefault(); applyWindow(R.x + mv[0], R.y + mv[1], R.w, true); return; }
      if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomWindow(1 / 1.1, null, true); }
      if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomWindow(1.1, null, true); }
    });

    return {
      setImage(src, iw, ih) { ed.src = src; ed.iw = iw; ed.ih = ih; ed.draw = null; redraw(); hooks.onState(); },
      setTool, redraw, finish, cancel, undoPoint,
      get tool() { return ed.tool; },
      get drawing() { return ed.draw ? ed.draw.pts.length : 0; },
    };
  }

  PPN.crop = { create, windowRect, toSettings, shapeFromOutline, simplify, selfCrosses, ZMAX };
})(window.PPN = window.PPN || {});
