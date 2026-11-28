/*
 * colorcodes.js — colour codes for every palette colour: HEX and the subtractive CMYK model of print and paint.
 * Original code for this project (MIT License, see LICENSE).
 *
 * CMYK is the simple device conversion (K = 1 - max(R,G,B)) without an ICC profile: a print shop working with a
 * press profile can give somewhat different numbers.
 */
(function (PPN) {
  'use strict';

  /** CMYK as fractions 0..1 (subtractive: share of cyan, magenta, yellow and black ink). */
  function cmykF(rgb) {
    const r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
    const k = 1 - Math.max(r, g, b);
    if (k > 0.99999) return [0, 0, 0, 1];
    const d = 1 - k;
    return [(1 - r - k) / d, (1 - g - k) / d, (1 - b - k) / d, k];
  }
  /** CMYK in whole percentages. */
  const cmyk = (rgb) => cmykF(rgb).map((v) => Math.round(v * 100));

  /** Codes of one colour as short strings. */
  function codes(c) {
    const v = c.slice(0, 3).map((x) => Math.round(Math.min(255, Math.max(0, x))));
    const [C, M, Y, K] = cmyk(v);
    return { hex: PPN.util.hex(v), cmyk: `C${C} M${M} Y${Y} K${K}`, values: { cmyk: [C, M, Y, K] } };
  }

  PPN.codes = { cmyk, cmykF, codes };
})(window.PPN = window.PPN || {});
