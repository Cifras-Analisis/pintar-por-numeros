/*
 * colorcodes.js — colour codes for every palette colour: the fields of Photoshop's colour picker (HEX, RGB, HSB,
 * CIELAB) and the subtractive CMYK used in print, plus swatch files that Photoshop, Illustrator and InDesign can load
 * (.aco and .ase).
 * Original code for this project (MIT License, see LICENSE).
 *
 * Formulas: sRGB transfer curve (IEC 61966-2-1); sRGB -> XYZ with the D50 (Bradford-adapted) matrix used by ICC sRGB
 * profiles, so Lab matches what Photoshop shows for sRGB colours; CIE 1976 L*a*b*. CMYK is the simple device
 * conversion (K = 1 - max(R,G,B)) without an ICC profile: printers and Photoshop use a press profile and can give
 * somewhat different numbers. File layouts: Adobe Photoshop File Formats Specification ("Color Swatches") and the
 * Adobe Swatch Exchange (ASE) block format.
 */
(function (PPN) {
  'use strict';

  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };

  /** CMYK as fractions 0..1 (subtractive: share of cyan, magenta, yellow and black ink). */
  function cmykF(rgb) {
    const r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
    const k = 1 - Math.max(r, g, b);
    if (k > 0.99999) return [0, 0, 0, 1];
    const d = 1 - k;
    return [(1 - r - k) / d, (1 - g - k) / d, (1 - b - k) / d, k];
  }
  /** CMYK in whole percentages, as in Photoshop's fields. */
  const cmyk = (rgb) => cmykF(rgb).map((v) => Math.round(v * 100));

  /** HSB (= HSV): hue in degrees, saturation and brightness in %. */
  function hsb(rgb) {
    const r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d > 0) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60; if (h < 0) h += 360;
    }
    return [Math.round(h) % 360, Math.round(max ? (100 * d) / max : 0), Math.round(100 * max)];
  }

  /** CIELAB relative to D50, the way Photoshop reports Lab for sRGB colours. Unrounded. */
  function labF(rgb) {
    const R = lin(rgb[0]), G = lin(rgb[1]), B = lin(rgb[2]);
    const X = (0.4360747 * R + 0.3850649 * G + 0.1430804 * B) / 0.96422;
    const Y = 0.2225045 * R + 0.7168786 * G + 0.0606169 * B;
    const Z = (0.0139322 * R + 0.0971045 * G + 0.7141733 * B) / 0.82521;
    const e = 216 / 24389, k = 24389 / 27;
    const f = (t) => (t > e ? Math.cbrt(t) : (k * t + 16) / 116);
    const fx = f(X), fy = f(Y), fz = f(Z);
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  }
  const lab = (rgb) => labF(rgb).map((v) => { const r = Math.round(v); return Object.is(r, -0) ? 0 : r; });

  const rgb = (c) => c.slice(0, 3).map((v) => Math.round(Math.min(255, Math.max(0, v))));

  /** All codes of one colour as short labelled strings. */
  function codes(c) {
    const v = rgb(c);
    const [C, M, Y, K] = cmyk(v), [H, Sa, Br] = hsb(v), [L, A, Bb] = lab(v);
    return {
      hex: PPN.util.hex(v),
      rgb: `R${v[0]} G${v[1]} B${v[2]}`,
      cmyk: `C${C} M${M} Y${Y} K${K}`,
      hsb: `H${H}° S${Sa}% B${Br}%`,
      lab: `L${L} a${A} b${Bb}`,
      values: { rgb: v, cmyk: [C, M, Y, K], hsb: [H, Sa, Br], lab: [L, A, Bb] },
    };
  }

  // ------------------------------------------------------------------ swatch files (big-endian binary)
  class Writer {
    constructor() { this.parts = []; this.len = 0; }
    u16(v) { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v); this.push(b); }
    u32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v); this.push(b); }
    f32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, v); this.push(b); }
    ascii(s) { this.push(new Uint8Array([...s].map((ch) => ch.charCodeAt(0)))); }
    /** UTF-16BE characters followed by a terminating 0. */
    utf16z(s) { for (let i = 0; i < s.length; i++) this.u16(s.charCodeAt(i)); this.u16(0); }
    push(b) { this.parts.push(b); this.len += b.length; }
    bytes() { const out = new Uint8Array(this.len); let o = 0; for (const p of this.parts) { out.set(p, o); o += p.length; } return out; }
  }
  const cleanName = (s) => String(s).replace(/[\u0000-\u001f]/g, ' ').slice(0, 60);
  const to16 = (f) => Math.round(Math.min(1, Math.max(0, f)) * 65535);

  /**
   * Photoshop swatches (.aco): a version 1 section followed by a version 2 section with names.
   * rows: [{ rgb:[r,g,b], name }], model: 'cmyk' | 'rgb'.
   */
  function toACO(rows, model) {
    const w = new Writer();
    const color = (r) => {
      if (model === 'cmyk') { const f = cmykF(rgb(r.rgb)); w.u16(2); for (const v of f) w.u16(65535 - to16(v)); } // 0 = 100 % ink
      else { const v = rgb(r.rgb); w.u16(0); for (const x of v) w.u16(x * 257); w.u16(0); }
    };
    w.u16(1); w.u16(rows.length);
    for (const r of rows) color(r);
    w.u16(2); w.u16(rows.length);
    for (const r of rows) { color(r); const name = cleanName(r.name); w.u32(name.length + 1); w.utf16z(name); }
    return w.bytes();
  }

  /** Adobe Swatch Exchange (.ase), one process colour per row. */
  function toASE(rows, model) {
    const w = new Writer();
    w.ascii('ASEF'); w.u16(1); w.u16(0); w.u32(rows.length);
    for (const r of rows) {
      const name = cleanName(r.name);
      const vals = model === 'cmyk' ? cmykF(rgb(r.rgb)) : rgb(r.rgb).map((x) => x / 255);
      w.u16(0x0001);
      w.u32(2 + (name.length + 1) * 2 + 4 + vals.length * 4 + 2);
      w.u16(name.length + 1); w.utf16z(name);
      w.ascii(model === 'cmyk' ? 'CMYK' : 'RGB ');
      for (const v of vals) w.f32(v);
      w.u16(2); // normal (process) colour
    }
    return w.bytes();
  }

  PPN.codes = { cmyk, cmykF, hsb, lab, labF, codes, toACO, toASE };
})(window.PPN = window.PPN || {});
