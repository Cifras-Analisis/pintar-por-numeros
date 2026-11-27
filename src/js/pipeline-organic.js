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
  function directMap(img, out, restrict) {
    const labs = restrict.map((c) => U.lab(c));
    const cache = new Map();
    const d = img.data, o = out.data;
    for (let p = 0; p < d.length; p += 4) {
      if (d[p + 3] === 0) continue;
      const key = ((d[p] >> 2) << 12) | ((d[p + 1] >> 2) << 6) | (d[p + 2] >> 2);
      let idx = cache.get(key);
      if (idx === undefined) {
        const lab = U.lab([d[p], d[p + 1], d[p + 2]]);
        let best = Infinity; idx = 0;
        for (let i = 0; i < labs.length; i++) { const dd = U.labDist2(lab, labs[i]); if (dd < best) { best = dd; idx = i; } }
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
    await PBN.FacetBorderTracer.buildFacetBorderPaths(facetResult, guard('trace'));
    await PBN.FacetBorderSegmenter.buildFacetBorderSegments(facetResult, settings.nrOfTimesToHalveBorderSegments, guard('segment'));
    await PBN.FacetLabelPlacer.buildFacetLabelBounds(facetResult, guard('labels'));
    return facetResult;
  }

  /** Converts facets to the shared result model (millimetres). */
  function toModel(facetResult, cm, outsideIndex, geo) {
    const w = cm.width, h = cm.height;
    const sx = geo.W / Math.max(1, w - 1), sy = geo.H / Math.max(1, h - 1);
    const pxArea = (geo.W / w) * (geo.H / h);
    // compact colour indices: only colours still used by inside facets
    const used = new Map();
    const colors = [];
    const srcIdx = [];
    const regions = [];
    const segSet = new Set();
    for (const f of facetResult.facets) {
      if (!f || f.color === outsideIndex || !f.borderSegments || f.borderSegments.length === 0) continue;
      let c = used.get(f.color);
      if (c === undefined) { c = colors.length; used.set(f.color, c); colors.push(cm.colorsByIndex[f.color]); srcIdx.push(f.color); } // same array object: palette edits write through
      const path = f.getFullPathFromBorderSegments(false).map((p) => [p.x * sx, p.y * sy]);
      if (path.length < 3) continue;
      let label = null;
      if (f.labelBounds) {
        const lb = f.labelBounds;
        label = { x: ((lb.minX + lb.maxX) / 2) * sx, y: ((lb.minY + lb.maxY) / 2) * sy, box: Math.max(0, Math.min((lb.maxX - lb.minX) * sx, (lb.maxY - lb.minY) * sy)) };
      }
      regions.push({ c, d: U.polylineD(path, true), area: f.pointCount * pxArea, label });
      for (const seg of f.borderSegments) segSet.add(seg.originalSegment);
    }
    // each shared border segment once (no double lines for cutters/plotters)
    const outlines = [];
    for (const s of segSet) {
      const pts = s.points.map((p) => [p.x * sx, p.y * sy]);
      if (pts.length >= 2) outlines.push(U.polylineD(pts, false));
    }
    return { colors, regions, outlines, srcIdx };
  }

  async function run(input, o, progress, token) {
    const PBN = window.PBN;
    const { width: w, height: h } = input;
    const settings = makeSettings(o);
    progress('kmeans', 0);
    const quant = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(255) };
    if (o.matching === 'direct' && settings.kMeansColorRestrictions.length) {
      directMap(input, quant, settings.kMeansColorRestrictions);
    } else {
      await PBN.ColorReducer.applyKMeansClustering(input, quant, null, settings, (km) => {
        U.check(token);
        progress('kmeans', Math.min(0.99, km.currentIteration / settings.kMeansMaxIterations));
      });
    }
    U.check(token);
    const { cm, outsideIndex } = buildColorMap(quant, input.mask, w, h);
    speckFilter(cm.imgColorIndices.arr, w, h, outsideIndex, 3);
    const facetResult = await facetStages(cm, outsideIndex, settings, progress, token);
    const geo = { W: o.W, H: o.H };
    const model = toModel(facetResult, cm, outsideIndex, geo);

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
      const fr = await facetStages(cm2, keep.outsideIndex, s2, progress2 || (() => {}), token2);
      const m2 = toModel(fr, cm2, keep.outsideIndex, geo);
      m2.kind = 'organic'; m2.merge = mergeFn; m2.__idx = cm2.imgColorIndices;
      return m2;
    };
    model.merge = mergeFn;
    model.__idx = cm.imgColorIndices;
    return model;
  }

  PPN.organic = { run };
})(window.PPN = window.PPN || {});
