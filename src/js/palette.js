/*
 * palette.js — palette presets, custom palette parsing (text / GIMP .gpl / CSV / JSON), colour quantisation of
 * tile colours, numbering order and palette exports.
 * Original code for this project (MIT License, see LICENSE). The k-means implementation used here is the one
 * ported from drakarah/paintbynumbersgenerator (MIT) in pbn-core.js.
 */
(function (PPN) {
  'use strict';
  const U = PPN.util;
  const MAX_COLORS = 150;

  // ---------- presets (generic, approximate colours; no brand names) ----------
  const named = (list) => list.map(([hex, es, en]) => ({ hex, es, en }));
  const PRESETS = {
    basic12: named([
      ['#ffffff', 'Blanco', 'White'], ['#1a1a1a', 'Negro', 'Black'], ['#d7263d', 'Rojo', 'Red'], ['#f46036', 'Naranja', 'Orange'],
      ['#f6d743', 'Amarillo', 'Yellow'], ['#2e933c', 'Verde', 'Green'], ['#1b98e0', 'Azul cielo', 'Sky blue'], ['#1c3f95', 'Azul', 'Blue'],
      ['#7b2d8b', 'Violeta', 'Violet'], ['#8c5a3c', 'Marrón', 'Brown'], ['#f2b5a7', 'Rosa piel', 'Skin pink'], ['#8a8d91', 'Gris', 'Grey']]),
    basic24: named([
      ['#ffffff', 'Blanco', 'White'], ['#f3eee2', 'Marfil', 'Ivory'], ['#c9c9c9', 'Gris claro', 'Light grey'], ['#7d7d7d', 'Gris', 'Grey'],
      ['#3a3a3a', 'Gris oscuro', 'Dark grey'], ['#111111', 'Negro', 'Black'], ['#fff07a', 'Amarillo limón', 'Lemon yellow'], ['#f8c537', 'Amarillo', 'Yellow'],
      ['#f39237', 'Naranja', 'Orange'], ['#e4572e', 'Rojo anaranjado', 'Orange red'], ['#c1121f', 'Rojo', 'Red'], ['#7a0f1c', 'Carmín oscuro', 'Dark crimson'],
      ['#f7a1c4', 'Rosa', 'Pink'], ['#9b5de5', 'Lila', 'Lilac'], ['#5a189a', 'Violeta', 'Violet'], ['#00bbf9', 'Celeste', 'Light blue'],
      ['#0077b6', 'Azul', 'Blue'], ['#03045e', 'Azul marino', 'Navy'], ['#2ec4b6', 'Turquesa', 'Turquoise'], ['#80b918', 'Verde claro', 'Light green'],
      ['#2b9348', 'Verde', 'Green'], ['#1b4332', 'Verde oscuro', 'Dark green'], ['#b5835a', 'Ocre tostado', 'Tan'], ['#6f4518', 'Marrón', 'Brown']]),
    earth12: named([
      ['#f2e8cf', 'Arena clara', 'Light sand'], ['#e0c097', 'Arena', 'Sand'], ['#c99a5b', 'Ocre', 'Ochre'], ['#a47148', 'Siena', 'Sienna'],
      ['#8b5e34', 'Siena tostada', 'Burnt sienna'], ['#6f4518', 'Sombra', 'Umber'], ['#4a2c17', 'Sombra tostada', 'Burnt umber'], ['#9c6644', 'Terracota', 'Terracotta'],
      ['#7f8c5a', 'Oliva', 'Olive'], ['#4f6d3a', 'Verde musgo', 'Moss green'], ['#5b6c7d', 'Gris pizarra', 'Slate grey'], ['#2b2118', 'Negro cálido', 'Warm black']]),
    pastel12: named([
      ['#fffaf0', 'Crema', 'Cream'], ['#ffd6e0', 'Rosa pastel', 'Pastel pink'], ['#ffb3c1', 'Coral pastel', 'Pastel coral'], ['#ffe5b4', 'Melocotón', 'Peach'],
      ['#fff1a8', 'Amarillo pastel', 'Pastel yellow'], ['#d8f3dc', 'Menta', 'Mint'], ['#b7e4c7', 'Verde pastel', 'Pastel green'], ['#caf0f8', 'Celeste pastel', 'Pastel sky'],
      ['#a2d2ff', 'Azul pastel', 'Pastel blue'], ['#cdb4db', 'Lavanda', 'Lavender'], ['#e2c2b9', 'Rosa empolvado', 'Dusty rose'], ['#d6d6d6', 'Gris perla', 'Pearl grey']]),
    vivid12: named([
      ['#ffffff', 'Blanco', 'White'], ['#000000', 'Negro', 'Black'], ['#ff0054', 'Fucsia', 'Fuchsia'], ['#ff5400', 'Naranja vivo', 'Vivid orange'],
      ['#ffbd00', 'Amarillo vivo', 'Vivid yellow'], ['#9ef01a', 'Lima', 'Lime'], ['#00b050', 'Verde vivo', 'Vivid green'], ['#00f5d4', 'Aguamarina', 'Aquamarine'],
      ['#00bbf9', 'Cian', 'Cyan'], ['#3a0ca3', 'Añil', 'Indigo'], ['#7209b7', 'Púrpura', 'Purple'], ['#f72585', 'Magenta', 'Magenta']]),
    primaries: named([
      ['#ffffff', 'Blanco', 'White'], ['#000000', 'Negro', 'Black'], ['#e10600', 'Rojo primario', 'Primary red'],
      ['#ffd400', 'Amarillo primario', 'Primary yellow'], ['#0047ab', 'Azul primario', 'Primary blue']]),
  };
  function ramp(n, from, to) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0 : i / (n - 1);
      out.push({ hex: U.hex([0, 1, 2].map((k) => from[k] + (to[k] - from[k]) * t)), es: '', en: '' });
    }
    return out;
  }
  function preset(id, n) {
    n = U.clamp(Math.round(n || 8), 2, MAX_COLORS);
    if (id === 'gray') return ramp(n, [0, 0, 0], [255, 255, 255]);
    if (id === 'sepia') return ramp(n, [38, 22, 10], [250, 238, 215]);
    if (id === 'bw') return ramp(2, [0, 0, 0], [255, 255, 255]);
    if (id === 'warm') return ramp(n, [70, 10, 10], [255, 230, 150]);
    if (id === 'cool') return ramp(n, [5, 20, 60], [200, 245, 255]);
    return (PRESETS[id] || PRESETS.basic12).slice();
  }

  // ---------- parsing user palettes (strict, size-limited, no eval) ----------
  /** Returns [{hex, name}] or throws an Error with a translatable key in .i18n. */
  function parsePalette(text, filename) {
    const err = (k) => { const e = new Error(k); e.i18n = k; return e; };
    if (typeof text !== 'string' || text.length > 512 * 1024) throw err('err.paletteTooBig');
    const out = [];
    const push = (rgb, name) => {
      if (!rgb || rgb.some((v) => !Number.isInteger(v) || v < 0 || v > 255)) return;
      out.push({ hex: U.hex(rgb), name: String(name || '').replace(/[\u0000-\u001f<>]/g, '').slice(0, 40).trim() });
    };
    const lower = (filename || '').toLowerCase();
    const trimmed = text.trim();
    if (lower.endsWith('.json') || trimmed.startsWith('[') || trimmed.startsWith('{')) {
      let data;
      try { data = JSON.parse(trimmed); } catch (e) { throw err('err.paletteFormat'); }
      const arr = Array.isArray(data) ? data : (data && Array.isArray(data.palette) ? data.palette : (data && Array.isArray(data.colors) ? data.colors : null));
      if (!arr) throw err('err.paletteFormat');
      for (const item of arr.slice(0, 1000)) {
        if (typeof item === 'string') push(U.parseHex(item), '');
        else if (item && typeof item === 'object') {
          if (typeof item.hex === 'string') push(U.parseHex(item.hex), item.name);
          else if (Array.isArray(item.rgb)) push(item.rgb.map(Number), item.name);
        }
      }
    } else if (/^GIMP Palette/i.test(trimmed)) {
      for (const line of trimmed.split(/\r?\n/).slice(1)) {
        const m = /^\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s*(.*)$/.exec(line);
        if (m) push([+m[1], +m[2], +m[3]], m[4]);
      }
    } else {
      for (const line of trimmed.split(/\r?\n/)) {
        const l = line.trim();
        if (!l || l.startsWith('#!') || l.startsWith('//')) continue;
        let m = /^(#?[0-9a-f]{6}|#[0-9a-f]{3})\b[\s,;]*(.*)$/i.exec(l);
        if (m) { push(U.parseHex(m[1]), m[2]); continue; }
        m = /^(\d{1,3})[\s,;]+(\d{1,3})[\s,;]+(\d{1,3})[\s,;]*(.*)$/.exec(l);
        if (m) { push([+m[1], +m[2], +m[3]], m[4]); continue; }
        m = /(#[0-9a-f]{6})/i.exec(l); // e.g. CSV with the hex in another column
        if (m) push(U.parseHex(m[1]), l.replace(m[1], '').replace(/[,;]+/g, ' ').trim());
      }
    }
    // de-duplicate, limit
    const seen = new Set(); const res = [];
    for (const c of out) { if (!seen.has(c.hex)) { seen.add(c.hex); res.push(c); } }
    if (!res.length) throw err('err.paletteEmpty');
    if (res.length > MAX_COLORS) throw err('err.paletteMax');
    return res;
  }

  // ---------- quantisation of weighted colours (tiles) ----------
  const toSpace = (rgb, cs) => (cs === 1 ? window.PBN.rgbToHsl(rgb[0], rgb[1], rgb[2]) : cs === 2 ? window.PBN.rgb2lab(rgb) : rgb.slice(0, 3));
  const fromSpace = (v, cs) => (cs === 1 ? window.PBN.hslToRgb(v[0], v[1], v[2]) : cs === 2 ? window.PBN.lab2rgb(v) : v).map((x) => U.clamp(Math.round(x), 0, 255));

  function nearestIndex(rgb, labs) {
    const lab = U.lab(rgb);
    let best = Infinity, bi = 0;
    for (let i = 0; i < labs.length; i++) { const d = U.labDist2(lab, labs[i]); if (d < best) { best = d; bi = i; } }
    return bi;
  }

  /**
   * colours: array of [r,g,b] (one per tile), weights: area per tile.
   * Returns { palette: [[r,g,b]...], assign: Int32Array (palette index per tile) }.
   */
  async function quantize(colours, weights, o, token) {
    const PBN = window.PBN;
    const k = U.clamp(Math.round(o.colors), 2, MAX_COLORS);
    const restrict = o.restrict && o.restrict.length ? o.restrict : null;
    const n = colours.length;
    const assign = new Int32Array(n);
    // o.nearest: the caller's own way of choosing the closest colour (index in restrict), for direct matching
    const labs = restrict && restrict.map((c) => U.lab(c)), near = o.nearest || ((c) => nearestIndex(c, labs));
    if (restrict && o.matching === 'direct') {
      for (let i = 0; i < n; i++) assign[i] = near(colours[i]);
      return compact(restrict, assign);
    }
    // group nearly identical colours (5 bits per channel) to keep k-means fast
    const groups = new Map();
    for (let i = 0; i < n; i++) {
      const c = colours[i];
      const key = ((c[0] >> 3) << 10) | ((c[1] >> 3) << 5) | (c[2] >> 3);
      let g = groups.get(key);
      if (!g) groups.set(key, g = { sum: [0, 0, 0], w: 0, members: [] });
      const w = weights[i] || 1;
      g.sum[0] += c[0] * w; g.sum[1] += c[1] * w; g.sum[2] += c[2] * w; g.w += w; g.members.push(i);
    }
    const glist = [...groups.values()];
    let totalW = 0; for (const g of glist) totalW += g.w;
    const vectors = glist.map((g, gi) => { const rgb = g.sum.map((s) => s / g.w); const v = new PBN.Vector(toSpace(rgb, o.colorSpace | 0), g.w / totalW); v.tag = gi; return v; });
    const kk = Math.min(k, vectors.length);
    const km = new PBN.KMeans(vectors, kk, new PBN.Random(o.seed || 1));
    const thr = (o.colorSpace | 0) === 1 ? 0.001 : 0.5;
    let it = 0, last = Date.now();
    km.step();
    while (km.currentDeltaDistanceDifference > thr && it++ < 80) {
      km.step();
      if (Date.now() - last > 200) { last = Date.now(); await U.delay(0); U.check(token); }
    }
    let palette = km.centroids.map((c) => fromSpace(c.values, o.colorSpace | 0));
    const gAssign = new Int32Array(glist.length);
    km.pointsPerCategory.forEach((cat, ci) => { for (const v of cat) gAssign[v.tag] = ci; });
    if (restrict) {
      const map = palette.map((c) => nearestIndex(c, labs));
      palette = restrict;
      for (let gi = 0; gi < glist.length; gi++) gAssign[gi] = map[gAssign[gi]];
    }
    glist.forEach((g, gi) => { for (const i of g.members) assign[i] = gAssign[gi]; });
    return compact(palette, assign);
  }

  /** Drops unused / duplicate palette entries and renumbers the assignment. */
  function compact(palette, assign) {
    const keyToNew = new Map(); const remap = new Int32Array(palette.length).fill(-1); const out = [];
    const used = new Uint8Array(palette.length);
    for (let i = 0; i < assign.length; i++) used[assign[i]] = 1;
    for (let i = 0; i < palette.length; i++) {
      if (!used[i]) continue;
      const key = U.hex(palette[i]);
      let ni = keyToNew.get(key);
      if (ni === undefined) { ni = out.length; keyToNew.set(key, ni); out.push(palette[i]); }
      remap[i] = ni;
    }
    const a2 = new Int32Array(assign.length);
    for (let i = 0; i < assign.length; i++) a2[i] = remap[assign[i]];
    return { palette: out, assign: a2 };
  }

  // ---------- numbering ----------
  /** Returns { order: colour indices in display order, num: Int32Array colour index -> label number (1-based) }. */
  function numbering(colors, areas, mode) {
    const idx = colors.map((_, i) => i);
    const hsl = colors.map((c) => window.PBN.rgbToHsl(c[0], c[1], c[2]));
    if (mode === 'hue') idx.sort((a, b) => (hsl[a][1] < 0.08) - (hsl[b][1] < 0.08) || hsl[a][0] - hsl[b][0] || hsl[a][2] - hsl[b][2]);
    else if (mode === 'light') idx.sort((a, b) => hsl[b][2] - hsl[a][2]);
    else idx.sort((a, b) => (areas[b] || 0) - (areas[a] || 0));
    const num = new Int32Array(colors.length);
    idx.forEach((ci, k) => { num[ci] = k + 1; });
    return { order: idx, num };
  }

  // ---------- exports ----------
  function toGPL(rows, title) {
    let s = 'GIMP Palette\nName: ' + String(title || 'Paint by numbers').replace(/[\r\n]/g, ' ') + '\nColumns: 8\n#\n';
    for (const r of rows) s += `${String(r.rgb[0]).padStart(3)} ${String(r.rgb[1]).padStart(3)} ${String(r.rgb[2]).padStart(3)}\t${r.number} ${r.hex} ${r.codes.cmyk}\n`;
    return s;
  }
  /** noPaint: without the last column (ml of paint). */
  function toCSV(rows, header, noPaint) {
    if (noPaint) header = header.slice(0, -1);
    const lines = [header.map(U.csvCell).join(',')];
    for (const r of rows) lines.push([r.number, r.hex, ...r.codes.values.cmyk, r.regions, r.areaPct.toFixed(2), (r.areaMm2 / 100).toFixed(1), (r.areaMm2 / 1e6).toFixed(4), ...(noPaint ? [] : [r.ml.toFixed(1)])].map(U.csvCell).join(','));
    return lines.join('\r\n') + '\r\n';
  }

  PPN.palette = { MAX_COLORS, PRESET_IDS: ['basic12', 'basic24', 'earth12', 'pastel12', 'vivid12', 'primaries', 'gray', 'sepia', 'warm', 'cool', 'bw'], preset, parsePalette, quantize, compact, nearestIndex, numbering, toGPL, toCSV };
})(window.PPN = window.PPN || {});
