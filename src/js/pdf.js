/*
 * pdf.js — writes vector PDF files at true size from the app's own SVG (1 SVG unit = 1 mm).
 * Handles what render.js produces: <g> (inherited fill / stroke / font attributes, clip-path), <path> (every SVG path
 * command, arcs converted to Bézier curves), <circle>, <ellipse>, <rect> (with rounded corners), <line>,
 * <polyline>/<polygon> and <text>, plus the pencil-stroke patterns (a flat colour under a repeating white grain).
 * No external library and no network: the file is assembled in memory; page contents are compressed with the
 * browser's built-in CompressionStream when available.
 * Original code for this project (MIT License, see LICENSE).
 * References: ISO 32000-1 (PDF 1.7) for the file structure; SVG 1.1, appendix F.6.5, for the endpoint-to-centre
 * arc conversion. Text uses the standard Helvetica fonts (not embedded, WinAnsi encoding); widths are measured
 * with the metric-compatible Arial on a canvas.
 */
(function (PPN) {
  'use strict';
  const MM = 72 / 25.4;     // points per millimetre
  const MAX_PT = 14400;     // largest page side allowed without /UserUnit (200 inches = 5.08 m)
  const SKIP = new Set(['defs', 'title', 'desc', 'metadata', 'clipPath', 'mask', 'style', 'script', 'foreignObject', 'symbol', 'pattern', 'linearGradient', 'radialGradient']);

  const num = (v) => { if (!isFinite(v)) return '0'; const r = Math.round(v * 1000) / 1000; return String(r === 0 ? 0 : r); };
  const num6 = (v) => String(Math.round(v * 1e6) / 1e6);

  // ------------------------------------------------------------------ colours
  const NAMED = { black: [0, 0, 0], white: [255, 255, 255], red: [255, 0, 0], green: [0, 128, 0], blue: [0, 0, 255], gray: [128, 128, 128], grey: [128, 128, 128] };
  function color(v) {
    if (v == null) return undefined;
    v = String(v).trim().toLowerCase();
    if (v === 'none' || v === 'transparent') return null;
    let m = /^#([0-9a-f]{6})$/.exec(v);
    if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)];
    m = /^#([0-9a-f]{3})$/.exec(v);
    if (m) return [...m[1]].map((c) => parseInt(c + c, 16));
    m = /^rgb\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*\)$/.exec(v);
    if (m) return [+m[1], +m[2], +m[3]];
    return NAMED[v] || undefined;
  }
  const rgbOp = (c) => c.map((x) => String(Math.round((x / 255) * 10000) / 10000)).join(' ');

  // ------------------------------------------------------------------ geometry
  /** SVG arc (endpoint form) to cubic Béziers, one per quarter turn at most. */
  function arcToCubics(x1, y1, rx, ry, phiDeg, fa, fs, x2, y2) {
    if (x1 === x2 && y1 === y2) return [];
    rx = Math.abs(rx); ry = Math.abs(ry);
    if (!rx || !ry) return [['l', x2, y2]];
    const phi = (phiDeg * Math.PI) / 180, cos = Math.cos(phi), sin = Math.sin(phi);
    const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
    const x1p = cos * dx + sin * dy, y1p = -sin * dx + cos * dy;
    const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
    if (lam > 1) { const s = Math.sqrt(lam); rx *= s; ry *= s; }
    const rx2 = rx * rx, ry2 = ry * ry;
    const den = rx2 * y1p * y1p + ry2 * x1p * x1p;
    let coef = den ? Math.sqrt(Math.max(0, (rx2 * ry2 - den) / den)) : 0;
    if (fa === fs) coef = -coef;
    const cxp = (coef * rx * y1p) / ry, cyp = (-coef * ry * x1p) / rx;
    const cx = cos * cxp - sin * cyp + (x1 + x2) / 2, cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
    const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    const ux = (x1p - cxp) / rx, uy = (y1p - cyp) / ry, vx = (-x1p - cxp) / rx, vy = (-y1p - cyp) / ry;
    const t1 = ang(1, 0, ux, uy);
    let dt = ang(ux, uy, vx, vy);
    if (!fs && dt > 0) dt -= 2 * Math.PI; else if (fs && dt < 0) dt += 2 * Math.PI;
    const segs = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9));
    const delta = dt / segs, k = (4 / 3) * Math.tan(delta / 4);
    const pt = (t) => [cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos];
    const der = (t) => [-rx * Math.sin(t) * cos - ry * Math.cos(t) * sin, -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos];
    const out = [];
    let a = t1;
    for (let s = 0; s < segs; s++) {
      const b = a + delta, p0 = pt(a), p3 = pt(b), d0 = der(a), d3 = der(b);
      out.push(['c', p0[0] + k * d0[0], p0[1] + k * d0[1], p3[0] - k * d3[0], p3[1] - k * d3[1], p3[0], p3[1]]);
      a = b;
    }
    const last = out[out.length - 1]; last[5] = x2; last[6] = y2;
    return out;
  }

  /** Parses SVG path data (absolute and relative commands) into [['m',x,y] | ['l',x,y] | ['c',...6] | ['h']]. */
  function parsePath(d) {
    const toks = String(d).match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [];
    const out = [];
    let i = 0, cmd = null, x = 0, y = 0, sx = 0, sy = 0, lc = null, lq = null;
    const isCmd = (t) => /^[A-Za-z]$/.test(t);
    const nx = () => parseFloat(toks[i++]);
    while (i < toks.length) {
      if (isCmd(toks[i])) cmd = toks[i++];
      else if (!cmd) break;
      const rel = cmd !== cmd.toUpperCase(), C = cmd.toUpperCase();
      if (C === 'Z') { out.push(['h']); x = sx; y = sy; lc = lq = null; cmd = null; continue; }
      if (i >= toks.length || isCmd(toks[i])) continue; // command without numbers
      const ox = rel ? x : 0, oy = rel ? y : 0;
      let c = null, q = null;
      switch (C) {
        case 'M': x = sx = nx() + ox; y = sy = nx() + oy; out.push(['m', x, y]); cmd = rel ? 'l' : 'L'; break;
        case 'L': x = nx() + ox; y = nx() + oy; out.push(['l', x, y]); break;
        case 'H': x = nx() + ox; out.push(['l', x, y]); break;
        case 'V': y = nx() + oy; out.push(['l', x, y]); break;
        case 'C': { const a = nx() + ox, b = nx() + oy, e = nx() + ox, f = nx() + oy; x = nx() + ox; y = nx() + oy; out.push(['c', a, b, e, f, x, y]); c = [e, f]; break; }
        case 'S': { const a = lc ? 2 * x - lc[0] : x, b = lc ? 2 * y - lc[1] : y, e = nx() + ox, f = nx() + oy; x = nx() + ox; y = nx() + oy; out.push(['c', a, b, e, f, x, y]); c = [e, f]; break; }
        case 'Q': case 'T': {
          const qx = C === 'Q' ? nx() + ox : lq ? 2 * x - lq[0] : x, qy = C === 'Q' ? nx() + oy : lq ? 2 * y - lq[1] : y;
          const ex = nx() + ox, ey = nx() + oy;
          out.push(['c', x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey]);
          x = ex; y = ey; q = [qx, qy]; break;
        }
        case 'A': {
          const rx = nx(), ry = nx(), rot = nx(), fa = nx() ? 1 : 0, fs = nx() ? 1 : 0, ex = nx() + ox, ey = nx() + oy;
          out.push(...arcToCubics(x, y, rx, ry, rot, fa, fs, ex, ey)); x = ex; y = ey; break;
        }
        default: i = toks.length;
      }
      lc = c; lq = q;
      if (!isFinite(x) || !isFinite(y)) return out.filter((o) => o.every((v, j) => j === 0 || isFinite(v)));
    }
    return out;
  }
  function circleOps(cx, cy, rx, ry) {
    const kx = 0.5522847498 * rx, ky = 0.5522847498 * ry;
    return [['m', cx + rx, cy], ['c', cx + rx, cy + ky, cx + kx, cy + ry, cx, cy + ry], ['c', cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy],
      ['c', cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry], ['c', cx + kx, cy - ry, cx + rx, cy - ky, cx + rx, cy], ['h']];
  }
  function rectOps(x, y, w, h, rx, ry) {
    if (w <= 0 || h <= 0) return [];
    rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
    if (!(rx > 0 && ry > 0)) return [['m', x, y], ['l', x + w, y], ['l', x + w, y + h], ['l', x, y + h], ['h']];
    const kx = 0.5522847498 * rx, ky = 0.5522847498 * ry;
    return [['m', x + rx, y], ['l', x + w - rx, y], ['c', x + w - rx + kx, y, x + w, y + ry - ky, x + w, y + ry], ['l', x + w, y + h - ry],
      ['c', x + w, y + h - ry + ky, x + w - rx + kx, y + h, x + w - rx, y + h], ['l', x + rx, y + h],
      ['c', x + rx - kx, y + h, x, y + h - ry + ky, x, y + h - ry], ['l', x, y + ry], ['c', x, y + ry - ky, x + rx - kx, y, x + rx, y], ['h']];
  }
  function opsToStr(ops) {
    const s = [];
    for (const o of ops) {
      if (o[0] === 'h') s.push('h');
      else if (o[0] === 'c') s.push(`${num(o[1])} ${num(o[2])} ${num(o[3])} ${num(o[4])} ${num(o[5])} ${num(o[6])} c`);
      else s.push(`${num(o[1])} ${num(o[2])} ${o[0]}`);
    }
    return s.join(' ');
  }

  // ------------------------------------------------------------------ text
  let measureCtx = null;
  function textWidth(str, bold) {
    if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
    measureCtx.font = `${bold ? 'bold ' : ''}100px Arial, Helvetica, sans-serif`;
    return measureCtx.measureText(str).width / 100;
  }
  const WIN = { 0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a,
    0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
    0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f };
  /** PDF literal string in WinAnsi encoding, written in pure ASCII (octal escapes). */
  function pdfStr(str) {
    let s = '(';
    for (const ch of String(str)) {
      const cp = ch.codePointAt(0);
      let b = cp < 0x80 || (cp >= 0xa0 && cp <= 0xff) ? cp : WIN[cp] || 0x3f;
      if (b < 0x20) b = 0x20;
      if (b === 0x28 || b === 0x29 || b === 0x5c) s += '\\' + String.fromCharCode(b);
      else if (b < 0x80) s += String.fromCharCode(b);
      else s += '\\' + b.toString(8).padStart(3, '0');
    }
    return s + ')';
  }

  // ------------------------------------------------------------------ drawing
  const JOIN = { miter: 0, round: 1, bevel: 2 }, CAP = { butt: 0, round: 1, square: 2 };
  function emitter() {
    const out = [], stack = [];
    let gs = {};
    const set = (key, val, op) => { if (gs[key] !== val) { out.push(op); gs[key] = val; } };
    return {
      out,
      raw: (s) => out.push(s),
      save() { out.push('q'); stack.push(Object.assign({}, gs)); },
      grains: new Map(),
      restore() { out.push('Q'); gs = stack.pop() || {}; },
      fill(c) { const v = rgbOp(c); set('f', v, `${v} rg`); },
      stroke(s) { const v = rgbOp(s.stroke); set('s', v, `${v} RG`); set('w', s.sw, `${num(s.sw)} w`); set('j', s.join, `${s.join} j`); set('J', s.cap, `${s.cap} J`); },
    };
  }
  const DEFAULT_STYLE = { fill: [0, 0, 0], stroke: null, sw: 1, join: 0, cap: 0, evenodd: false, fontSize: 16, bold: false, anchor: 'start' };
  function inherit(st, el, doc) {
    const s = Object.assign({}, st);
    const a = (k) => el.getAttribute(k);
    const f = color(a('fill')); if (f !== undefined) { s.fill = f; s.grain = null; }
    const url = /^url\(#([^)]+)\)$/.exec(a('fill') || '');
    const pat = url && doc.getElementById(url[1]);
    if (pat && pat.getAttribute('data-pencil')) {
      s.fill = color(pat.getAttribute('data-pencil'));
      s.grain = { level: +pat.getAttribute('data-grain'), size: parseFloat(pat.getAttribute('width')), angle: parseFloat((/rotate\(([-\d.]+)\)/.exec(pat.getAttribute('patternTransform')) || [0, 0])[1]) };
    }
    const k = color(a('stroke')); if (k !== undefined) s.stroke = k;
    if (a('stroke-width') != null && isFinite(parseFloat(a('stroke-width')))) s.sw = parseFloat(a('stroke-width'));
    if (a('stroke-linejoin') in JOIN) s.join = JOIN[a('stroke-linejoin')];
    if (a('stroke-linecap') in CAP) s.cap = CAP[a('stroke-linecap')];
    if (a('fill-rule')) s.evenodd = a('fill-rule') === 'evenodd';
    if (a('font-size') != null && isFinite(parseFloat(a('font-size')))) s.fontSize = parseFloat(a('font-size'));
    if (a('font-weight')) s.bold = a('font-weight') === 'bold' || parseInt(a('font-weight'), 10) >= 600;
    if (a('text-anchor')) s.anchor = a('text-anchor');
    return s;
  }
  const attrNum = (el, k, d) => { const v = parseFloat(el.getAttribute(k)); return isFinite(v) ? v : d; };
  function shapeOps(el) {
    switch (el.localName) {
      case 'path': return parsePath(el.getAttribute('d') || '');
      case 'circle': { const r = attrNum(el, 'r', 0); return r > 0 ? circleOps(attrNum(el, 'cx', 0), attrNum(el, 'cy', 0), r, r) : []; }
      case 'ellipse': { const rx = attrNum(el, 'rx', 0), ry = attrNum(el, 'ry', 0); return rx > 0 && ry > 0 ? circleOps(attrNum(el, 'cx', 0), attrNum(el, 'cy', 0), rx, ry) : []; }
      case 'rect': {
        let rx = attrNum(el, 'rx', NaN), ry = attrNum(el, 'ry', NaN);
        if (!isFinite(rx)) rx = isFinite(ry) ? ry : 0; if (!isFinite(ry)) ry = rx;
        return rectOps(attrNum(el, 'x', 0), attrNum(el, 'y', 0), attrNum(el, 'width', 0), attrNum(el, 'height', 0), rx, ry);
      }
      case 'line': return [['m', attrNum(el, 'x1', 0), attrNum(el, 'y1', 0)], ['l', attrNum(el, 'x2', 0), attrNum(el, 'y2', 0)]];
      case 'polyline': case 'polygon': {
        const v = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number).filter(isFinite);
        const ops = [];
        for (let i = 0; i + 1 < v.length; i += 2) ops.push([i ? 'l' : 'm', v[i], v[i + 1]]);
        if (el.localName === 'polygon' && ops.length) ops.push(['h']);
        return ops;
      }
      default: return [];
    }
  }
  function paint(ops, s, E, isLine) {
    if (!ops.length) return;
    const doFill = !isLine && s.fill, doStroke = s.stroke && s.sw > 0;
    if (!doFill && !doStroke) return;
    if (doFill) E.fill(s.fill);
    if (doStroke) E.stroke(s);
    const op = doFill && doStroke ? (s.evenodd ? 'B*' : 'B') : doFill ? (s.evenodd ? 'f*' : 'f') : 'S';
    E.raw(opsToStr(ops) + ' ' + op);
    if (doFill && s.grain) {
      const name = `G${s.grain.level}a${Math.round(s.grain.angle + 360)}`;
      E.grains.set(name, s.grain);
      E.save(); E.raw(`/Pattern cs /${name} scn ${opsToStr(ops)} ${s.evenodd ? 'f*' : 'f'}`); E.restore();
    }
  }
  function clipFor(el, doc) {
    const m = /url\(\s*#([^)\s]+)\s*\)/.exec(el.getAttribute('clip-path') || '');
    if (!m) return null;
    const cp = doc.getElementById(m[1]) || [...doc.getElementsByTagName('clipPath')].find((c) => c.getAttribute('id') === m[1]);
    if (!cp) return null;
    const ops = [];
    let evenodd = false;
    for (const ch of cp.children) { ops.push(...shapeOps(ch)); if (ch.getAttribute('clip-rule') === 'evenodd') evenodd = true; }
    return ops.length ? { ops, evenodd } : null;
  }
  function text(el, s, E) {
    const str = el.textContent.replace(/\s+/g, ' ').trim();
    if (!str || !s.fill) return;
    const size = s.fontSize, x0 = attrNum(el, 'x', 0), y = attrNum(el, 'y', 0);
    const w = textWidth(str, s.bold) * size;
    const x = s.anchor === 'middle' ? x0 - w / 2 : s.anchor === 'end' ? x0 - w : x0;
    E.fill(s.fill);
    // the page is flipped (SVG y grows downwards): the text matrix flips the glyphs back upright
    E.raw(`BT /${s.bold ? 'F2' : 'F1'} ${num(size)} Tf 1 0 0 -1 ${num(x)} ${num(y)} Tm ${pdfStr(str)} Tj ET`);
  }
  function walk(parent, st, E, doc) {
    for (const el of parent.children) {
      const tag = el.localName;
      if (SKIP.has(tag) || el.getAttribute('display') === 'none' || el.getAttribute('visibility') === 'hidden') continue;
      const s = inherit(st, el, doc);
      const clip = clipFor(el, doc);
      if (clip) { E.save(); E.raw(opsToStr(clip.ops) + (clip.evenodd ? ' W* n' : ' W n')); }
      if (tag === 'g' || tag === 'a' || tag === 'svg') walk(el, s, E, doc);
      else if (tag === 'text') text(el, s, E);
      else paint(shapeOps(el), s, E, tag === 'line' || tag === 'polyline');
      if (clip) E.restore();
    }
  }
  function lengthMm(v) {
    const m = /^\s*([-+]?[\d.]+(?:e[-+]?\d+)?)\s*(mm|cm|in|pt|px|m)?\s*$/i.exec(v || '');
    if (!m) return NaN;
    const k = { mm: 1, cm: 10, m: 1000, in: 25.4, pt: 25.4 / 72, px: 25.4 / 96 }[(m[2] || 'px').toLowerCase()];
    return parseFloat(m[1]) * k;
  }

  /** One page from an SVG string: { w, h (page units), unit (/UserUnit), content } */
  function page(svgText) {
    const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
    const root = doc.documentElement;
    if (!root || root.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) throw new Error('svg');
    const vb = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    let wmm = lengthMm(root.getAttribute('width')), hmm = lengthMm(root.getAttribute('height'));
    const hasVb = vb.length === 4 && vb.every(isFinite) && vb[2] > 0 && vb[3] > 0;
    if (!(wmm > 0)) wmm = hasVb ? vb[2] : 210;
    if (!(hmm > 0)) hmm = hasVb ? vb[3] : 297;
    const [vx, vy, vw] = hasVb ? vb : [0, 0, wmm];
    const wpt = wmm * MM, hpt = hmm * MM;
    const big = Math.max(wpt, hpt);
    const unit = big > MAX_PT ? Math.ceil((big / MAX_PT) * 100) / 100 : 1;
    const k = ((wmm / vw) * MM) / unit, H = hpt / unit;
    const E = emitter();
    E.raw(`${num6(k)} 0 0 ${num6(-k)} ${num6(-vx * k)} ${num6(H + vy * k)} cm`);
    walk(root, DEFAULT_STYLE, E, doc);
    return { w: wpt / unit, h: H, unit, content: E.out.join('\n'), grains: E.grains, base: [k, -vx * k, H + vy * k] };
  }

  async function deflate(bytes) {
    if (typeof CompressionStream === 'undefined') return null;
    try {
      const reader = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate')).getReader();
      const parts = []; let len = 0;
      for (;;) { const { value, done } = await reader.read(); if (done) break; parts.push(value); len += value.length; }
      const out = new Uint8Array(len); let o = 0;
      for (const p of parts) { out.set(p, o); o += p.length; }
      return out;
    } catch (e) { return null; }
  }

  /**
   * Builds a PDF from SVG strings (one page each, at the size given by the SVG width / height).
   * opts: { title }. Returns a Blob (application/pdf).
   */
  async function fromSvgs(svgs, opts) {
    opts = opts || {};
    const enc = new TextEncoder();
    const pages = svgs.map(page);
    const chunks = [], offsets = [];
    let len = 0;
    const add = (d) => { const b = typeof d === 'string' ? enc.encode(d) : d; chunks.push(b); len += b.length; };
    const obj = (id, body) => { offsets[id] = len; add(`${id} 0 obj\n${body}\nendobj\n`); };
    add('%PDF-1.7\n'); add(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
    const ids = pages.map((_, i) => [6 + 2 * i, 7 + 2 * i]);
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, `<< /Type /Pages /Kids [${ids.map(([p]) => `${p} 0 R`).join(' ')}] /Count ${pages.length} >>`);
    obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    obj(5, `<< /Title ${pdfStr(opts.title || 'Paint by numbers')} /Producer (Pintar por numeros / Paint by numbers) >>`);
    let next = 6 + 2 * pages.length;
    const stream = async (id, dict, raw) => {
      const packed = await deflate(raw), body = packed || raw;
      offsets[id] = len;
      add(`${id} 0 obj\n<< ${dict} /Length ${body.length}${packed ? ' /Filter /FlateDecode' : ''} >>\nstream\n`); add(body); add('\nendstream\nendobj\n');
    };
    // pencil grain: a white image whose transparency is the paper that shows, repeated as a tiling pattern
    const images = new Map();
    for (const p of pages) {
      p.patterns = [];
      for (const [name, g] of p.grains) {
        if (!images.has(g.level)) {
          const t = PPN.pencils.grain(g.level), mask = next++, img = next++;
          await stream(mask, `/Type /XObject /Subtype /Image /Width ${t.size} /Height ${t.size} /ColorSpace /DeviceGray /BitsPerComponent 8`, t.alpha);
          await stream(img, `/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /SMask ${mask} 0 R`, new Uint8Array([255]));
          images.set(g.level, img);
        }
        const id = next++, [k, tx, ty] = p.base, c = Math.cos((g.angle * Math.PI) / 180), q = Math.sin((g.angle * Math.PI) / 180);
        await stream(id, `/Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 ${num(g.size)} ${num(g.size)}] /XStep ${num(g.size)} /YStep ${num(g.size)} /Matrix [${[k * c, -k * q, -k * q, -k * c, tx, ty].map(num6).join(' ')}] /Resources << /XObject << /I ${images.get(g.level)} 0 R >> >>`,
          enc.encode(`${num(g.size)} 0 0 ${num(g.size)} 0 0 cm /I Do`));
        p.patterns.push(`/${name} ${id} 0 R`);
      }
    }
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i], [pid, cid] = ids[i];
      obj(pid, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(p.w)} ${num(p.h)}]${p.unit !== 1 ? ` /UserUnit ${p.unit}` : ''} /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${p.patterns.length ? ` /Pattern << ${p.patterns.join(' ')} >>` : ''} >> /Contents ${cid} 0 R >>`);
      await stream(cid, '', enc.encode(p.content));
    }
    const xref = len, size = next;
    let x = `xref\n0 ${size}\n0000000000 65535 f \n`;
    for (let i = 1; i < size; i++) x += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    add(x);
    add(`trailer\n<< /Size ${size} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(chunks, { type: 'application/pdf' });
  }

  PPN.pdf = { fromSvgs, parsePath, arcToCubics, MAX_MM: MAX_PT / MM };
})(window.PPN = window.PPN || {});
