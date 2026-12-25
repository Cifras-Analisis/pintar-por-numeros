/*
 * pipeline-organic.js — "organic irregular polygons" mode.
 *
 * The step order below is adapted from GUIProcessManager.process() and createSVG() in src/guiprocessmanager.ts of
 * "Paint by numbers generator" by drake7707 / drakarah — https://github.com/drakarah/paintbynumbersgenerator
 * MIT License, Copyright (c) 2018 drake7707 (drakarah). The algorithms themselves live in pbn-core.js.
 *
 * Changes for this project: works on a plain ImageData-like object (no DOM), supports a frame mask (pixels outside
 * the frame shape are a protected colour), converts pixel coordinates to millimetres, and emits polylines (upstream
 * used quadratic curves whose control point is the chord midpoint, which draws the same straight segments).
 * The upstream border tracing, border segments and label placement are not used: its border segments do not meet exactly
 * where three areas join, which left open outlines in an uncoloured template. contours.js draws closed outlines from the
 * final colour map instead, and split.js can divide the large areas.
 */
(function (PPN) {
  'use strict';
  const U = PPN.util;

  function makeSettings(o) {
    const PBN = window.PBN;
    const s = new PBN.Settings();
    s.kMeansNrOfClusters = U.clamp(Math.round(o.colors), 2, 150);
    s.kMeansMinDeltaDifference = 1;
    s.kMeansMaxIterations = o.maxIterations || 120;
    s.kMeansClusteringColorSpace = o.colorSpace | 0; // 0 RGB, 1 HSL, 2 LAB
    s.kMeansColorRestrictions = o.restrict && o.restrict.length ? o.restrict.map((c) => c.slice(0, 3)) : [];
    s.randomSeed = o.seed || 1;
    s.narrowPixelStripCleanupRuns = U.clamp(o.cleanupRuns | 0, 0, 10);
    s.removeFacetsSmallerThanNrOfPoints = Math.max(1, Math.round(o.minAreaPx));
    s.removeFacetsFromLargeToSmall = o.largeToSmall !== false;
    s.maximumNumberOfFacets = o.maxRegions > 0 ? o.maxRegions : Number.MAX_VALUE;
    s.nrOfTimesToHalveBorderSegments = U.clamp(o.smoothing | 0, 0, 6);
    return s;
  }

  /** Nearest palette colour per pixel (LAB distance), used when matching = 'direct'. */
  function directMap(img, out, restrict, nearest) {
    const labs = restrict.map((c) => U.lab(c));
    const cache = new Map();
    const d = img.data, o = out.data;
    for (let p = 0; p < d.length; p += 4) {
      if (d[p + 3] === 0) continue;
      const key = ((d[p] >> 2) << 12) | ((d[p + 1] >> 2) << 6) | (d[p + 2] >> 2);
      let idx = cache.get(key);
      if (idx === undefined) {
        const lab = U.lab([d[p], d[p + 1], d[p + 2]]);
        let best = Infinity; idx = nearest ? nearest([d[p], d[p + 1], d[p + 2]]) : 0;
        if (!nearest) for (let i = 0; i < labs.length; i++) { const dd = U.labDist2(lab, labs[i]); if (dd < best) { best = dd; idx = i; } }
        cache.set(key, idx);
      }
      const c = restrict[idx];
      o[p] = c[0]; o[p + 1] = c[1]; o[p + 2] = c[2];
    }
  }

  /**
   * Local addition (not upstream): replaces specks (pixels with fewer than 3 of 8 same-colour neighbours)
   * by the majority neighbour colour. Photo noise otherwise creates thousands of 1-pixel facets that make the
   * upstream facet reduction very slow. Pixels outside the frame are never touched.
   */
  function speckFilter(a, w, h, prot, passes) {
    const out = new Uint8Array(a.length), cnt = new Uint16Array(256);
    for (let p = 0; p < passes; p++) {
      out.set(a); let changed = 0;
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x, c = a[i];
        if (c === prot) continue;
        const nb = [i - w - 1, i - w, i - w + 1, i - 1, i + 1, i + w - 1, i + w, i + w + 1];
        let same = 0; for (const n of nb) if (a[n] === c) same++;
        if (same >= 3) continue;
        let best = c, bc = 0;
        for (const n of nb) { const v = a[n]; if (v === prot) continue; cnt[v]++; if (cnt[v] > bc) { bc = cnt[v]; best = v; } }
        for (const n of nb) cnt[a[n]] = 0;
        if (bc >= 3 && best !== c) { out[i] = best; changed++; }
      }
      a.set(out);
      if (!changed) break;
    }
  }

  /** Builds the colour-index map; pixels outside the frame get one extra protected index. */
  function buildColorMap(quant, mask, w, h) {
    const PBN = window.PBN;
    const idx = new PBN.Uint8Array2D(w, h);
    const colors = [];
    const lookup = new Map();
    let outside = false;
    const d = quant.data;
    for (let p = 0, i = 0; i < w * h; i++, p += 4) {
      if (mask && !mask[i]) { outside = true; continue; }
      const key = (d[p] << 16) | (d[p + 1] << 8) | d[p + 2];
      let c = lookup.get(key);
      if (c === undefined) { c = colors.length; lookup.set(key, c); colors.push([d[p], d[p + 1], d[p + 2]]); }
      idx.set(i % w, (i / w) | 0, c);
    }
    let outsideIndex = -1;
    if (outside) {
      outsideIndex = colors.length;
      colors.push([255, 255, 255]);
      for (let i = 0; i < w * h; i++) if (!mask[i]) idx.set(i % w, (i / w) | 0, outsideIndex);
    }
    const cm = new PBN.ColorMapResult();
    cm.imgColorIndices = idx; cm.colorsByIndex = colors; cm.width = w; cm.height = h;
    return { cm, outsideIndex };
  }

  /** Facet stages (upstream order). Mutates cm.imgColorIndices like upstream does. */
  async function facetStages(cm, outsideIndex, settings, progress, token) {
    const PBN = window.PBN;
    PBN.setProtectedColorIndex(outsideIndex);
    const guard = (stage) => (p) => { U.check(token); progress(stage, p); };
    let facetResult;
    const runs = settings.narrowPixelStripCleanupRuns;
    if (runs === 0) {
      facetResult = await PBN.FacetCreator.getFacets(cm.width, cm.height, cm.imgColorIndices, guard('facets'));
      await PBN.FacetReducer.reduceFacets(settings.removeFacetsSmallerThanNrOfPoints, settings.removeFacetsFromLargeToSmall,
        settings.maximumNumberOfFacets, cm.colorsByIndex, facetResult, cm.imgColorIndices, guard('reduce'));
    } else {
      for (let run = 0; run < runs; run++) {
        await PBN.ColorReducer.processNarrowPixelStripCleanup(cm);
        U.check(token);
        facetResult = await PBN.FacetCreator.getFacets(cm.width, cm.height, cm.imgColorIndices, guard('facets'));
        await PBN.FacetReducer.reduceFacets(settings.removeFacetsSmallerThanNrOfPoints, settings.removeFacetsFromLargeToSmall,
          settings.maximumNumberOfFacets, cm.colorsByIndex, facetResult, cm.imgColorIndices, guard('reduce'));
      }
    }
  }

  /** Turns the final colour map into the shared result model (millimetres). */
  async function toModel(cm, outsideIndex, geo, progress, token) {
    const w = cm.width, h = cm.height, idx = cm.imgColorIndices.arr;
    const pxArea = (geo.W / w) * (geo.H / h);
    progress('trace', 0); await U.delay(0); U.check(token);
    const base = PPN.contours.areas(idx, w, h, outsideIndex);
    let map = { comp: base.comp, count: base.count };
    if (geo.split) {
      map = PPN.split.divide({
        comp: base.comp, count: base.count, target: PPN.split.pieceArea(geo.W, geo.H, geo.minArea) / pxArea, bend: 0.3, seed: geo.seed,
        x: (i) => i % w, y: (i) => (i / w) | 0, area: () => 1,
        each: (i, cb) => { const x = i % w; if (x > 0) cb(i - 1); if (x < w - 1) cb(i + 1); if (i >= w) cb(i - w); if (i + w < idx.length) cb(i + w); },
      });
      await U.delay(0); U.check(token);
    }
    const color = new Int32Array(map.count), size = new Int32Array(map.count);
    for (let i = 0; i < idx.length; i++) { const c = map.comp[i]; if (c >= 0) { color[c] = idx[i]; size[c]++; } }
    progress('segment', 0.3);
    const { arcs, rings } = PPN.contours.trace(map.comp, w, h, map.count, geo.W, geo.H, geo.frame, geo.smoothing);
    progress('labels', 0.6); await U.delay(0); U.check(token);
    // compact colour indices: only colours still in use
    const used = new Map(), colors = [], srcIdx = [], regions = [];
    for (let r = 0; r < map.count; r++) {
      if (!rings[r].length) continue;
      let c = used.get(color[r]);
      if (c === undefined) { c = colors.length; used.set(color[r], c); colors.push(cm.colorsByIndex[color[r]]); srcIdx.push(color[r]); } // same array object: palette edits write through
      regions.push({ c, d: rings[r].map((q) => U.polylineD(q, true)).join(''), area: size[r] * pxArea, label: PPN.tiles.label(rings[r], Math.max(0.05, Math.max(geo.W, geo.H) / 4000)) });
    }
    // each shared line once (no double lines for cutters/plotters)
    const line = (a) => U.polylineD(a.pts, false);
    const outlines = arcs.map(line);
    const colourOutlines = geo.split ? arcs.filter((a) => a.l < 0 || a.r < 0 || color[a.l] !== color[a.r]).map(line) : null;
    return { colors, regions, outlines, colourOutlines, srcIdx };
  }

  async function run(input, o, progress, token) {
    const PBN = window.PBN;
    const { width: w, height: h } = input;
    const settings = makeSettings(o);
    progress('kmeans', 0);
    const quant = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(255) };
    if (o.matching === 'direct' && settings.kMeansColorRestrictions.length) {
      directMap(input, quant, settings.kMeansColorRestrictions, o.nearest);
    } else {
      await PBN.ColorReducer.applyKMeansClustering(input, quant, null, settings, (km) => {
        U.check(token);
        progress('kmeans', Math.min(0.99, km.currentIteration / settings.kMeansMaxIterations));
      });
    }
    U.check(token);
    const { cm, outsideIndex } = buildColorMap(quant, input.mask, w, h);
    speckFilter(cm.imgColorIndices.arr, w, h, outsideIndex, 3);
    await facetStages(cm, outsideIndex, settings, progress, token);
    const geo = { W: o.W, H: o.H, split: !!o.split, seed: o.seed, smoothing: settings.nrOfTimesToHalveBorderSegments, minArea: o.minAreaPx * (o.W / w) * (o.H / h),
      frame: PPN.frames.polygon(o.frame.shape, o.W, o.H, o.frame.opt) };
    const model = await toModel(cm, outsideIndex, geo, progress, token);

    // state kept for "merge colours" without redoing k-means
    const keep = { colors: cm.colorsByIndex, outsideIndex, settings, w, h };
    model.kind = 'organic';
    /** Merge colour `fi` into colour `ti` (indices of the current model) and rebuild the facets. */
    const mergeFn = async function (fi, ti, progress2, token2) {
      const ci = this.srcIdx[fi], tci = this.srcIdx[ti], base = this.__idx;
      if (ci === undefined || tci === undefined || ci === tci) return null;
      const cm2 = new PBN.ColorMapResult();
      const idx2 = new PBN.Uint8Array2D(keep.w, keep.h);
      for (let y = 0; y < keep.h; y++) for (let x = 0; x < keep.w; x++) { const v = base.get(x, y); idx2.set(x, y, v === ci ? tci : v); }
      cm2.imgColorIndices = idx2; cm2.colorsByIndex = keep.colors; cm2.width = keep.w; cm2.height = keep.h;
      const s2 = Object.assign(new PBN.Settings(), keep.settings, { narrowPixelStripCleanupRuns: Math.min(1, keep.settings.narrowPixelStripCleanupRuns) });
      await facetStages(cm2, keep.outsideIndex, s2, progress2 || (() => {}), token2);
      const m2 = await toModel(cm2, keep.outsideIndex, geo, progress2 || (() => {}), token2);
      m2.kind = 'organic'; m2.merge = mergeFn; m2.__idx = cm2.imgColorIndices;
      return m2;
    };
    model.merge = mergeFn;
    model.__idx = cm.imgColorIndices;
    return model;
  }

  PPN.organic = { run };
})(window.PPN = window.PPN || {});
