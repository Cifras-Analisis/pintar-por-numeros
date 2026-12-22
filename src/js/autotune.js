/*
 * autotune.js — "Automatic" mode. Measures the photo (brightness, contrast, colourfulness, texture/noise and edge
 * density) and derives every advanced setting from those numbers plus the physical size, number of colours and piece
 * shape the user chose. Runs locally on a small copy of the image.
 * Original code for this project (MIT License, see LICENSE). Colourfulness metric: Hasler & Süsstrunk (2003),
 * "Measuring colourfulness in natural images".
 */
(function (PPN) {
  'use strict';
  const U = PPN.util;

  /** Image statistics on a copy no larger than 320 px. */
  function analyze(bmp) {
    const s = Math.min(1, 320 / Math.max(bmp.width, bmp.height));
    const w = Math.max(8, Math.round(bmp.width * s)), h = Math.max(8, Math.round(bmp.height * s));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    const n = w * h, gray = new Float32Array(n);
    let sum = 0, sum2 = 0, rgS = 0, rgS2 = 0, ybS = 0, ybS2 = 0;
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const r = d[p], g = d[p + 1], b = d[p + 2];
      const y = 0.299 * r + 0.587 * g + 0.114 * b; gray[i] = y; sum += y; sum2 += y * y;
      const rg = r - g, yb = 0.5 * (r + g) - b; rgS += rg; rgS2 += rg * rg; ybS += yb; ybS2 += yb * yb;
    }
    const mean = sum / n, std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
    const mrg = rgS / n, myb = ybS / n;
    const colorful = Math.sqrt(Math.max(0, rgS2 / n - mrg * mrg) + Math.max(0, ybS2 / n - myb * myb)) + 0.3 * Math.sqrt(mrg * mrg + myb * myb);
    let texture = 0, edges = 0, cnt = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const box = (gray[i - w - 1] + gray[i - w] + gray[i - w + 1] + gray[i - 1] + gray[i + 1] + gray[i + w - 1] + gray[i + w] + gray[i + w + 1]) / 8;
      texture += Math.abs(gray[i] - box);
      const gx = gray[i + 1] - gray[i - 1], gy = gray[i + w] - gray[i - w];
      if (Math.sqrt(gx * gx + gy * gy) > 40) edges++;
      cnt++;
    }
    return { mean, std, colorful, texture: texture / cnt, edges: edges / cnt, width: bmp.width, height: bmp.height };
  }

  // size factor per shape so that the inside of a piece fits a two-digit number
  const SPLIT_SIZE = { triangle: 1.35, rhombus: 1.2, octagon: 1.2, brick: 1.1, lowpoly: 1.45 };

  /** Suggested number of colours for a new photo (the user can change it). */
  function suggestColors(st) {
    return Math.round(U.clamp(10 + st.colorful / 5 + st.edges * 60, 10, 36));
  }

  /**
   * Returns { values: {settingKey: value}, notes: [[i18nKey, vars], ...] } for the given stats and user choices.
   * choice: { W, H, colors, shape, areas }
   */
  function derive(st, choice) {
    const v = {}, notes = [];
    const long = Math.max(choice.W, choice.H);
    // palette: neutral defaults (framing / crop stays as the user set it in the crop editor)
    Object.assign(v, { fit: 'cover', bg: '#ffffff', paletteMode: 'auto', colorSpace: 'lab', matching: 'kmeans', sort: 'area', seed: 1 });
    // tone corrections
    v.contrast = st.std < 35 ? 30 : st.std < 48 ? 18 : st.std > 85 ? -10 : 0;
    v.brightness = st.mean < 80 ? 14 : st.mean < 100 ? 7 : st.mean > 190 ? -10 : 0;
    v.saturation = st.colorful < 4 ? 0 : st.colorful < 18 ? 15 : st.colorful > 90 ? -8 : 0;
    notes.push(['auto.tone', { c: signed(v.contrast), b: signed(v.brightness), s: signed(v.saturation) }]);
    // smoothing against noise / tiny texture (also keeps the region algorithm fast)
    v.soften = st.texture < 3 ? 0.5 : st.texture < 6 ? 1 : st.texture < 10 ? 1.5 : st.texture < 16 ? 2 : 3;
    notes.push(['auto.soften', { v: v.soften, t: +st.texture.toFixed(1) }]);
    // processing resolution: enough for the physical size, capped for speed
    const imgLong = Math.max(st.width, st.height);
    v.detail = Math.round(U.clamp(Math.min(imgLong, 700 + long / 2), 600, 1300) / 50) * 50;
    notes.push(['auto.detail', { v: v.detail }]);
    // paintable sizes scale with the artwork
    const busy = st.edges > 0.16 ? 1.2 : st.edges < 0.05 ? 0.9 : 1;
    v.minRegionMm = +U.clamp(Math.max(3, long / 160) * busy, 2.5, 200).toFixed(1);
    v.maxRegions = 0; v.smoothing = 2; v.cleanupRuns = 3; v.largeToSmall = true;
    // pieces along the long side: more for busy photos and more colours
    const along = U.clamp(45 + st.edges * 180 + choice.colors * 0.4, 40, 130);
    let tile = long / along;
    const split = choice.areas !== 'merged';
    // separate pieces: every one needs room for its number and the brush; merged: small cells give cleaner contours
    if (split) tile *= SPLIT_SIZE[choice.shape] || 1;
    else if (choice.shape === 'voronoi' || choice.shape === 'lowpoly') tile *= 0.85;
    tile = Math.max(3, tile);
    while (choice.shape !== 'organic' && PPN.tiles.estimate(choice.shape, choice.W, choice.H, tile) > 60000) tile *= 1.1;
    v.tileMm = +tile.toFixed(1);
    v.despeckle = 2; v.edge = 'clip'; v.edgeFocus = st.edges > 0.1 ? 65 : 45; v.relax = split ? 3 : 1;
    if (choice.shape === 'organic') notes.push(['auto.minRegion', { v: v.minRegionMm }]);
    else notes.push(['auto.tile', { v: v.tileMm, n: PPN.tiles.estimate(choice.shape, choice.W, choice.H, v.tileMm) }]);
    // numbers and lines
    v.showNumbers = true;
    v.minFont = +U.clamp(long / 230, 1.5, 40).toFixed(1);
    v.maxFont = +U.clamp(v.minFont * 5, 6, 200).toFixed(1);
    v.lineWidth = +U.clamp(long / 2000, 0.15, 3).toFixed(2);
    v.frameWidth = +(v.lineWidth * 2).toFixed(2);
    v.labelColor = '#8c8c8c'; v.lineColor = '#5a5a5a'; v.frameLine = true; v.autoContrast = true;
    notes.push(['auto.fonts', { a: v.minFont, b: v.maxFont, l: v.lineWidth }]);
    return { values: v, notes };
  }
  const signed = (x) => (x > 0 ? '+' + x : String(x));

  PPN.autotune = { analyze, derive, suggestColors };
})(window.PPN = window.PPN || {});
