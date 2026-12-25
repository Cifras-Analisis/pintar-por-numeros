/*
 * pencils.js — colouring with a box of 24 coloured pencils (Prismacolor Junior) instead of paint: one pencil per
 * number, the closest one, and how hard to press. Pencils are never layered to mix colours: on paper the strokes of
 * two pencils stay visible and the result is not reliable.
 * Original code for this project (MIT License, see LICENSE). Not affiliated with or endorsed by Prismacolor; the
 * brand is only named to say which box the list describes.
 *
 * Names and colours: the chart printed on the back of the box, measured on a well-lit photo and corrected with the
 * white of the card next to each swatch (and, near the reflection of the flash, with a second photo without it). Print is not wax, so the user can correct each one with a swatch.
 * Model: a pencil covers a fraction of the paper that depends on the pressure (Murray–Davies with the Yule–Nielsen
 * correction, n = 2). It is an approximation, so the guide always asks for a test swatch.
 */
(function (PPN) {
  'use strict';
  const U = PPN.util, MIX = PPN.mixing;
  // id (kept from the first version, so saved projects still open), colour, note; in the order of the box
  const LIST = [
    ['rosaFuerte', '#dd559e'], // Rosa fuerte
    ['carmin', '#d63e72'], // Magenta
    ['rojo', '#b73450'], // Rojo
    ['ladrillo', '#822542'], // Rojo ladrillo
    ['durazno', '#e2a487'], // Durazno
    ['naranja', '#dc773f'], // Naranja
    ['rojoNaranja', '#d13c4a'], // Naranja oscuro
    ['amarillo', '#f0e02f'], // Amarillo
    ['verdeJungla', '#449d71'], // Verde jungla
    ['verde', '#2d7844'], // Verde
    ['verdeOliva', '#3a3e34'], // Verde oliva
    ['azul', '#4a8fd3'], // Azul claro
    ['azulOscuro', '#362770'], // Azul marino
    ['azulMarino', '#2e2845'], // Azul noche
    ['violeta', '#762f8c'], // Violeta
    ['mora', '#712b5f'], // Mora
    ['cafeClaro', '#a96150'], // Ocre
    ['cafe', '#4c3441'], // Café
    ['sepia', '#4c3843'], // Café oscuro
    ['gris', '#573f42'], // Gris cálido
    ['negro', '#282838'], // Negro
    ['blanco', '#f8f8f8', 'paper'], // Blanco
    ['oro', '#715e4c', 'metal'], // Oro
    ['plata', '#828386', 'metal'], // Plata
  ];
  const IDS = LIST.map((p) => p[0]);
  /** Fraction of the paper covered at each pressure: light, medium, strong. */
  const LEVELS = [0.3, 0.62, 0.97];
  /** Letter after the pencil's number at each pressure (the same in Spanish and English). */
  const LETTERS = ['S', 'M', ''];

  const defaults = () => LIST.map(([id, hex]) => ({ id, hex, on: true }));
  const info = (id) => { const p = LIST[IDS.indexOf(id)]; return { note: p[2] || '' }; };
  /** Clean list from a project file (every known pencil, valid colours), or null. */
  function validate(list) {
    if (!Array.isArray(list) || list.length > LIST.length) return null;
    const by = new Map();
    for (const p of list) { if (!p || typeof p !== 'object' || !IDS.includes(p.id) || typeof p.hex !== 'string' || !U.parseHex(p.hex)) return null; by.set(p.id, p); }
    return defaults().map((d) => { const p = by.get(d.id); return p ? { id: d.id, hex: U.hex(U.parseHex(p.hex)), on: p.on === true } : d; });
  }

  const toLin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const toSrgb = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  const cover = (p, a) => p.map((v) => Math.pow(1 - a + a * Math.sqrt(v), 2));

  /**
   * Every colour the box gives without mixing: white (the paper) and each pencil at each pressure. Gold and silver only
   * pressed hard, as they lose their shine otherwise.
   */
  function prepare(list) {
    const mk = (layers, lin) => { const hex = U.hex(lin.map(toSrgb)); return { layers, mix: hex, lab: MIX.labRgb(U.parseHex(hex)) }; };
    const all = [mk([], [1, 1, 1])];
    list.forEach((p, i) => { if (p.on && p.id !== 'blanco') LEVELS.forEach((a, level) => (level < 2 && info(p.id).note === 'metal') || all.push(mk([{ i, level }], cover(U.parseHex(p.hex).map(toLin), a)))); });
    return all;
  }
  /** The closest one: { layers: [] (leave the paper white) or [{ i, level }], mix: '#hex', dE }. */
  function solve(rgb, P) {
    const t = MIX.labRgb(rgb);
    let best = null;
    for (const x of P) { const dE = MIX.deltaE2000(t, x.lab); if (!best || dE < best.dE) best = { layers: x.layers, mix: x.mix, dE }; }
    return best;
  }

  /**
   * The colours of the box a photo needs: all that appear, except those that would hardly be missed (tiny areas or
   * shades almost equal to another one), whose pixels go to the closest colour.
   */
  function choose(P, weights) {
    const total = weights.reduce((a, b) => a + b, 0);
    const dist = P.map((a) => P.map((b) => MIX.deltaE2000(a.lab, b.lab)));
    let on = P.map((x, i) => i).filter((i) => weights[i] > 0);
    const w = weights.slice();
    while (on.length > 2) {
      let pick = -1, to = -1, cost = Infinity;
      for (const i of on) { let n = -1; for (const j of on) if (j !== i && (n < 0 || dist[i][j] < dist[i][n])) n = j; const c = w[i] * dist[i][n]; if (c < cost) { cost = c; pick = i; to = n; } }
      if (cost > 0.004 * total) break; // e.g. 0.04 % of the picture with a difference of 10
      w[to] += w[pick]; on = on.filter((i) => i !== pick);
    }
    return on.map((i) => P[i]);
  }

  // ------------------------------------------------------------------ pencil strokes
  const N = 512, grains = [];
  /**
   * Texture of a pressure level: how much white paper shows at every point (0–255), a tile that repeats without seams.
   * Its average is the share of paper left uncovered, so seen from afar the colour is the one calculated.
   * Returns { size, alpha: Uint8Array, url } (white PNG with that transparency, made here on a canvas).
   */
  function grain(level) {
    if (grains[level]) return grains[level];
    const rand = U.rng(77 + level), f = new Float32Array(N * N), m = N - 1;
    for (let s = 0; s < 5200; s++) { // strokes, all more or less in the same direction
      const x0 = rand() * N, y0 = rand() * N, len = 50 + rand() * 130, half = 1.7 + rand() * 1.3, force = 0.35 + 0.65 * rand(), slope = (rand() - 0.5) * 0.09, bow = (rand() - 0.5) * 7;
      for (let t = 0; t < len; t++) {
        const u = t / len, end = Math.min(1, 6 * u, 6 * (1 - u)), yc = y0 + slope * t + bow * 4 * u * (1 - u), xi = Math.floor(x0 + t) & m;
        for (let d = -4; d <= 4; d++) { const yy = Math.floor(yc) + d, q = (yy - yc) / half; if (q * q < 1) f[(yy & m) * N + xi] += force * end * (1 - q * q); }
      }
    }
    // paper tooth
    const cell = 4, G = N / cell, g = Float32Array.from({ length: G * G }, () => rand());
    const at = (i, j) => g[(j % G) * G + (i % G)];
    const v = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = (x / cell) | 0, j = (y / cell) | 0, a = x / cell - i, b = y / cell - j;
      const tooth = (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
      v[y * N + x] = Math.min(3.2, f[y * N + x]) / 3.2 + 0.5 * tooth + 0.15 * rand();
    }
    const want = Math.max(0.1, 1 - LEVELS[level]), soft = 0.75, most = [0.95, 0.8, 0.38][level]; // most: whitest a gap gets; pressing hard leaves only faint ones
    const show = (z, t) => { const q = U.clamp((t - z) / soft + 0.5, 0, 1); return most * q * q * (3 - 2 * q); };
    let lo = -1, hi = 3;
    for (let k = 0; k < 22; k++) { const t = (lo + hi) / 2; let s = 0; for (let i = 0; i < v.length; i += 13) s += show(v[i], t); if (s / Math.ceil(v.length / 13) < want) lo = t; else hi = t; }
    const alpha = Uint8Array.from(v, (z) => Math.round(255 * show(z, lo)));
    const c = document.createElement('canvas'); c.width = c.height = N;
    const ctx = c.getContext('2d'), im = ctx.createImageData(N, N);
    for (let i = 0; i < alpha.length; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = 255; im.data[i * 4 + 3] = alpha[i]; }
    ctx.putImageData(im, 0, 0);
    return (grains[level] = { size: N, alpha, url: c.toDataURL('image/png') });
  }

  PPN.pencils = { IDS, LEVELS, LETTERS, defaults, info, validate, prepare, solve, choose, grain };
})(window.PPN = window.PPN || {});
