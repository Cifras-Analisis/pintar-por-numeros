/*
 * util.js — small shared helpers for "Pintar por números / Paint by numbers".
 * Original code for this project (MIT License, see LICENSE).
 */
(function (PPN) {
  'use strict';
  const U = PPN.util = {};

  U.UNIT_MM = { mm: 1, cm: 10, m: 1000, in: 25.4 };
  U.toMm = (v, unit) => v * (U.UNIT_MM[unit] || 1);
  U.fromMm = (mm, unit) => mm / (U.UNIT_MM[unit] || 1);

  U.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  U.isNum = (v) => typeof v === 'number' && isFinite(v);

  /** Compact number for SVG output (max 3 decimals, no trailing zeros). */
  U.n = (v) => {
    const r = Math.round(v * 1000) / 1000;
    return Object.is(r, -0) ? '0' : String(r);
  };

  U.hex = (rgb) => '#' + rgb.slice(0, 3).map((v) => Math.round(U.clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
  U.parseHex = (s) => {
    if (typeof s !== 'string') return null;
    const m = /^\s*#?([0-9a-f]{3}|[0-9a-f]{6})\s*$/i.exec(s);
    if (!m) return null;
    let h = m[1];
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  };

  U.escXml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  U.csvCell = (s) => {
    const t = String(s);
    return /[",;\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
  };

  /** Relative luminance (sRGB), used to pick readable text colours. */
  U.luminance = (rgb) => {
    const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
  };

  U.lab = (rgb) => window.PBN.rgb2lab(rgb);
  U.labDist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

  /** Deterministic PRNG (mulberry32) for this project's own code. */
  U.rng = (seed) => {
    let a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  U.delay = (ms) => new Promise((r) => setTimeout(r, ms));

  U.CancelToken = class { constructor() { this.cancelled = false; } };
  U.check = (token) => { if (token && token.cancelled) { const e = new Error('cancelled'); e.cancelled = true; throw e; } };

  // ---------- geometry ----------
  U.polyArea = (pts) => {
    let a = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
    return Math.abs(a / 2);
  };
  U.polyCentroid = (pts) => {
    let a = 0, cx = 0, cy = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const f = pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
      a += f; cx += (pts[j][0] + pts[i][0]) * f; cy += (pts[j][1] + pts[i][1]) * f;
    }
    if (Math.abs(a) < 1e-12) {
      let sx = 0, sy = 0; for (const p of pts) { sx += p[0]; sy += p[1]; }
      return [sx / pts.length, sy / pts.length];
    }
    return [cx / (3 * a), cy / (3 * a)];
  };
  U.pointInPoly = (x, y, pts) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  U.bbox = (pts) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[0] > x1) x1 = p[0]; if (p[1] > y1) y1 = p[1]; }
    return [x0, y0, x1, y1];
  };
  /** Sutherland–Hodgman: clip polygon `subject` by a CONVEX polygon `clip` (both arrays of [x,y]). */
  U.clipConvex = (subject, clip) => {
    let out = subject;
    const n = clip.length;
    // orientation of clip polygon
    let s = 0; for (let i = 0, j = n - 1; i < n; j = i++) s += (clip[j][0] * clip[i][1] - clip[i][0] * clip[j][1]);
    const sign = s >= 0 ? 1 : -1;
    for (let i = 0; i < n && out.length; i++) {
      const a = clip[i], b = clip[(i + 1) % n];
      const inside = (p) => sign * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) >= -1e-9;
      const inter = (p, q) => {
        const x1 = p[0], y1 = p[1], x2 = q[0], y2 = q[1], x3 = a[0], y3 = a[1], x4 = b[0], y4 = b[1];
        const d = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
        if (Math.abs(d) < 1e-15) return q;
        const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / d;
        return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)];
      };
      const input = out; out = [];
      for (let k = 0; k < input.length; k++) {
        const cur = input[k], prev = input[(k + input.length - 1) % input.length];
        const ci = inside(cur), pi = inside(prev);
        if (ci) { if (!pi) out.push(inter(prev, cur)); out.push(cur); } else if (pi) out.push(inter(prev, cur));
      }
    }
    return out;
  };

  /** Join line segments [[x1,y1,x2,y2],...] into polylines to keep SVG files compact. */
  U.chainSegments = (segs, key) => {
    const k = key || ((x, y) => Math.round(x * 1000) + ',' + Math.round(y * 1000));
    const byPt = new Map();
    const used = new Uint8Array(segs.length);
    const add = (p, i) => { let l = byPt.get(p); if (!l) byPt.set(p, l = []); l.push(i); };
    for (let i = 0; i < segs.length; i++) { const s = segs[i]; add(k(s[0], s[1]), i); add(k(s[2], s[3]), i); }
    const lines = [];
    const next = (pkey) => { const l = byPt.get(pkey); if (!l) return -1; for (const i of l) if (!used[i]) return i; return -1; };
    for (let i = 0; i < segs.length; i++) {
      if (used[i]) continue;
      used[i] = 1;
      const s = segs[i];
      const line = [[s[0], s[1]], [s[2], s[3]]];
      // extend forward
      for (;;) {
        const end = line[line.length - 1]; const j = next(k(end[0], end[1])); if (j < 0) break; used[j] = 1;
        const t = segs[j];
        if (k(t[0], t[1]) === k(end[0], end[1])) line.push([t[2], t[3]]); else line.push([t[0], t[1]]);
      }
      // extend backward
      for (;;) {
        const st = line[0]; const j = next(k(st[0], st[1])); if (j < 0) break; used[j] = 1;
        const t = segs[j];
        if (k(t[0], t[1]) === k(st[0], st[1])) line.unshift([t[2], t[3]]); else line.unshift([t[0], t[1]]);
      }
      lines.push(line);
    }
    return lines;
  };

  U.polylineD = (pts, close) => {
    let d = 'M' + U.n(pts[0][0]) + ' ' + U.n(pts[0][1]);
    for (let i = 1; i < pts.length; i++) d += 'L' + U.n(pts[i][0]) + ' ' + U.n(pts[i][1]);
    return close ? d + 'Z' : d;
  };

  // ---------- browser helpers ----------
  /**
   * Inside the Android app (android/ in the repository) the page runs in a WebView with no network access. The app
   * adds a small bridge, window.PPNAndroid, to save files with Android's "Save" window and to print; nothing else.
   */
  U.androidApp = () => !!(window.PPNAndroid && typeof window.PPNAndroid.begin === 'function');
  const blobToBase64 = (blob) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => { const s = String(r.result); resolve(s.slice(s.indexOf(',') + 1)); };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
  async function androidSave(blob, filename) {
    const A = window.PPNAndroid;
    const id = A.begin(String(filename), blob.type || 'application/octet-stream');
    if (!id) throw new Error('save');
    const CHUNK = 3 * 256 * 1024; // a multiple of 3 bytes, so every piece is whole base64
    for (let o = 0; o < blob.size; o += CHUNK) {
      if (!A.chunk(id, await blobToBase64(blob.slice(o, o + CHUNK)))) throw new Error('save');
    }
    A.finish(id);
  }
  U.download = (blob, filename) => {
    if (U.androidApp()) {
      androidSave(blob, filename).catch((e) => {
        console.error(e);
        window.dispatchEvent(new CustomEvent('ppn-android-saved', { detail: { ok: false, error: true, name: filename } }));
      });
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  /**
   * Opens the print dialog. In the Android app it opens the phone's print service instead (window.print does nothing
   * in a WebView); the app sends 'afterprint' when that dialog closes. size: optional { w, h } of the first page in mm,
   * used there to preselect the paper.
   */
  let nativePrint = false;
  U.print = (size) => {
    if (U.androidApp() && typeof window.PPNAndroid.print === 'function') {
      nativePrint = true;
      window.PPNAndroid.print(document.title, size ? +size.w || 0 : 0, size ? +size.h || 0 : 0);
    } else window.print();
  };
  // The WebView sends its own 'afterprint' as soon as it has drawn the pages once, while Android's print window is
  // still open (and may draw them again for another paper size): keep the print layout until that window closes.
  window.addEventListener('afterprint', (e) => { if (nativePrint) e.stopImmediatePropagation(); }, true);
  window.addEventListener('ppn-android-printed', () => { nativePrint = false; window.dispatchEvent(new Event('afterprint')); });
  U.el = (tag, attrs, ...children) => {
    const e = document.createElement(tag);
    if (attrs) for (const k of Object.keys(attrs)) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'text') e.textContent = v;
      else if (k === 'class') e.className = v;
      else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children) if (c != null) e.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return e;
  };
  U.storeGet = (k) => { try { return window.localStorage.getItem(k); } catch (e) { return null; } };
  U.storeSet = (k, v) => { try { window.localStorage.setItem(k, v); } catch (e) { /* storage unavailable */ } };
  U.storeClear = () => { try { Object.keys(window.localStorage).filter((k) => k.startsWith('ppn.')).forEach((k) => window.localStorage.removeItem(k)); } catch (e) { /* ignore */ } };
})(window.PPN = window.PPN || {});
