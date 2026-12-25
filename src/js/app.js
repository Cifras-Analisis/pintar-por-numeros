/*
 * app.js — user interface wiring for "Pintar por números / Paint by numbers".
 * Original code for this project (MIT License, see LICENSE).
 * Security notes: no network APIs are used anywhere; user-provided text is only ever inserted with textContent;
 * generated SVG is parsed with DOMParser and contains only numbers, colours and our own labels.
 */
(function (PPN) {
  'use strict';
  const U = PPN.util, I = PPN.i18n;
  const T = (k, v) => I.t(k, v);
  const $ = (id) => document.getElementById(id);

  // ------------------------------------------------------------------ settings schema (also used to validate projects)
  const SHAPES = ['organic'].concat(PPN.tiles.SHAPES);
  const SCHEMA = {
    uiMode: { t: 'enum', v: ['auto', 'advanced'], d: 'auto' }, liveUpdate: { t: 'bool', d: true },
    pencils: { t: 'bool', d: false }, // colour with the 24 pencils instead of paint
    split: { t: 'bool', d: true }, // divide large areas of one colour so the uncoloured drawing gives fewer hints
    unit: { t: 'enum', v: ['mm', 'cm', 'm', 'in'], d: 'cm' },
    widthMm: { t: 'num', min: 10, max: 50000, d: 400 }, heightMm: { t: 'num', min: 10, max: 50000, d: 500 },
    frame: { t: 'enum', v: PPN.frames.SHAPES, d: 'rect' },
    radius: { t: 'num', min: 0, max: 100, d: 15 }, starPoints: { t: 'int', min: 3, max: 24, d: 5 }, starInner: { t: 'num', min: 15, max: 90, d: 45 },
    customShape: { t: 'pts', d: null }, // outline drawn in the crop editor, normalised to its bounding box
    fit: { t: 'enum', v: ['cover', 'contain'], d: 'cover' }, zoom: { t: 'num', min: 1, max: 10, d: 1 },
    panX: { t: 'num', min: -1, max: 1, d: 0 }, panY: { t: 'num', min: -1, max: 1, d: 0 }, bg: { t: 'color', d: '#ffffff' },
    brightness: { t: 'num', min: -100, max: 100, d: 0 }, contrast: { t: 'num', min: -100, max: 100, d: 0 }, saturation: { t: 'num', min: -100, max: 100, d: 0 },
    soften: { t: 'num', min: 0, max: 8, d: 1 }, detail: { t: 'int', min: 300, max: 2500, d: 1000 },
    colors: { t: 'int', min: 2, max: 150, d: 16 }, paletteMode: { t: 'enum', v: ['auto', 'preset', 'custom', 'picker'], d: 'auto' },
    preset2: { t: 'enum', v: PPN.palette.PRESET_IDS, d: 'basic24' }, presetCount: { t: 'int', min: 2, max: 150, d: 12 },
    matching: { t: 'enum', v: ['kmeans', 'direct'], d: 'kmeans' }, colorSpace: { t: 'enum', v: ['lab', 'rgb', 'hsl'], d: 'lab' },
    sort: { t: 'enum', v: ['area', 'hue', 'light'], d: 'area' }, seed: { t: 'int', min: 1, max: 999999, d: 1 },
    shape: { t: 'enum', v: SHAPES, d: 'organic' }, tileMm: { t: 'num', min: 0.5, max: 2000, d: 10 },
    merge: { t: 'bool', d: true }, despeckle: { t: 'int', min: 0, max: 50, d: 2 }, edge: { t: 'enum', v: ['clip', 'whole'], d: 'clip' },
    edgeFocus: { t: 'num', min: 0, max: 100, d: 50 }, relax: { t: 'int', min: 0, max: 5, d: 1 },
    minRegionMm: { t: 'num', min: 0.5, max: 500, d: 4 }, maxRegions: { t: 'int', min: 0, max: 50000, d: 0 },
    smoothing: { t: 'int', min: 0, max: 6, d: 2 }, cleanupRuns: { t: 'int', min: 0, max: 6, d: 3 }, largeToSmall: { t: 'bool', d: true },
    showNumbers: { t: 'bool', d: true }, minFont: { t: 'num', min: 0.5, max: 200, d: 1.6 }, maxFont: { t: 'num', min: 1, max: 500, d: 4.5 },
    labelTint: { t: 'bool', d: true }, // numbers in a pale version of the colour of their area
    labelColor: { t: 'color', d: '#8c8c8c' }, lineColor: { t: 'color', d: '#5a5a5a' }, lineWidth: { t: 'num', min: 0.02, max: 10, d: 0.25 },
    frameWidth: { t: 'num', min: 0.05, max: 10, d: 0.5 }, frameLine: { t: 'bool', d: true }, autoContrast: { t: 'bool', d: true },
    coverage: { t: 'num', min: 10, max: 1000, d: 100 }, coats: { t: 'int', min: 1, max: 10, d: 2 }, margin: { t: 'num', min: 0, max: 100, d: 10 },
    legendInSvg: { t: 'bool', d: false }, cutColor: { t: 'color', d: '#ff0000' }, pngDpi: { t: 'enum', v: ['72', '100', '150', '200', '300', '600'], d: '150' },
    projImage: { t: 'bool', d: true },
    pdfContent: { t: 'enum', v: ['template', 'colored'], d: 'template' }, pdfLegend: { t: 'bool', d: true }, pdfMix: { t: 'bool', d: true },
    mixMax: { t: 'int', min: 1, max: 4, d: 4 }, mixMinMl: { t: 'num', min: 0.1, max: 1000, d: 1 },
    posterPaper: { t: 'enum', v: Object.keys(PPN.poster.PAPERS), d: 'A4' }, posterOrient: { t: 'enum', v: ['portrait', 'landscape'], d: 'portrait' },
    posterMargin: { t: 'num', min: 0, max: 50, d: 8 }, posterOverlap: { t: 'num', min: 0, max: 50, d: 10 }, posterContent: { t: 'enum', v: ['template', 'colored'], d: 'template' },
  };
  const S = {};
  for (const k of Object.keys(SCHEMA)) S[k] = SCHEMA[k].d;
  const GEOMETRY_KEYS = new Set(['widthMm', 'heightMm', 'frame', 'radius', 'starPoints', 'starInner', 'customShape', 'fit', 'zoom', 'panX', 'panY', 'bg', 'brightness', 'contrast', 'saturation', 'soften', 'detail',
    'colors', 'paletteMode', 'preset2', 'presetCount', 'matching', 'colorSpace', 'seed', 'shape', 'tileMm', 'merge', 'split', 'pencils', 'despeckle', 'edge', 'edgeFocus', 'relax',
    'minRegionMm', 'maxRegions', 'smoothing', 'cleanupRuns', 'largeToSmall']);
  const STYLE_KEYS = new Set(['showNumbers', 'minFont', 'maxFont', 'labelTint', 'labelColor', 'lineColor', 'lineWidth', 'frameWidth', 'frameLine', 'autoContrast']);
  const SIZE_PRESETS = [['custom'], ['20x30', 200, 300], ['30x40', 300, 400], ['40x50', 400, 500], ['50x70', 500, 700], ['60x80', 600, 800],
    ['70x100', 700, 1000], ['100x150', 1000, 1500], ['A4', 210, 297], ['A3', 297, 420], ['A2', 420, 594], ['mural', 2000, 3000]];
  const RAMP_PRESETS = new Set(['gray', 'sepia', 'warm', 'cool']);

  const state = {
    bmp: null, imgW: 0, imgH: 0, origComposed: null, composed: null,
    result: null, numbering: null, busy: false, token: null, history: [], picker: [], outdated: false,
    view: { k: 1, x: 0, y: 0, base: 1 }, customList: [],
    stats: null, colorsTouched: false, autoNotes: null,
    pencils: PPN.pencils.defaults(), mixPaints: PPN.mixing.defaultPaints('basic'), mixCache: new Map(), mixDirty: true, mixRes: null, mixJob: null,
  };

  // ------------------------------------------------------------------ messages & progress
  function msg(text, kind) { const m = $('msg'); m.textContent = text || ''; m.className = 'msg' + (kind ? ' ' + kind : ''); }
  function errText(e) { return e && e.i18n ? T(e.i18n) : T('err.generic', { m: (e && e.message) || String(e) }); }
  let lastProg = 0;
  function progress(stage, p) {
    const now = performance.now();
    if (now - lastProg < 60 && p < 1) return;
    lastProg = now;
    $('progressText').textContent = T('st.' + stage) + (p > 0 ? ' · ' + Math.round(U.clamp(p, 0, 1) * 100) + ' %' : '');
    $('progressBar').style.width = Math.round(U.clamp(p, 0, 1) * 100) + '%';
  }
  function setBusy(b) {
    state.busy = b;
    $('btnGenerate').disabled = b; $('btnCancel').disabled = !b; $('progress').hidden = !b;
    document.querySelectorAll('.exp, #btnPrint, #btnSaveProject, #btnSavePdf, #btnPrintReal').forEach((x) => { x.disabled = b; });
  }

  // ------------------------------------------------------------------ settings <-> UI
  const unitStep = { mm: 1, cm: 0.1, m: 0.001, in: 0.01 };
  function fmtUnit(mm) { const v = U.fromMm(mm, S.unit); return +v.toFixed(S.unit === 'm' ? 4 : S.unit === 'mm' ? 1 : 3); }
  function writeUI() {
    // pencils or paint: the same tab, exports and legend, with their own wording
    if (I.setVariant(S.pencils ? 'pen' : '')) {
      document.body.classList.toggle('pencils', S.pencils);
      showIf('.pen-only', S.pencils);
      state.mixRes = null; mixesChanged(true);
      setLang(I.lang); // rewrites every text and calls writeUI again
      return;
    }
    for (const k of Object.keys(SCHEMA)) {
      const el = $(k);
      if (!el) continue;
      if (el.type === 'checkbox') el.checked = !!S[k]; else el.value = String(S[k]);
    }
    $('width').value = fmtUnit(S.widthMm); $('height').value = fmtUnit(S.heightMm);
    $('width').step = $('height').step = unitStep[S.unit];
    refreshOutputs(); refreshVisibility(); refreshInfo();
  }
  function readInput(k, el) {
    const spec = SCHEMA[k];
    let v;
    if (spec.t === 'bool') v = el.checked;
    else if (spec.t === 'num' || spec.t === 'int') { v = parseFloat(el.value); if (!isFinite(v)) return; v = U.clamp(spec.t === 'int' ? Math.round(v) : v, spec.min, spec.max); }
    else if (spec.t === 'color') { if (!/^#[0-9a-f]{6}$/i.test(el.value)) return; v = el.value.toLowerCase(); }
    else { if (!spec.v.includes(el.value)) return; v = el.value; }
    S[k] = v;
  }
  function refreshOutputs() {
    document.querySelectorAll('label.range output').forEach((o) => {
      const inp = $(o.getAttribute('for'));
      if (!inp) return;
      let v = +inp.value;
      if (inp.id === 'zoom') v = v.toFixed(2) + '×'; else if (inp.id === 'edgeFocus') v = v + ' %'; else if (inp.id === 'detail') v = v + ' px'; else if (inp.id === 'colors' && S.pencils) v = '🔒'; else if (inp.id === 'panX' || inp.id === 'panY') v = v.toFixed(2);
      o.textContent = v;
    });
  }
  function showIf(sel, cond) { document.querySelectorAll(sel).forEach((e) => { e.hidden = !cond; }); }
  function refreshVisibility() {
    showIf('.opt-roundrect', S.frame === 'roundrect'); showIf('.opt-star', S.frame === 'star');
    $('presetCount').disabled = S.pencils; $('colorsRow').classList.toggle('locked', S.pencils); $('labelColor').disabled = S.labelTint;
    $('colors').disabled = S.pencils; // the box decides: as many of its colours as the photo needs
    showIf('.mode-preset', S.paletteMode === 'preset'); showIf('.opt-ramp', S.paletteMode === 'preset' && RAMP_PRESETS.has(S.preset2));
    showIf('.mode-custom', S.paletteMode === 'custom'); showIf('.mode-picker', S.paletteMode === 'picker'); showIf('.mode-restricted', S.paletteMode !== 'auto');
    const tiles = S.shape !== 'organic', circles = S.shape.startsWith('circles'), seeds = S.shape === 'voronoi' || S.shape === 'lowpoly';
    showIf('.mode-tiles', tiles); showIf('.mode-organic', !tiles); showIf('.mode-merge', tiles && !circles);
    showIf('.mode-edge', tiles && S.shape !== 'voronoi'); showIf('.mode-seeds', seeds); showIf('.mode-voronoi', S.shape === 'voronoi');
    $('tileLabel').textContent = T(circles ? 'shape.dotSize' : seeds ? 'shape.cellSize' : 'shape.size');
    $('drop').classList.toggle('has-image', !!state.bmp);
  }
  function refreshInfo() {
    const W = S.widthMm, H = S.heightMm;
    const o = Math.abs(W - H) < 0.5 ? T('size.squareO') : H > W ? T('size.portrait') : T('size.landscape');
    const area = W * H / 1e6;
    $('sizeInfo').textContent = T('size.info', { w: I.num(fmtUnit(W), 3) + ' ' + S.unit, h: I.num(fmtUnit(H), 3) + ' ' + S.unit, o, a: area >= 0.1 ? I.num(area, 2) + ' m²' : I.num(area * 1e4, 0) + ' cm²' });
    if (S.shape !== 'organic') {
      const est = PPN.tiles.estimate(S.shape, W, H, S.tileMm);
      $('tileInfo').textContent = T('shape.tileInfo', { n: I.num(est) }) + (est > 80000 ? ' · ' + T('shape.tooMany', { max: I.num(80000) }) : '');
      $('tileInfo').classList.toggle('err', est > 80000);
    }
    const ps = PPN.render.pngSize(W, H, +S.pngDpi);
    refreshPdfInfo();
    $('pngInfo').textContent = T('exp.pngInfo', { w: I.num(ps.w), h: I.num(ps.h), dpi: +S.pngDpi }) + (ps.reduced ? ' ' + T('exp.pngReduced', { dpi: ps.dpi }) : '');
    const list = parseCustom(true);
    $('customCount').textContent = T('col.customCount', { n: list ? list.length : 0 });
    refreshPoster();
  }

  function refreshPdfInfo() {
    const pw = state.result ? state.result.W : S.widthMm, ph = state.result ? state.result.H : S.heightMm;
    $('pdfInfo').textContent = T('exp.pdfInfo', { size: `${I.num(fmtUnit(pw), 3)} × ${I.num(fmtUnit(ph), 3)} ${S.unit}` }) + (Math.max(pw, ph) > PPN.pdf.MAX_MM ? ' ' + T('exp.pdfBig') : '');
  }
  function fillSelect(sel, items) {
    const cur = sel.value;
    sel.replaceChildren(...items.map(([v, label]) => U.el('option', { value: v, text: label })));
    if (items.some(([v]) => v === cur)) sel.value = cur;
  }
  function fillDynamicSelects() {
    fillSelect($('frame'), PPN.frames.SHAPES.map((s) => [s, T('frame.' + s)]));
    fillSelect($('shape'), SHAPES.map((s) => [s, T('shp.' + s)]));
    fillSelect($('preset2'), PPN.palette.PRESET_IDS.map((s) => [s, T('pre.' + s)]));
    fillSelect($('preset'), SIZE_PRESETS.map(([id, w, h]) => [id, id === 'custom' ? T('size.custom') : id === 'mural' ? T('size.mural') + ' 2 × 3 m' : /^A\d/.test(id) ? `${id} (${w / 10} × ${h / 10} cm)` : `${w / 10} × ${h / 10} cm`]));
    const match = SIZE_PRESETS.find(([id, w, h]) => w && ((Math.abs(w - S.widthMm) < 0.5 && Math.abs(h - S.heightMm) < 0.5) || (Math.abs(h - S.widthMm) < 0.5 && Math.abs(w - S.heightMm) < 0.5)));
    $('preset').value = match ? match[0] : 'custom';
  }

  // ------------------------------------------------------------------ palettes
  function parseCustom(silent) {
    const txt = $('customPalette').value;
    if (!txt.trim()) return [];
    try { return PPN.palette.parsePalette(txt, 'list.txt'); } catch (e) { if (!silent) throw e; return null; }
  }
  function restriction(input) {
    // test pictures have a known list of colours: use exactly those
    if (state.sample && S.paletteMode === 'auto') {
      const P = S.pencils && state.pencils.some((p) => p.on) ? PEN.prepare(state.pencils) : null;
      return [...new Set(state.sample.map((h) => (P ? PEN.solve(U.parseHex(h), P).mix : h)))].map(U.parseHex);
    }
    // pencils: the colours of the box this photo needs; a palette chosen by the user is changed for its closest pencils
    if (S.pencils && state.pencils.some((p) => p.on)) {
      const P = PEN.prepare(state.pencils);
      if (S.paletteMode !== 'auto') return [...new Set(chosenPalette().map((c) => PEN.solve(c, P).mix))].map(U.parseHex);
      const near = nearestPencil(P.map((x) => U.parseHex(x.mix))), w = new Array(P.length).fill(0), seen = new Map();
      const { data, mask } = input, step = Math.max(1, Math.floor(data.length / 4 / 60000));
      for (let i = 0; i < data.length / 4; i += step) {
        if (mask && !mask[i]) continue;
        const c = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]], key = c.map((v) => v >> 2).join();
        let k = seen.get(key); if (k === undefined) seen.set(key, k = near(c));
        w[k]++;
      }
      return PEN.choose(P, w).map((x) => U.parseHex(x.mix));
    }
    return S.paletteMode === 'auto' ? null : chosenPalette();
  }
  /** The closest pencil by CIEDE2000, or undefined (the usual Lab distance) with paint. */
  function nearestPencil(restrict) {
    if (!S.pencils || !restrict || !state.pencils.some((p) => p.on)) return undefined;
    const labs = restrict.map(MIX.labRgb);
    return (c) => { const t = MIX.labRgb(c); let b = 0, bd = Infinity; labs.forEach((l, i) => { const d = MIX.deltaE2000(t, l); if (d < bd) { bd = d; b = i; } }); return b; };
  }
  function chosenPalette() {
    let list;
    if (S.paletteMode === 'preset') list = PPN.palette.preset(S.preset2, S.presetCount);
    else if (S.paletteMode === 'custom') list = parseCustom(false);
    else list = state.picker.map((hex) => ({ hex }));
    const rgb = (list || []).map((c) => U.parseHex(c.hex)).filter(Boolean);
    if (!rgb.length) throw Object.assign(new Error('empty'), { i18n: 'err.needPalette' });
    return rgb;
  }
  function renderPicker() {
    $('pickerChips').replaceChildren(...state.picker.map((hex, i) => {
      const b = U.el('button', { type: 'button', class: 'chip', title: hex + ' ×', 'aria-label': hex });
      b.style.background = hex;
      b.addEventListener('click', () => { state.picker.splice(i, 1); renderPicker(); markOutdated(); });
      return b;
    }));
  }

  // ------------------------------------------------------------------ image loading & original preview
  async function loadImage(file) {
    try {
      const bmp = await PPN.prep.loadFile(file);
      // a new photo starts uncropped (a hand-drawn outline is kept and placed over the whole photo)
      S.zoom = 1; S.panX = 0; S.panY = 0;
      setImage(bmp);
    } catch (e) { msg(errText(e), 'err'); }
  }
  /** One of the test pictures, at a size that fits on an A4 or Letter sheet, generated straight away. */
  async function loadSample(id) {
    if (state.busy) return;
    try {
      const { canvas, colors } = PPN.samples.draw(id);
      const bmp = await createImageBitmap(canvas);
      Object.assign(S, { widthMm: 180, heightMm: 240, frame: 'rect', zoom: 1, panX: 0, panY: 0, paletteMode: 'auto' });
      state.colorsTouched = false;
      setImage(bmp, colors);
      selectTab('result');
      await generate();
    } catch (e) { console.error(e); msg(errText(e), 'err'); }
  }
  function renderSamples() {
    $('sampleList').replaceChildren(...PPN.samples.IDS.map((id) => {
      const b = U.el('button', { type: 'button' }, PPN.samples.draw(id, 120).canvas, U.el('span', { text: T('smp.' + id) }), U.el('small', { text: T('smp.n', { n: PPN.samples.count(id) }) }));
      b.addEventListener('click', () => loadSample(id));
      return b;
    }));
  }
  function setImage(bmp, sample) {
    state.sample = sample || null; // colours of a test picture
    if (state.bmp && state.bmp.close) state.bmp.close();
    state.bmp = bmp; state.imgW = bmp.width; state.imgH = bmp.height;
    // a new photo invalidates the previous design
    state.result = null; state.numbering = null; state.history = []; state.outdated = false; state.composed = null;
    state.cmpOn = false; applyCompare();
    $('imgInfo').textContent = T('img.loaded', { w: bmp.width, h: bmp.height });
    $('drop').querySelector('.drop-title').textContent = T('img.change');
    drawThumb();
    // downscaled copy for the crop editor (keeps dragging smooth with large photos)
    const cs = Math.min(1, 2048 / Math.max(bmp.width, bmp.height));
    const cc = document.createElement('canvas');
    cc.width = Math.max(1, Math.round(bmp.width * cs)); cc.height = Math.max(1, Math.round(bmp.height * cs));
    cc.getContext('2d').drawImage(bmp, 0, 0, cc.width, cc.height);
    if (cropper) cropper.setImage(cc, bmp.width, bmp.height);
    state.stats = PPN.autotune.analyze(bmp);
    if (S.uiMode === 'auto' && !state.colorsTouched) S.colors = PPN.autotune.suggestColors(state.stats);
    if (sample) S.colors = sample.length;
    if (S.uiMode === 'auto') applyAuto(); else writeUI();
    renderPalette(); renderStats();
    refreshCropUi();
    selectTab('crop');
    msg(T('msg.photoReady'), 'ok');
    updateOriginal(true);
  }
  function drawThumb() {
    const c = $('thumb'), b = state.bmp;
    if (!b) { c.hidden = true; return; }
    const s = Math.min(1, 480 / Math.max(b.width, b.height));
    c.width = Math.max(1, Math.round(b.width * s)); c.height = Math.max(1, Math.round(b.height * s));
    c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
    c.hidden = false;
  }
  let origTimer = 0;
  function updateOriginal(now) {
    clearTimeout(origTimer);
    origTimer = setTimeout(() => {
      if (!state.bmp) return;
      try {
        const L = layout();
        const comp = PPN.prep.compose(state.bmp, L, Object.assign(adjust(), { detail: Math.min(S.detail, 900) }));
        state.origComposed = comp; state.origLayout = L;
        drawOriginal(comp, L, $('origCanvas'));
        if (!state.result) showPhotoPreview();
      } catch (e) { msg(errText(e), 'err'); }
    }, now ? 0 : 120);
  }
  /** Before the first "Generate": show the framed photo in the main preview. */
  function showPhotoPreview() {
    if (state.result || !state.origComposed) return;
    $('emptyState').hidden = true; $('stage').hidden = false;
    $('svgHost').replaceChildren(); $('svgHost').style.clipPath = '';
    drawOriginal(state.origComposed, state.origLayout, $('cmpCanvas'));
    fitView();
  }
  function drawOriginal(comp, L, c) {
    const src = comp.canvas;
    c.width = src.width; c.height = src.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(src, 0, 0);
    // dim outside the frame (even-odd: rectangle minus frame)
    const p = new Path2D(); p.rect(0, 0, L.W, L.H); p.addPath(new Path2D(PPN.frames.pathD(L.frame.shape, L.W, L.H, L.frame.opt)));
    ctx.save(); ctx.scale(src.width / L.W, src.height / L.H);
    ctx.fillStyle = 'rgba(20,15,10,0.55)'; ctx.fill(p, 'evenodd');
    ctx.strokeStyle = '#c2410c'; ctx.lineWidth = Math.max(L.W, L.H) / 300;
    ctx.stroke(new Path2D(PPN.frames.pathD(L.frame.shape, L.W, L.H, L.frame.opt)));
    ctx.restore();
  }
  function layout() {
    return { W: S.widthMm, H: S.heightMm, frame: { shape: S.frame, opt: { radius: S.radius, starPoints: S.starPoints, starInner: S.starInner, points: S.customShape } }, fit: S.fit, zoom: S.zoom, panX: S.panX, panY: S.panY, bg: S.bg };
  }
  function adjust() { return { brightness: S.brightness, contrast: S.contrast, saturation: S.saturation, soften: S.soften, detail: S.detail }; }

  // ------------------------------------------------------------------ crop editor (move / resize the frame, draw an outline)
  let cropper = null;
  const cropVisible = () => !$('tab-crop').hidden;
  function sizeText() { return `${I.num(fmtUnit(S.widthMm), 3)} × ${I.num(fmtUnit(S.heightMm), 3)} ${S.unit}`; }
  function cropInfoText() {
    if (!state.bmp) return '';
    const R = PPN.crop.windowRect(state.imgW, state.imgH, layout());
    return T('crop.info', { w: I.num(Math.round(Math.min(R.w, state.imgW))), h: I.num(Math.round(Math.min(R.h, state.imgH))), size: sizeText() });
  }
  function refreshCropUi() {
    if (!cropper) return;
    const tool = cropper.tool, n = cropper.drawing;
    document.querySelectorAll('.crop-tool').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === tool)));
    $('cropHelp').textContent = T(tool === 'free' ? 'crop.helpFree' : tool === 'poly' ? 'crop.helpPoly' : 'crop.helpMove');
    $('btnPolyUndo').hidden = !(tool === 'poly' && n > 0);
    $('btnPolyClose').hidden = !(tool === 'poly' && n >= 3);
    $('btnCropClear').hidden = S.frame !== 'custom';
    $('btnCropReset').hidden = tool !== 'move';
    const wasHidden = $('cropCanvas').hidden;
    $('cropEmpty').hidden = !!state.bmp; $('cropCanvas').hidden = !state.bmp;
    $('cropInfo').textContent = cropInfoText();
    if (wasHidden && state.bmp && cropVisible()) cropper.redraw();
  }
  function initCrop() {
    cropper = PPN.crop.create($('cropCanvas'), {
      layout,
      onMove(v, final) {
        S.zoom = U.clamp(+v.zoom.toFixed(4), 1, SCHEMA.zoom.max); S.panX = U.clamp(+v.panX.toFixed(4), -1, 1); S.panY = U.clamp(+v.panY.toFixed(4), -1, 1);
        for (const k of ['zoom', 'panX', 'panY']) $(k).value = String(S[k]);
        refreshOutputs();
        $('cropInfo').textContent = cropInfoText();
        if (final) onSettingChange('zoom');
      },
      onShape(res) {
        // the artwork takes the proportion of the drawn outline and keeps its longer side
        const long = Math.max(S.widthMm, S.heightMm);
        S.widthMm = U.clamp(Math.round(res.A >= 1 ? long : long * res.A), SCHEMA.widthMm.min, SCHEMA.widthMm.max);
        S.heightMm = U.clamp(Math.round(res.A >= 1 ? long / res.A : long), SCHEMA.heightMm.min, SCHEMA.heightMm.max);
        S.customShape = res.points; S.frame = 'custom'; S.fit = 'cover';
        S.zoom = U.clamp(res.zoom, 1, SCHEMA.zoom.max); S.panX = res.panX; S.panY = res.panY;
        fillDynamicSelects(); onSettingChange('frame');
        msg(T('crop.shapeDone', { size: sizeText() }), 'ok');
      },
      onError(k) { msg(T(k), 'err'); },
      onState: refreshCropUi,
    });
    document.querySelectorAll('.crop-tool').forEach((b) => b.addEventListener('click', () => {
      cropper.setTool(b.dataset.tool);
      if (b.dataset.tool !== 'move') $('cropCanvas').focus({ preventScroll: true });
    }));
    $('btnPolyClose').addEventListener('click', () => cropper.finish());
    $('btnPolyUndo').addEventListener('click', () => cropper.undoPoint());
    $('btnCropReset').addEventListener('click', () => { S.zoom = 1; S.panX = 0; S.panY = 0; onSettingChange('zoom'); });
    $('btnCropClear').addEventListener('click', () => { S.frame = 'rect'; S.customShape = null; fillDynamicSelects(); onSettingChange('frame'); });
    $('btnOpenCrop').addEventListener('click', () => { selectTab('crop'); if (!state.bmp) msg(T('msg.noImage'), 'err'); });
    $('thumb').addEventListener('click', () => selectTab('crop'));
    if (window.ResizeObserver) new ResizeObserver(() => { if (cropVisible()) cropper.redraw(); }).observe($('cropView'));
    refreshCropUi();
  }

  // ------------------------------------------------------------------ automatic mode
  /** Derives every advanced setting from the photo analysis and the four user choices. */
  function applyAuto() {
    if (!state.stats) { renderAutoSummary(); return; }
    const d = PPN.autotune.derive(state.stats, { W: S.widthMm, H: S.heightMm, colors: S.colors, shape: S.shape, flat: !!state.sample });
    Object.assign(S, d.values);
    state.autoNotes = d.notes;
    writeUI();
    renderAutoSummary();
  }
  function renderAutoSummary() {
    const ul = $('autoSummary');
    if (!state.autoNotes) { ul.replaceChildren(U.el('li', { class: 'muted', text: T('auto.waiting') })); return; }
    const lines = [[ 'auto.colorsSuggested', { n: S.colors } ]].concat(state.autoNotes);
    ul.replaceChildren(...lines.map(([k, v]) => {
      const vars = {};
      for (const key of Object.keys(v)) vars[key] = typeof v[key] === 'number' ? I.num(v[key], 2) : v[key];
      return U.el('li', { text: T(k, vars) });
    }));
  }
  function setUiMode(mode) {
    S.uiMode = mode === 'advanced' ? 'advanced' : 'auto';
    U.storeSet('ppn.mode', S.uiMode);
    document.body.classList.toggle('ui-auto', S.uiMode === 'auto');
    $('modeAuto').setAttribute('aria-checked', String(S.uiMode === 'auto'));
    $('modeAdv').setAttribute('aria-checked', String(S.uiMode === 'advanced'));
    if (S.uiMode === 'auto') { applyAuto(); updateOriginal(); }
  }

  // ------------------------------------------------------------------ (i) info icons + tooltip
  const TIP_IDS = ['unit', 'preset', 'width', 'height', 'btnSwap', 'btnRatio', 'frame', 'radius', 'starPoints', 'starInner', 'fit', 'bg', 'zoom', 'panX', 'panY',
    'brightness', 'contrast', 'saturation', 'soften', 'detail', 'colors', 'paletteMode', 'preset2', 'presetCount', 'customPalette', 'matching', 'colorSpace', 'sort', 'seed',
    'shape', 'tileMm', 'merge', 'despeckle', 'edge', 'edgeFocus', 'relax', 'minRegionMm', 'maxRegions', 'smoothing', 'cleanupRuns', 'largeToSmall',
    'showNumbers', 'minFont', 'maxFont', 'labelTint', 'labelColor', 'lineColor', 'lineWidth', 'frameWidth', 'frameLine', 'autoContrast', 'coverage', 'coats', 'margin',
    'legendInSvg', 'cutColor', 'pngDpi', 'projImage', 'posterPaper', 'posterOrient', 'posterMargin', 'posterOverlap', 'posterContent', 'btnCompare', 'liveUpdate', 'split', 'pencils', 'btnOpenCrop', 'mixMax', 'mixMinMl', 'pdfContent', 'pdfLegend', 'pdfMix', 'btnSavePdf', 'btnPrintReal'];
  function initTips() {
    const tip = $('tooltip');
    let current = null;
    const show = (icon) => {
      current = icon;
      tip.textContent = T('tip.' + icon.dataset.tip);
      tip.hidden = false;
      const r = icon.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
      let x = r.left + r.width / 2 - tw / 2, y = r.bottom + 8;
      x = U.clamp(x, 8, window.innerWidth - tw - 8);
      if (y + th > window.innerHeight - 8) y = r.top - th - 8;
      tip.style.left = Math.round(x) + 'px'; tip.style.top = Math.round(Math.max(8, y)) + 'px';
    };
    const hide = () => { current = null; tip.hidden = true; };
    for (const id of TIP_IDS) {
      const el = $(id);
      if (!el) continue;
      const icon = U.el('span', { class: 'info', tabindex: '0', role: 'button', 'data-tip': id, 'aria-label': T('info.aria') }, 'i');
      icon.addEventListener('mouseenter', () => show(icon));
      icon.addEventListener('mouseleave', hide);
      icon.addEventListener('focus', () => show(icon));
      icon.addEventListener('blur', hide);
      // inside a <label>, a click would toggle/focus the control: keep it for the tooltip instead (touch screens)
      icon.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (current === icon) hide(); else show(icon); });
      icon.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
      if (el.tagName === 'BUTTON') { el.after(icon); continue; }
      const label = el.closest('label');
      if (!label) continue;
      const span = label.querySelector(':scope > span');
      if (!span) { label.append(icon); continue; }
      // keep text + icon together as one grid/flex item; the text span keeps its data-i18n
      const wrap = U.el('span', { class: 'lbl' });
      span.replaceWith(wrap); wrap.append(span, icon);
    }
    window.addEventListener('scroll', hide, true);
  }
  function selectTab(name) {
    document.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
    document.querySelectorAll('.tabpanel').forEach((p) => { p.hidden = p.id !== 'tab-' + name; });
    if (name === 'result') requestAnimationFrame(fitView);
    if (name === 'poster') refreshPoster();
    if (name === 'crop' && cropper) requestAnimationFrame(() => { cropper.redraw(); refreshCropUi(); });
    if (name === 'mix') { if (state.mixDirty || !state.mixRes) computeMixes(); else renderMixes(); }
  }

  // ------------------------------------------------------------------ generation
  async function generate(live) {
    live = live === true;
    if (state.busy) { if (live) { state.pendingRegen = true; if (state.token) state.token.cancelled = true; } return; }
    if (!state.bmp) { msg(T('msg.noImage'), 'err'); return; }
    if (!live && (cropVisible() || !$('tab-original').hidden)) selectTab('result');
    if (S.uiMode === 'auto') applyAuto();
    const prev = state.result;
    setBusy(true); msg(live ? T('msg.updating') : '');
    const token = state.token = new U.CancelToken();
    const t0 = performance.now();
    try {
      progress('compose', 0);
      await U.delay(30);
      const L = layout();
      const comp = PPN.prep.compose(state.bmp, L, adjust());
      state.composed = comp;
      const restrict = restriction(comp.input);
      const common = { W: L.W, H: L.H, colors: S.colors, colorSpace: { rgb: 0, hsl: 1, lab: 2 }[S.colorSpace], restrict, nearest: nearestPencil(restrict), matching: (S.pencils || state.sample) && restrict ? 'direct' : S.matching, seed: S.seed, frame: L.frame, split: S.split };
      let result;
      if (S.shape === 'organic') {
        const pxPerMm = comp.input.width / L.W;
        const dPx = S.minRegionMm * pxPerMm;
        result = await PPN.organic.run(comp.input, Object.assign(common, {
          minAreaPx: Math.max(1, Math.PI / 4 * dPx * dPx), maxRegions: S.maxRegions, cleanupRuns: S.cleanupRuns, smoothing: S.smoothing, largeToSmall: S.largeToSmall,
        }), progress, token);
      } else {
        result = await PPN.tiles.run(comp.input, Object.assign(common, {
          shape: S.shape, size: S.tileMm, frame: L.frame, edge: S.edge, merge: S.merge, despeckle: S.despeckle, edgeFocus: S.edgeFocus / 100, relax: S.relax,
        }), progress, token);
      }
      progress('render', 1);
      Object.assign(result, { W: L.W, H: L.H, frame: L.frame, shape: S.shape, edge: S.edge, ms: performance.now() - t0 });
      state.result = result; state.history = []; state.outdated = false;
      renumber();
      drawCompare();
      // keep the user's zoom while updating live, unless the size changed
      if (!live || !prev || prev.W !== result.W || prev.H !== result.H) fitView();
      renderAll();
      msg(T('msg.done', { s: I.num(result.ms / 1000, 1), r: I.num(result.regions.length), c: result.colors.length }), 'ok');
    } catch (e) {
      if (e && e.cancelled) { if (!state.pendingRegen) msg(T('msg.cancelled')); } else { console.error(e); msg(errText(e), 'err'); }
    } finally {
      setBusy(false);
      if (state.pendingRegen) { state.pendingRegen = false; setTimeout(() => generate(true), 0); }
    }
  }
  function renumber() {
    const r = state.result;
    // pencils: the number is the pencil's place in the box, plus a letter when it is not pressed hard (12, 12M, 12S)
    if (S.pencils && state.pencils.some((p) => p.on)) {
      const shade = pencilShade(), white = state.pencils.findIndex((p) => p.id === 'blanco');
      const at = r.colors.map((c) => { const q = shade(U.hex(c)); return q ? [q.i + 1, q.level] : [white + 1, 2]; });
      state.numbering = { order: at.map((x, i) => i).sort((a, b) => at[a][0] - at[b][0] || at[b][1] - at[a][1]), num: at.map(([n, l]) => n + PEN.LETTERS[l]) };
      return;
    }
    const areas = new Float64Array(r.colors.length);
    for (const g of r.regions) areas[g.c] += g.area;
    state.numbering = PPN.palette.numbering(r.colors, areas, S.sort);
  }
  let liveTimer = 0;
  /** A setting that changes the design was edited: recompute live, or tell the user to press Generate. */
  function markOutdated() {
    if (!state.result) return;
    if (S.liveUpdate) {
      clearTimeout(liveTimer);
      liveTimer = setTimeout(() => generate(true), 650);
      return;
    }
    if (!state.busy) { state.outdated = true; msg(T('msg.outdated')); }
  }

  // ------------------------------------------------------------------ rendering
  function styleOpts(extra) {
    return Object.assign({
      W: state.result.W, H: state.result.H, frame: state.result.frame, numbering: state.numbering,
      lineColor: S.lineColor, lineWidth: S.lineWidth, labelColor: S.labelColor, labelTint: S.labelTint, minFont: S.minFont, maxFont: Math.max(S.minFont, S.maxFont),
      frameColor: '#222222', frameWidth: S.frameWidth, autoContrast: false,
      clip: state.result.kind === 'organic' || (state.result.kind === 'circles' && state.result.edge === 'clip'),
      title: T('app.title'), pencil: S.pencils ? { shade: pencilShade() } : null,
    }, extra || {});
  }
  /** hex of a design colour -> { hex: the closest pencil's own colour, level, i }, or null for white paper. */
  function pencilShade() {
    if (!state.pencils.some((p) => p.on)) return (hex) => ({ hex, level: 2, i: -1 });
    const P = PEN.prepare(state.pencils), map = new Map();
    return (hex) => {
      if (!map.has(hex)) { const l = PEN.solve(U.parseHex(hex), P).layers[0]; map.set(hex, l ? { hex: state.pencils[l.i].hex, level: l.level, i: l.i } : null); }
      return map.get(hex);
    };
  }
  /** The whole box, with the numbers that use each pencil: [{ p, nums }]. */
  function pencilBox() {
    const shade = pencilShade(), nums = state.pencils.map(() => []), white = state.pencils.findIndex((p) => p.id === 'blanco');
    for (const row of rowsNow()) { const q = shade(row.hex); if (!q) nums[white].push(row.number); else if (q.i >= 0) nums[q.i].push(row.number); }
    return state.pencils.map((p, i) => ({ p, nums: nums[i] }));
  }
  /** Under the design: the 24 pencils, the ones in use highlighted. */
  function renderPencilBox() {
    const el = $('penBox');
    el.hidden = !S.pencils || !state.result;
    if (el.hidden) { el.replaceChildren(); return; }
    const box = pencilBox();
    el.replaceChildren(U.el('p', { class: 'pen-title' }, U.el('b', { text: T('box.title', { n: box.filter((b) => b.nums.length).length }) }), ' ' + T('box.key')),
      U.el('div', { class: 'pen-grid' }, ...box.map((b) => U.el('span', { class: 'pen-chip' + (b.nums.length ? '' : ' off') }, swatch(b.p.hex), U.el('span', null, penName(b.p), U.el('small', { text: b.nums.length ? T('box.nums', { l: b.nums.join(', ') }) : T('box.none') }))))));
  }
  function renderAll() { if (S.pencils && state.result) renumber(); renderPreview(); renderPalette(); renderStats(); refreshPoster(); refreshPdfInfo(); mixesChanged(); }
  let previewQueued = false;
  function queuePreview() { if (previewQueued) return; previewQueued = true; requestAnimationFrame(() => { previewQueued = false; renderPreview(); }); }
  function renderPreview() {
    const r = state.result;
    if (!r) { if (state.origComposed) showPhotoPreview(); else { $('emptyState').hidden = false; $('stage').hidden = true; } return; }
    $('emptyState').hidden = true; $('stage').hidden = false;
    const fill = $('vFill').checked;
    const svgText = PPN.render.svg(r, styleOpts({
      layers: { fill, outline: $('vLines').checked, labels: $('vNumbers').checked && S.showNumbers, frame: S.frameLine, legend: false },
      forPreview: true, idPrefix: 'pv', autoContrast: fill && S.autoContrast, background: fill ? null : '#ffffff',
    }));
    const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
    if (doc.documentElement.nodeName !== 'svg') return;
    $('svgHost').replaceChildren(document.importNode(doc.documentElement, true));
    applyCompare();
  }
  function drawCompare() {
    const c = $('cmpCanvas'), comp = state.composed, r = state.result;
    if (!comp) return;
    if (r) { drawOriginal(comp, { W: r.W, H: r.H, frame: r.frame }, c); return; } // photo with the outside of the frame dimmed
    c.width = comp.canvas.width; c.height = comp.canvas.height;
    c.getContext('2d').drawImage(comp.canvas, 0, 0);
  }
  /** Before/after view: photo on the left of the divider, result on the right. */
  function applyCompare() {
    const on = state.cmpOn && !!state.result;
    $('svgHost').style.clipPath = on ? `inset(0 0 0 ${state.cmpPos}%)` : '';
    $('btnCompare').setAttribute('aria-pressed', String(on));
    $('cmpUi').hidden = !on;
    positionCmpUi();
  }
  function positionCmpUi() {
    const ui = $('cmpUi');
    if (ui.hidden) return;
    const vr = $('viewport').getBoundingClientRect(), sr = $('stage').getBoundingClientRect();
    ui.style.left = (sr.left - vr.left) + 'px'; ui.style.top = (sr.top - vr.top) + 'px';
    ui.style.width = sr.width + 'px'; ui.style.height = sr.height + 'px';
    $('cmpLine').style.left = state.cmpPos + '%';
  }
  function initCompare() {
    state.cmpOn = false; state.cmpPos = 50;
    $('btnCompare').addEventListener('click', () => {
      if (!state.result) { msg(T('msg.needResult'), 'err'); return; }
      state.cmpOn = !state.cmpOn; applyCompare();
    });
    const h = $('cmpHandle');
    let dragging = false;
    const move = (e) => {
      const sr = $('stage').getBoundingClientRect();
      state.cmpPos = U.clamp(((e.clientX - sr.left) / sr.width) * 100, 0, 100);
      applyCompare();
    };
    h.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); dragging = true; h.setPointerCapture(e.pointerId); });
    h.addEventListener('pointermove', (e) => { if (dragging) { e.stopPropagation(); move(e); } });
    const stop = (e) => { dragging = false; try { h.releasePointerCapture(e.pointerId); } catch (er) { /* ignore */ } };
    h.addEventListener('pointerup', stop); h.addEventListener('pointercancel', stop);
    h.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); state.cmpPos = U.clamp(state.cmpPos + (e.key === 'ArrowLeft' ? -5 : 5), 0, 100); applyCompare(); }
    });
  }
  function renderStats() {
    const r = state.result, box = $('stats');
    renderPencilBox();
    if (!r) { box.replaceChildren(); return; }
    const rows = PPN.render.paletteRows(r, state.numbering, { coverage: S.coverage, coats: S.coats, margin: S.margin });
    const ml = rows.reduce((a, x) => a + x.ml, 0);
    let smallest = Infinity; for (const g of r.regions) if (g.area < smallest) smallest = g.area;
    const item = (k, v) => U.el('span', null, T(k) + ': ', U.el('b', { text: v }));
    const items = [
      item('stat.size', `${I.num(fmtUnit(r.W), 3)} × ${I.num(fmtUnit(r.H), 3)} ${S.unit}`),
      item('stat.colors', String(r.colors.length)),
      item('stat.regions', I.num(r.regions.length)),
    ];
    if (r.tileCount) items.push(item('stat.tiles', I.num(r.tileCount)));
    items.push(item('stat.smallest', 'Ø ' + I.num(2 * Math.sqrt(smallest / Math.PI), 1) + ' mm'));
    if (!S.pencils) items.push(item('stat.paint', I.num(ml, 0) + ' ml'));
    if (r.ms) items.push(item('stat.time', I.num(r.ms / 1000, 1) + ' s'));
    box.replaceChildren(...items);
  }
  function renderPalette() {
    const r = state.result, body = $('palBody');
    if (!r) { body.replaceChildren(); $('palSummary').textContent = ''; return; }
    const rows = PPN.render.paletteRows(r, state.numbering, { coverage: S.coverage, coats: S.coats, margin: S.margin });
    const total = rows.reduce((a, x) => a + x.ml, 0);
    $('palSummary').textContent = T('pal.summary', { n: rows.length, ml: I.num(total, 0) });
    body.replaceChildren(...rows.map((row) => {
      const color = U.el('input', { type: 'color', value: row.hex, 'aria-label': row.hex });
      // colour codes: HEX and CMYK (subtractive, print and paint)
      const CODE_KEYS = ['hex', 'cmyk'];
      const codeCells = CODE_KEYS.map((k) => U.el('td', { class: 'num code' + (k === 'cmyk' ? ' code-sub' : ''), text: row.codes[k] }));
      let before = null;
      color.addEventListener('focus', () => { before = r.colors[row.idx].slice(); });
      color.addEventListener('input', () => {
        const rgb = U.parseHex(color.value); if (!rgb) return;
        const c = r.colors[row.idx]; c[0] = rgb[0]; c[1] = rgb[1]; c[2] = rgb[2];
        const cd = PPN.codes.codes(rgb);
        CODE_KEYS.forEach((k, i) => { codeCells[i].textContent = cd[k]; });
        queuePreview();
      });
      color.addEventListener('change', () => { if (before) { state.history.push({ type: 'color', model: r, idx: row.idx, prev: before }); before = r.colors[row.idx].slice(); $('btnUndo').disabled = false; } if (S.pencils) renderAll(); else mixesChanged(); });
      const sel = U.el('select', { 'aria-label': T('pal.merge') });
      sel.append(U.el('option', { value: '', text: '—' }));
      for (const o of rows) if (o.idx !== row.idx) sel.append(U.el('option', { value: String(o.idx), text: String(o.number) }));
      sel.addEventListener('change', () => { if (sel.value !== '') mergeColors(row.idx, +sel.value); });
      const area = row.areaMm2 >= 1e6 ? I.num(row.areaMm2 / 1e6, 2) + ' m²' : I.num(row.areaMm2 / 100, 1) + ' cm²';
      return U.el('tr', null,
        U.el('td', { class: 'no', text: String(row.number) }), U.el('td', null, color), ...codeCells,
        U.el('td', { class: 'num', text: area }), U.el('td', { class: 'num', text: I.num(row.areaPct, 1) }),
        U.el('td', { class: 'num hide-sm', text: I.num(row.regions) }), U.el('td', { class: 'num paint-only', text: I.num(row.ml, 1) }), U.el('td', null, sel));
    }));
    $('btnUndo').disabled = !state.history.length;
  }
  async function mergeColors(fi, ti) {
    if (state.busy || !state.result) return;
    const old = state.result;
    setBusy(true); msg(T('msg.merging'));
    const token = state.token = new U.CancelToken();
    try {
      const m = await old.merge(fi, ti, progress, token);
      if (!m) return;
      Object.assign(m, { W: old.W, H: old.H, frame: old.frame, shape: old.shape, edge: old.edge, ms: old.ms });
      state.history.push({ type: 'model', model: old, numbering: state.numbering });
      state.result = m; renumber(); renderAll(); msg('');
    } catch (e) { if (e && e.cancelled) msg(T('msg.cancelled')); else { console.error(e); msg(errText(e), 'err'); } }
    finally { setBusy(false); renderPalette(); }
  }
  function undo() {
    const h = state.history.pop();
    if (!h) return;
    if (h.type === 'color') { const c = h.model.colors[h.idx]; c[0] = h.prev[0]; c[1] = h.prev[1]; c[2] = h.prev[2]; }
    else { state.result = h.model; state.numbering = h.numbering; }
    renderAll();
  }

  // ------------------------------------------------------------------ view (zoom / pan)
  function fitView() {
    const r = state.result || (state.origComposed && state.origLayout); if (!r) return;
    const vp = $('viewport'), pad = 16;
    if (!vp.clientWidth) return; // tab hidden; refitted when shown
    const base = Math.min((vp.clientWidth - 2 * pad) / r.W, (vp.clientHeight - 2 * pad) / r.H);
    state.view.base = base;
    const st = $('stage');
    st.style.width = r.W * base + 'px'; st.style.height = r.H * base + 'px';
    state.view.k = 1; state.view.x = (vp.clientWidth - r.W * base) / 2; state.view.y = (vp.clientHeight - r.H * base) / 2;
    applyView();
  }
  function applyView() { $('stage').style.transform = `translate(${state.view.x}px, ${state.view.y}px) scale(${state.view.k})`; positionCmpUi(); }
  function zoomAt(f, cx, cy) {
    const v = state.view, k2 = U.clamp(v.k * f, 0.2, 40);
    v.x = cx - (cx - v.x) * (k2 / v.k); v.y = cy - (cy - v.y) * (k2 / v.k); v.k = k2; applyView();
  }
  function initViewport() {
    const vp = $('viewport');
    vp.addEventListener('wheel', (e) => { if ($('stage').hidden) return; e.preventDefault(); const r = vp.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    let drag = null;
    const pts = new Map();
    vp.addEventListener('pointerdown', (e) => { if ($('stage').hidden) return; vp.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); drag = { x: e.clientX, y: e.clientY, vx: state.view.x, vy: state.view.y, d: null }; });
    vp.addEventListener('pointermove', (e) => {
      if (!drag || !pts.has(e.pointerId)) return;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 2) { // pinch zoom
        const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (drag.d) { const r = vp.getBoundingClientRect(); zoomAt(d / drag.d, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); }
        drag.d = d; return;
      }
      state.view.x = drag.vx + e.clientX - drag.x; state.view.y = drag.vy + e.clientY - drag.y; applyView();
    });
    const end = (e) => { pts.delete(e.pointerId); if (!pts.size) drag = null; else if (drag) { drag.d = null; const p = [...pts.values()][0]; drag.x = p[0]; drag.y = p[1]; drag.vx = state.view.x; drag.vy = state.view.y; } };
    vp.addEventListener('pointerup', end); vp.addEventListener('pointercancel', end);
    $('zoomIn').addEventListener('click', () => zoomAt(1.3, vp.clientWidth / 2, vp.clientHeight / 2));
    $('zoomOut').addEventListener('click', () => zoomAt(1 / 1.3, vp.clientWidth / 2, vp.clientHeight / 2));
    $('zoomFit').addEventListener('click', fitView);
    let rt = 0; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(fitView, 150); });
  }

  // ------------------------------------------------------------------ exports
  function baseName() {
    const r = state.result;
    return `pintar-por-numeros_${Math.round(r.W)}x${Math.round(r.H)}mm_${r.shape}_${r.colors.length}col`;
  }
  function rowsNow() { return PPN.render.paletteRows(state.result, state.numbering, { coverage: S.coverage, coats: S.coats, margin: S.margin }); }
  function variantOpts(kind) {
    const legend = S.legendInSvg ? rowsNow() : null;
    const L = { fill: false, outline: true, labels: S.showNumbers, frame: S.frameLine, legend: !!legend };
    switch (kind) {
      case 'colored': return styleOpts({ layers: Object.assign(L, { fill: true, labels: false }), legendRows: legend, lineWidth: Math.min(S.lineWidth, 0.15), colourOutlines: true });
      case 'layered': return styleOpts({ layers: Object.assign(L, { fill: true, labels: true, frame: true }), legendRows: legend });
      case 'cut': return styleOpts({ layers: { fill: false, outline: true, labels: false, frame: true, legend: false }, lineColor: S.cutColor, frameColor: S.cutColor, lineWidth: 0.1, frameWidth: 0.1, clip: false });
      default: return styleOpts({ layers: L, legendRows: legend });
    }
  }
  function legendSub() {
    const r = state.result;
    return T('legend.sub', { w: `${I.num(fmtUnit(r.W), 3)} ${S.unit}`, h: `${I.num(fmtUnit(r.H), 3)} ${S.unit}`, shape: T('shp.' + r.shape), n: r.colors.length, cov: S.coverage, coats: S.coats, m: S.margin });
  }
  async function doExport(kind) {
    if (!state.result) { msg(T('msg.needResult'), 'err'); return; }
    const name = baseName();
    let file, blob;
    try {
      if (kind.startsWith('svg-')) {
        const v = kind.slice(4);
        blob = new Blob([PPN.render.svg(state.result, variantOpts(v))], { type: 'image/svg+xml' });
        file = `${name}_${v}.svg`;
      } else if (kind.startsWith('png-')) {
        const v = kind.slice(4);
        const o = variantOpts(v === 'colored' ? 'colored' : 'template');
        o.layers.legend = false; o.legendRows = null;
        const ps = PPN.render.pngSize(state.result.W, state.result.H, +S.pngDpi);
        setBusy(true); progress('render', 0.5);
        try { blob = await PPN.render.svgToPng(PPN.render.svg(state.result, o), ps.w, ps.h, ps.dpi, '#ffffff'); } finally { setBusy(false); }
        file = `${name}_${v}_${ps.dpi}dpi.png`;
      } else if (kind === 'legend-svg' || kind === 'legend-png') {
        const sheet = PPN.render.legendSheet(rowsNow(), { subtitle: legendSub(), footer: T('legend.footer'), noPaint: S.pencils });
        if (kind === 'legend-svg') { blob = new Blob([sheet.svg], { type: 'image/svg+xml' }); file = `${name}_legend.svg`; }
        else { const ps = PPN.render.pngSize(sheet.W, sheet.H, 200); blob = await PPN.render.svgToPng(sheet.svg, ps.w, ps.h, ps.dpi, '#ffffff'); file = `${name}_legend.png`; }
      } else if (kind === 'csv') {
        blob = new Blob(['\ufeff' + PPN.palette.toCSV(rowsNow(), T('csv.header').split(','), S.pencils)], { type: 'text/csv;charset=utf-8' }); file = `${name}_palette.csv`;
      } else if (kind === 'gpl') {
        blob = new Blob([PPN.palette.toGPL(rowsNow(), name)], { type: 'text/plain;charset=utf-8' }); file = `${name}.gpl`;
      } else if (kind === 'json') {
        const rows = rowsNow().map((r) => ({ number: r.number, hex: r.hex, cmykPercent: r.codes.values.cmyk,
          areaPercent: +r.areaPct.toFixed(3), areaMm2: +r.areaMm2.toFixed(1), regions: r.regions, paintMl: S.pencils ? undefined : +r.ml.toFixed(1) }));
        blob = new Blob([JSON.stringify({ widthMm: state.result.W, heightMm: state.result.H, shape: state.result.shape, palette: rows }, null, 1)], { type: 'application/json' }); file = `${name}_palette.json`;
      }
      if (blob) { U.download(blob, file); exported(file); }
    } catch (e) { console.error(e); msg(kind.includes('png') ? T('err.png') : errText(e), 'err'); }
  }

  // ------------------------------------------------------------------ project save / load
  function saveProject() {
    let img = null;
    if (S.projImage && state.bmp) img = PPN.prep.imageToDataUrl(state.bmp, 4096);
    const custom = parseCustom(true) || [];
    const text = PPN.project.serialize(S, SCHEMA, custom.concat(state.picker.map((hex) => ({ hex, name: 'picker' }))), img, state.mixPaints, state.pencils);
    U.download(new Blob([text], { type: 'application/json' }), 'pintar-por-numeros_proyecto.json');
    msg(T('msg.saved'), 'ok');
  }
  async function loadProject(file) {
    try {
      if (file.size > 80 * 1024 * 1024) throw Object.assign(new Error('big'), { i18n: 'err.projectTooBig' });
      const text = await file.text();
      const p = PPN.project.parse(text, SCHEMA);
      Object.assign(S, p.settings);
      const custom = p.customPalette.filter((c) => c.name !== 'picker');
      state.picker = p.customPalette.filter((c) => c.name === 'picker').map((c) => c.hex);
      $('customPalette').value = custom.map((c) => (c.name ? `${c.hex} ${c.name}` : c.hex)).join('\n');
      if (p.pencils) { state.pencils = p.pencils; if (S.pencils) { renderMixBases(); mixesChanged(true); } }
      if (p.mixPaints) { state.mixPaints = p.mixPaints; renderMixBases(); mixesChanged(true); }
      renderPicker(); fillDynamicSelects(); writeUI(); setUiMode(S.uiMode);
      if (p.image) setImage(await PPN.prep.loadDataUrl(p.image)); else updateOriginal();
      msg(p.rejected.length ? T('msg.loadedSkipped', { k: p.rejected.join(', ') }) : T('msg.loaded'), 'ok');
    } catch (e) { msg(errText(e), 'err'); }
  }

  // ------------------------------------------------------------------ poster
  function refreshPoster() {
    const W = state.result ? state.result.W : S.widthMm, H = state.result ? state.result.H : S.heightMm;
    const fr = state.result ? state.result.frame : layout().frame;
    const L = PPN.poster.layout(W, H, { paper: S.posterPaper, orient: S.posterOrient, margin: S.posterMargin, overlap: S.posterOverlap });
    $('posterInfo').textContent = T('pos.info', { n: L.pages.length, c: L.cols, r: L.rows, paper: S.posterPaper, aw: I.num(L.aw, 1), ah: I.num(L.ah, 1) });
    const doc = new DOMParser().parseFromString(PPN.poster.previewSVG(L, W, H, PPN.frames.pathD(fr.shape, W, H, fr.opt)), 'image/svg+xml');
    const prev = document.importNode(doc.documentElement, true);
    // the design (what will be printed) shows faintly under the sheets; only built while the tab is open
    if (state.result && !$('tab-poster').hidden) {
      const colored = S.posterContent === 'colored';
      const art = new DOMParser().parseFromString(PPN.render.svg(state.result, styleOpts({
        layers: { fill: colored, outline: true, labels: S.showNumbers && !colored, frame: S.frameLine, legend: false },
        forPreview: true, idPrefix: 'pv-poster', lineWidth: colored ? Math.min(S.lineWidth, 0.15) : S.lineWidth,
      })), 'image/svg+xml').documentElement;
      if (art && art.nodeName === 'svg') {
        art.setAttribute('x', '0'); art.setAttribute('y', '0'); art.setAttribute('width', n4(W)); art.setAttribute('height', n4(H));
        const slot = prev.querySelector('.poster-art');
        if (slot) slot.appendChild(document.importNode(art, true));
      }
    }
    $('posterHost').replaceChildren(prev);
    return L;
  }
  const n4 = (v) => String(Math.round(v * 1e4) / 1e4);
  function printPoster() {
    if (!state.result) { msg(T('msg.needResult'), 'err'); return; }
    const L = refreshPoster();
    const colored = S.posterContent === 'colored';
    const svgText = PPN.render.svg(state.result, styleOpts({
      layers: { fill: colored, outline: true, labels: S.showNumbers && !colored, frame: S.frameLine, legend: false },
      forPreview: true, idPrefix: 'pp', lineWidth: colored ? Math.min(S.lineWidth, 0.15) : S.lineWidth,
    }));
    msg(T('msg.printing'));
    PPN.poster.print(svgText, L, state.result.W, state.result.H, { page: T('pos.page'), row: T('pos.row'), col: T('pos.col'), size: `${I.num(fmtUnit(state.result.W), 3)} × ${I.num(fmtUnit(state.result.H), 3)} ${S.unit}` });
  }

  // ------------------------------------------------------------------ real-size PDF: save as… / print
  /** SVG pages for the real-size PDF or print: the design at its size, then the legend and the mixing pages if chosen. */
  async function realPages(forPrint) {
    const colored = S.pdfContent === 'colored';
    const o = variantOpts(colored ? 'colored' : 'template');
    o.layers.legend = false; o.legendRows = null;
    if (forPrint) Object.assign(o, { forPreview: true, idPrefix: 'pr' });
    const r = state.result;
    const pages = [{ svg: PPN.render.svg(r, o), w: r.W, h: r.H }];
    if (S.pdfLegend) {
      const sheet = PPN.render.legendSheet(rowsNow(), { subtitle: legendSub(), footer: T('legend.footer'), noPaint: S.pencils });
      pages.push({ svg: sheet.svg, w: sheet.W, h: sheet.H, legend: true });
    }
    // without base paints there is nothing to mix: the rest of the document is still made
    if (S.pdfMix && kit().some((p) => p.on) && await readyMixes()) {
      for (const m of mixPages()) pages.push({ svg: m.svg, w: m.W, h: m.H, mix: true });
    }
    return pages;
  }
  /** The recipes as printable A4 pages: what to mix, how much and with which tool for every number. */
  function mixPages() {
    const res = state.mixRes, r = state.result;
    const mark = (rec) => (MIX.quality(rec.dE) > 1 ? T('mixs.approx') : '');
    const items = S.pencils ? res.out.map(({ row, rec }) => ({
      number: row.number, hex: rec.mix, mix: rec.mix, mark: mark(rec), empty: T('pen.blankShort'),
      paints: rec.layers.map((l) => ({ hex: '', label: T('press.' + l.level), name: penName(res.paints[l.i]), parts: '' })),
    })) : res.out.map(({ row, rec, plan }) => ({
      number: row.number, hex: row.hex, mix: rec.mix, mark: mark(rec), foot: T('mixs.foot', { v: fmtVol(plan.batchMl) }),
      paints: plan.items.map((it) => ({ hex: res.paints[it.base].hex, label: fmtMl(it.ml, it.step), name: paintName(res.paints[it.base]),
        parts: plan.items.length === 1 ? '' : `${it.parts} ${T(it.parts === 1 ? 'mix.part' : 'mix.parts')}` })),
    }));
    // what to measure with (or the letters of the pressure) is said once, for the amounts that are really used
    const used = new Set(res.out.flatMap((x) => (x.plan ? x.plan.items.map((it) => it.tool) : [])));
    const how = MIX.TOOLS.filter((t) => used.has(t.id)).map((t) => T('tool.' + t.id)).join(', ');
    return PPN.render.mixSheets(items, {
      title: T('mixs.title'), notes: S.pencils ? [T('mixs.note2'), T('mixs.note1')] : [T('mixs.note1'), T('mixs.note2'), T('mixs.how') + ' ' + how + '.'],
      keys: S.pencils ? [2, 1, 0].map((l) => ({ label: '12' + PEN.LETTERS[l], text: `${T('press.' + l)}: ${T('press.how.' + l)}` })) : null, footer: T('legend.footer'),
      box: S.pencils ? { title: T('box.title', { n: pencilBox().filter((b) => b.nums.length).length }), items: pencilBox().map((b) => ({ hex: b.p.hex, name: penName(b.p), used: b.nums.length > 0, text: b.nums.length ? T('box.nums', { l: b.nums.join(', ') }) : T('box.none') })) } : null, blue: S.pencils, labelWidth: S.pencils ? 18.5 : 14.5,
      subtitle: T('mixs.sub', { w: `${I.num(fmtUnit(r.W), 3)} ${S.unit}`, h: `${I.num(fmtUnit(r.H), 3)} ${S.unit}`, n: items.length, cov: S.coverage, coats: S.coats, m: S.margin }),
      page: (i, n) => T('mixs.page', { i, n }),
    });
  }
  /** "Save as…": the system dialog to choose folder and name (File System Access), else a normal download. */
  async function savePdf() {
    if (!state.result) { msg(T('msg.needResult'), 'err'); return; }
    const file = `${baseName()}_${S.pdfContent}.pdf`;
    let handle = null;
    if (typeof window.showSaveFilePicker === 'function') {
      try {
        // asked first, while the click still counts as a user action
        handle = await window.showSaveFilePicker({ suggestedName: file, types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] });
      } catch (e) {
        if (e && e.name === 'AbortError') { msg(T('msg.saveCancelled')); return; }
        handle = null; // not available here (for example inside a frame): download instead
      }
    }
    setBusy(true); progress('render', 0.5); msg(T('msg.pdfBuilding'));
    try {
      const blob = await PPN.pdf.fromSvgs((await realPages(false)).map((p) => p.svg), { title: T('app.title') });
      if (handle) {
        const w = await handle.createWritable();
        await w.write(blob); await w.close();
        msg(T('msg.savedAs', { name: handle.name }), 'ok');
      } else { U.download(blob, file); exported(file); }
    } catch (e) { console.error(e); msg(errText(e), 'err'); } finally { setBusy(false); }
  }
  /** Print: the browser's print dialog with the page already at the artwork's real size. */
  async function printReal() {
    if (!state.result) { msg(T('msg.needResult'), 'err'); return; }
    try { msg(T('msg.printing')); PPN.poster.printPages(await realPages(true)); } catch (e) { console.error(e); msg(errText(e), 'err'); }
  }

  // ------------------------------------------------------------------ paint mixing guide
  const MIX = PPN.mixing, PEN = PPN.pencils;
  const kit = () => (S.pencils ? state.pencils : state.mixPaints);
  /** With its place in the box, from left to right: '12. Light blue'. */
  const penName = (p) => `${PEN.IDS.indexOf(p.id) + 1}. ${T('pn.' + p.id)}`;
  const paintName = (p) => p.name || T('paint.' + p.id);
  /** ml with the precision of the measuring tool (step); litres from 1000 ml */
  function fmtMl(v, step) {
    if (v >= 1000) return I.num(v / 1000, 2) + ' L';
    return I.num(v, step < 0.1 ? 2 : step < 1 ? 1 : 0) + ' ml';
  }
  const fmtVol = (v) => (v >= 1000 ? I.num(v / 1000, 2) + ' L' : I.num(v, v < 1 ? 2 : v < 10 ? 1 : 0) + ' ml');
  function swatch(hex, small) { const s = U.el('span', { class: 'sw' + (small ? ' sm' : ''), title: hex }); s.style.background = hex; return s; }

  let mixTimer = 0;
  /** Something that affects the recipes changed. resetCache: the base paints changed. */
  function mixesChanged(resetCache) {
    if (resetCache) state.mixCache.clear();
    state.mixDirty = true;
    state.mixJob = null; // stops a running computation
    clearTimeout(mixTimer);
    if (!$('tab-mix').hidden) mixTimer = setTimeout(computeMixes, 150);
  }
  /** Works out every recipe (cached per colour), yielding to the page so large palettes stay responsive. */
  async function computeMixes() {
    clearTimeout(mixTimer);
    const job = state.mixJob = {};
    state.mixDirty = false;
    if (!state.result) { state.mixRes = null; renderMixes(); return true; }
    const on = S.pencils ? (state.pencils.some((p) => p.on) ? state.pencils : []) : state.mixPaints.filter((p) => p.on);
    const bases = S.pencils ? PEN.prepare(on) : MIX.prepare(on);
    const rows = rowsNow(), out = [];
    let t = performance.now();
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], key = row.hex + '|' + (S.pencils ? 'pen' : S.mixMax);
      let rec = null;
      if (on.length) {
        rec = state.mixCache.get(key);
        if (!rec) { rec = S.pencils ? PEN.solve(row.rgb, bases) : MIX.solve(row.rgb, bases, S.mixMax); state.mixCache.set(key, rec); }
      }
      out.push({ row, rec, plan: rec && !S.pencils ? MIX.measure(rec, row.ml, S.mixMinMl, bases) : null });
      if (performance.now() - t > 40) {
        $('mixProgress').hidden = false; $('mixProgress').textContent = T('mix.working', { i: i + 1, n: rows.length });
        await U.delay(0);
        if (job !== state.mixJob) return false;
        t = performance.now();
      }
    }
    $('mixProgress').hidden = true;
    state.mixRes = { out, paints: on };
    renderMixes();
    return true;
  }
  function partsText(rec, paints) {
    return rec.idx.map((b, i) => `${rec.parts[i]} ${T(rec.parts[i] === 1 ? 'mix.part' : 'mix.parts')} ${paintName(paints[b])}`).join(' + ');
  }
  function mixCard(x, paints) {
    const { row, rec, plan } = x;
    const q = MIX.quality(rec.dE);
    const head = U.el('div', { class: 'mix-head' },
      U.el('span', { class: 'mix-no', text: String(row.number) }), ...(rec.layers ? [swatch(rec.mix)] : [swatch(row.hex), U.el('span', { class: 'mix-arrow', text: '→' }), swatch(rec.mix)]),
      U.el('span', { class: 'mix-q q' + q, title: 'CIEDE2000', text: T('mix.q' + q) + ' · ΔE ' + I.num(rec.dE, 1) }),
      U.el('span', { class: 'mix-codes', text: `${row.hex} · ${row.codes.cmyk}` }));
    if (rec.layers) {
      const l = rec.layers[0];
      const card = U.el('article', { class: 'mix-card' }, head, l
        ? U.el('p', { class: 'mix-recipe' }, penName(paints[l.i]) + ' · ' + T('press.' + l.level) + ' ', U.el('span', { class: 'tool', text: '· ' + T('press.how.' + l.level) }))
        : U.el('p', { class: 'mix-recipe', text: T('pen.blank') }));
      if (q === 3) card.append(U.el('p', { class: 'mix-warn', text: T('mix.q3hint') }));
      return card;
    }
    const recipe = rec.idx.length === 1 ? T('mix.single', { name: paintName(paints[rec.idx[0]]) }) : partsText(rec, paints);
    const steps = U.el('ol', { class: 'mix-steps' }, ...plan.items.map((it) => U.el('li', null, swatch(paints[it.base].hex, true), ' ',
      U.el('b', { text: fmtMl(it.ml, it.step) }), ' ' + paintName(paints[it.base]) + ' ', U.el('span', { class: 'tool', text: '· ' + T('tool.' + it.tool) }))));
    const extra = plan.batchMl > row.ml * 1.25 + 0.05 ? ' ' + T('mix.extra') : '';
    const card = U.el('article', { class: 'mix-card' }, head, U.el('p', { class: 'mix-recipe', text: recipe }), steps,
      U.el('p', { class: 'mix-foot', text: T('mix.foot', { need: fmtVol(row.ml), prep: fmtVol(plan.batchMl), part: fmtVol(plan.partMl) }) + extra }));
    if (q === 3) card.append(U.el('p', { class: 'mix-warn', text: T('mix.q3hint') }));
    return card;
  }
  function renderMixCount() {
    const on = kit().filter((p) => p.on).length;
    $('mixBasesCount').textContent = T('mix.basesCount', { n: on, t: kit().length });
  }
  function mixSummary(res) {
    if (S.pencils) return T('mix.summary', { n: res.out.length });
    const need = res.out.reduce((a, x) => a + x.row.ml, 0), prep = res.out.reduce((a, x) => a + x.plan.batchMl, 0);
    return T('mix.summary', { n: res.out.length, need: fmtVol(need), prep: fmtVol(prep), cov: S.coverage, coats: S.coats, m: S.margin });
  }
  /** The box of pencils: which ones the user has and their colour on paper. */
  function renderPencils() {
    // the design depends on these colours, so it is generated again
    const changed = () => { renderMixCount(); if (state.result && !S.liveUpdate) renderAll(); mixesChanged(true); markOutdated(); };
    $('mixBaseList').replaceChildren(...state.pencils.map((p) => {
      const cb = U.el('input', { type: 'checkbox', 'aria-label': penName(p) }), i = PEN.info(p.id); cb.checked = p.on;
      cb.addEventListener('change', () => { p.on = cb.checked; changed(); });
      const col = U.el('input', { type: 'color', value: p.hex, 'aria-label': penName(p) });
      col.addEventListener('change', () => { if (U.parseHex(col.value)) { p.hex = col.value.toLowerCase(); changed(); } });
      return U.el('div', { class: 'mix-base' }, cb, col, U.el('span', { text: penName(p) }), i.note ? U.el('span', { class: 'pig', text: T('pn.note.' + i.note) }) : '');
    }));
    renderMixCount();
  }
  function renderMixes() {
    const has = !!state.result;
    $('mixEmpty').hidden = has; $('mixMain').hidden = !has;
    renderMixCount();
    const res = state.mixRes;
    if (!has || !res) { $('mixList').replaceChildren(); $('mixSummary').textContent = ''; return; }
    if (!res.paints.length) { $('mixSummary').textContent = T('mix.noBases'); $('mixList').replaceChildren(); return; }
    $('mixSummary').textContent = mixSummary(res);
    $('mixList').replaceChildren(...res.out.map((x) => mixCard(x, res.paints)));
  }
  function renderMixBases() {
    if (S.pencils) { renderPencils(); return; }
    $('mixBaseList').replaceChildren(...state.mixPaints.map((p, i) => {
      const cb = U.el('input', { type: 'checkbox', 'aria-label': paintName(p) }); cb.checked = p.on;
      cb.addEventListener('change', () => { p.on = cb.checked; renderMixCount(); mixesChanged(true); });
      const col = U.el('input', { type: 'color', value: p.hex, 'aria-label': paintName(p) });
      col.addEventListener('change', () => { if (U.parseHex(col.value)) { p.hex = col.value.toLowerCase(); mixesChanged(true); } });
      const row = U.el('div', { class: 'mix-base' }, cb, col);
      const str = p.id === 'white' ? null : strengthButton(p);
      if (p.id) row.append(U.el('span', { text: paintName(p) }), U.el('span', { class: 'pig', text: MIX.pigmentOf(p.id) }), str || '');
      else {
        const name = U.el('input', { type: 'text', value: p.name, maxlength: '40', 'aria-label': T('mix.nameAria') });
        name.addEventListener('change', () => {
          p.name = name.value.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40) || T('mix.newPaint');
          name.value = p.name;
          if (!$('tab-mix').hidden) renderMixes();
        });
        const del = U.el('button', { type: 'button', class: 'del small-btn', 'aria-label': T('mix.remove'), title: T('mix.remove'), text: '×' });
        del.addEventListener('click', () => { state.mixPaints.splice(i, 1); renderMixBases(); mixesChanged(true); });
        row.append(name, str, del);
      }
      return row;
    }));
    renderMixCount();
  }
  // ---------- strength test: how strongly each paint tints, compared with what its colour suggests
  let strPaint = null;
  const whitePaint = () => state.mixPaints.find((p) => p.id === 'white');
  const strengthOf = (p) => (typeof p.strength === 'number' && isFinite(p.strength) ? p.strength : 1);
  function strengthButton(p) {
    const w = strengthOf(p), set = Math.abs(w - 1) > 0.005;
    const b = U.el('button', { type: 'button', class: 'small-btn str-btn' + (set ? ' set' : ''), title: T('mix.strengthAria', { name: paintName(p) }),
      'aria-label': T('mix.strengthAria', { name: paintName(p) }), text: set ? '×' + I.num(w, 2) : T('mix.strength') });
    b.addEventListener('click', () => openStrength(p));
    return b;
  }
  function openStrength(p) {
    if (!whitePaint()) { msg(T('str.needWhite'), 'err'); return; }
    strPaint = p;
    renderStrength();
    const d = $('dlgStrength');
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
  }
  function strengthText(w) { return T('str.now', { v: I.num(w, 2), desc: T(Math.abs(w - 1) < 0.05 ? 'str.same' : w < 1 ? 'str.weaker' : 'str.stronger') }); }
  function renderStrength(note) {
    const p = strPaint, white = whitePaint();
    if (!p || !white) return;
    const ratio = +$('strRatio').value, cur = strengthOf(p);
    $('strTitle').textContent = T('str.title', { name: paintName(p) });
    $('strStep1').textContent = T('str.step1', { name: paintName(p), n: ratio, a: I.num(0.5, 1), b: I.num(0.5 * ratio, 1) });
    const near = MIX.STRENGTH_STEPS.reduce((best, w) => (Math.abs(Math.log(w / cur)) < Math.abs(Math.log(best / cur)) ? w : best), 1);
    const exact = Math.abs(Math.log(near / cur)) < 0.01;
    $('strLadder').replaceChildren(...MIX.STRENGTH_STEPS.map((w) => {
      const hex = MIX.tint(p.hex, white.hex, ratio, w), on = exact && w === near;
      const sw = U.el('span', { class: 'str-sw' });
      sw.style.background = hex;
      const b = U.el('button', { type: 'button', class: 'str-opt' + (on ? ' on' : ''), role: 'radio', 'aria-checked': String(on), title: hex,
        'aria-label': w === 1 ? T('str.calc') : '×' + I.num(w, 2) }, sw, U.el('span', { class: 'str-val', text: w === 1 ? T('str.calc') : '×' + I.num(w, 2) }));
      b.addEventListener('click', () => setStrength(w));
      return b;
    }));
    $('strPick').value = MIX.tint(p.hex, white.hex, ratio, cur);
    $('strNow').textContent = note || strengthText(cur);
  }
  function setStrength(w) {
    if (!strPaint) return;
    // the list may have been rebuilt (preset, project): work on the paint that is in it now
    if (!state.mixPaints.includes(strPaint)) strPaint = strPaint.id ? state.mixPaints.find((p) => p.id === strPaint.id) : null;
    if (!strPaint) return;
    strPaint.strength = w;
    renderStrength(T('str.saved', { name: paintName(strPaint), v: I.num(w, 2) }) + ' ' + strengthText(w));
    renderMixBases(); mixesChanged(true);
  }

  const GUIDE = [
    ['mixg.readT', 'p', ['mixg.read1', 'mixg.read2']],
    ['mixg.toolsT', 'tools'],
    ['mixg.matT', 'ul', ['mixg.mat1', 'mixg.mat2', 'mixg.mat3', 'mixg.mat4']],
    ['mixg.syrT', 'ol', ['mixg.syr1', 'mixg.syr2', 'mixg.syr3', 'mixg.syr4', 'mixg.syr5', 'mixg.syr6']],
    ['mixg.bigT', 'ol', ['mixg.big1', 'mixg.big2', 'mixg.big3', 'mixg.big4']],
    ['mixg.paleT', 'ul', ['mixg.pale1', 'mixg.pale2', 'mixg.pale3']],
    ['mixg.testT', 'ul', ['mixg.test1', 'mixg.test2', 'mixg.test3', 'mixg.test4']],
    ['mixg.keepT', 'ul', ['mixg.keep1', 'mixg.keep2']],
    ['mixg.safeT', 'ul', ['mixg.safe1']],
  ];
  const PEN_GUIDE = [
    ['peng.matT', 'ul', ['peng.mat1', 'peng.mat2', 'peng.mat3']],
    ['peng.howT', 'ol', ['peng.how1', 'peng.how2', 'peng.how3', 'peng.how4']],
    ['peng.pressT', 'press'],
    ['peng.tipT', 'ul', ['peng.tip1', 'peng.tip2', 'peng.tip3', 'peng.tip4']],
  ];
  /** Method guide (also used in the printed guide). */
  function renderMixGuide(el, append) {
    const nodes = [];
    for (const [title, kind, items] of S.pencils ? PEN_GUIDE : GUIDE) {
      nodes.push(U.el('h4', { text: T(title) }));
      if (kind === 'press') {
        nodes.push(U.el('div', { class: 'table-wrap tool-wrap' }, U.el('table', { class: 'tool-table' },
          U.el('thead', null, U.el('tr', null, ...['pen.colPress', 'pen.colHow', 'pen.colSee'].map((k) => U.el('th', { text: T(k) })))),
          U.el('tbody', null, ...[2, 1, 0].map((l) => U.el('tr', null, U.el('td', null, U.el('b', { text: '12' + PEN.LETTERS[l] }), ' ' + T('press.' + l)), U.el('td', { text: T('press.how.' + l) }), U.el('td', { text: T('press.see.' + l) })))))));
        continue;
      }
      if (kind === 'tools') {
        const vol = (v) => (v >= 1000 ? v / 1000 + ' L' : v + ' ml');
        const rows = MIX.TOOLS.map((t, i) => {
          const lo = i ? MIX.TOOLS[i - 1].max : 0;
          const range = i === 0 ? T('mixg.upTo', { v: vol(t.max) }) : isFinite(t.max) ? `${vol(lo)} – ${vol(t.max)}` : T('mixg.over', { v: vol(lo) });
          return U.el('tr', null, U.el('td', { text: T('tool.' + t.id) }), U.el('td', { text: range }), U.el('td', { class: 'num', text: fmtMl(t.step, t.step) }));
        });
        nodes.push(U.el('div', { class: 'table-wrap tool-wrap' }, U.el('table', { class: 'tool-table' },
          U.el('thead', null, U.el('tr', null, U.el('th', { text: T('mixg.colTool') }), U.el('th', { text: T('mixg.colRange') }), U.el('th', { text: T('mixg.colStep') }))),
          U.el('tbody', null, ...rows))));
        continue;
      }
      if (kind === 'p') { for (const k of items) nodes.push(U.el('p', { text: T(k) })); continue; }
      nodes.push(U.el(kind, null, ...items.map((k) => U.el('li', { text: T(k) }))));
    }
    if (append) el.append(...nodes); else el.replaceChildren(...nodes);
  }
  /** Makes sure the recipes are up to date (for printing / CSV from any tab). */
  async function readyMixes() {
    if (!state.result) { msg(T('msg.needResult'), 'err'); return false; }
    for (let i = 0; i < 20 && (state.mixDirty || !state.mixRes); i++) { if (!(await computeMixes())) await U.delay(30); }
    if (!state.mixRes || !state.mixRes.paints.length) { msg(T('mix.noBases'), 'err'); return false; }
    return true;
  }
  async function printMixGuide() {
    if (!(await readyMixes())) return;
    const res = state.mixRes;
    const area = $('printArea');
    area.replaceChildren(...mixPages().map((m) => PPN.poster.sheet({ svg: m.svg, w: m.W, h: m.H, mix: true })));
    const guide = U.el('div', { class: 'mix-guide' }, U.el('h2', { text: T('mixg.title') }));
    renderMixGuide(guide, true);
    area.append(U.el('div', { class: 'mix-print' + (S.pencils ? ' blue' : '') },
      ...(S.pencils ? [] : [U.el('h3', { text: T('mix.bases') }),
      U.el('div', { class: 'print-bases' }, ...res.paints.map((p) => U.el('span', null, swatch(p.hex, true), ' ' + paintName(p) + (Math.abs(strengthOf(p) - 1) > 0.005 ? ` (${T('mix.strength').toLowerCase()} ×${I.num(strengthOf(p), 2)})` : ''))))]),
      guide));
    PPN.poster.setPageRule(['@page { margin: 10mm; }', '@page ppnmix { size: 210mm 297mm; margin: 0; }']);
    document.body.classList.add('printing-mix');
    const done = () => { document.body.classList.remove('printing-mix'); area.replaceChildren(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    msg(T('msg.printing'));
    setTimeout(() => U.print({ w: 210, h: 297 }), 50);
  }
  async function exportMixCsv() {
    if (!(await readyMixes())) return;
    const res = state.mixRes;
    const head = T('mixcsv.header').split(',');
    if (S.pencils) head.push(T('mixcsv.paint'), T('mixcsv.tool'));
    else for (let i = 1; i <= 4; i++) head.push(`${T('mixcsv.paint')} ${i}`, `ml ${i}`, `${T('mixcsv.tool')} ${i}`);
    const lines = [head.map(U.csvCell).join(',')];
    for (const { row, rec, plan } of res.out) {
      if (rec.layers) {
        const cells = [row.number, row.hex, row.codes.cmyk, rec.mix, rec.dE.toFixed(1), T('mix.q' + MIX.quality(rec.dE))];
        if (!rec.layers.length) cells.push(T('pen.blankShort'));
        for (const l of rec.layers) cells.push(penName(res.paints[l.i]), T('press.' + l.level));
        lines.push(cells.map(U.csvCell).join(','));
        continue;
      }
      const cells = [row.number, row.hex, row.codes.cmyk, rec.mix, rec.dE.toFixed(1), T('mix.q' + MIX.quality(rec.dE)), partsText(rec, res.paints), row.ml.toFixed(2), plan.batchMl.toFixed(2), plan.partMl.toFixed(3)];
      for (const it of plan.items) cells.push(paintName(res.paints[it.base]), it.ml.toFixed(2), T('tool.' + it.tool));
      lines.push(cells.map(U.csvCell).join(','));
    }
    const file = `${baseName()}_${T('mixcsv.file')}.csv`;
    U.download(new Blob(['\ufeff' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }), file);
    exported(file);
  }
  function initMix() {
    renderMixBases(); renderMixGuide($('mixGuide'));
    $('strRatio').addEventListener('change', () => renderStrength());
    $('strPick').addEventListener('change', () => {
      const white = whitePaint();
      if (!strPaint || !white) return;
      const f = MIX.fitStrength(strPaint.hex, white.hex, +$('strRatio').value, $('strPick').value);
      if (f.dE > 6) { $('strNow').textContent = T('str.far', { d: I.num(f.dE, 1) }); return; }
      setStrength(f.w);
    });
    $('btnPenReset').addEventListener('click', () => { state.pencils = PEN.defaults(); renderPencils(); mixesChanged(true); markOutdated(); });
    $('btnStrReset').addEventListener('click', () => setStrength(1));
    document.querySelectorAll('[data-mixpreset]').forEach((b) => b.addEventListener('click', () => {
      const own = state.mixPaints.filter((p) => !p.id), before = new Map(state.mixPaints.filter((p) => p.id).map((p) => [p.id, p]));
      // a preset only chooses which paints are on: colours and strengths the user set are kept
      state.mixPaints = MIX.defaultPaints(b.dataset.mixpreset).map((d) => { const o = before.get(d.id); return o ? Object.assign(d, { hex: o.hex, strength: strengthOf(o) }) : d; }).concat(own);
      renderMixBases(); mixesChanged(true);
    }));
    $('btnMixAdd').addEventListener('click', () => {
      if (state.mixPaints.length >= MIX.MAX_PAINTS) { msg(T('mix.tooMany', { n: MIX.MAX_PAINTS }), 'err'); return; }
      state.mixPaints.push({ id: null, name: `${T('mix.newPaint')} ${state.mixPaints.filter((p) => !p.id).length + 1}`, hex: '#808080', on: true, strength: 1 });
      $('mixBasesBox').open = true; renderMixBases(); mixesChanged(true);
      const inputs = $('mixBaseList').querySelectorAll('input[type="text"]');
      if (inputs.length) inputs[inputs.length - 1].focus();
    });
    $('btnMixPrint').addEventListener('click', printMixGuide);
    $('btnMixCsv').addEventListener('click', exportMixCsv);
    $('btnExpMixView').addEventListener('click', () => { if (!state.result) { msg(T('msg.needResult'), 'err'); return; } selectTab('mix'); });
    $('btnExpMixPrint').addEventListener('click', printMixGuide);
    $('btnExpMixCsv').addEventListener('click', exportMixCsv);
  }

  // ------------------------------------------------------------------ installable app (PWA) and Android app
  /** Message after starting a download (in the Android app, the "Save" window is still to come). */
  function exported(file) { msg(T(U.androidApp() ? 'msg.appSaving' : 'msg.exported', { name: file }), 'ok'); }
  let installPrompt = null;
  function renderInstallStatus() {
    const status = $('instStatus');
    let text = '';
    if (U.androidApp()) {
      let v = '';
      try { if (typeof window.PPNAndroid.version === 'function') v = String(window.PPNAndroid.version()).replace(/[^\w.\- ]/g, '').slice(0, 20); } catch (e) { /* older app */ }
      text = T('inst.inApp', { v: v ? ` (${v})` : '' });
    } else if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) text = T('inst.installed');
    status.textContent = text; status.hidden = !text;
    $('instOptions').hidden = U.androidApp();
    const fromFile = location.protocol === 'file:';
    $('instWebHint').hidden = !fromFile; $('instPcText').hidden = fromFile;
    $('btnInstallNow').hidden = !installPrompt;
  }
  function initApp() {
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; renderInstallStatus(); });
    window.addEventListener('appinstalled', () => { installPrompt = null; renderInstallStatus(); msg(T('inst.done'), 'ok'); });
    $('btnInstallNow').addEventListener('click', async () => {
      const p = installPrompt; installPrompt = null; renderInstallStatus();
      if (!p) return;
      try { await p.prompt(); } catch (e) { /* dismissed or not allowed */ }
    });
    // the Android app reports the result of its "Save" window
    window.addEventListener('ppn-android-saved', (e) => {
      const d = e.detail || {}, name = String(d.name || '');
      if (d.ok) msg(T('msg.savedAs', { name }), 'ok');
      else if (d.error) msg(T('msg.appSaveFail', { name }), 'err');
      else msg(T('msg.saveCancelled'));
    });
    // web version only: the service worker keeps the app's own files so the installed app opens offline
    if (!U.androidApp() && 'serviceWorker' in navigator && location.protocol === 'https:' && document.querySelector('link[rel="manifest"]')) {
      const hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (!hadController) return; if (state.bmp) msg(T('inst.updated'), 'ok'); else location.reload(); });
      navigator.serviceWorker.register('sw.js', { scope: './' }).catch((e) => console.warn('service worker', e));
    }
    renderInstallStatus();
  }

  // ------------------------------------------------------------------ dialogs (credits / help)
  const CREDITS = [
    ['Paint by numbers generator — drake7707 / drakarah', 'MIT', 'https://github.com/drakarah/paintbynumbersgenerator', 'cred.pbn'],
    ['polylabel — Mapbox', 'ISC', 'https://github.com/mapbox/polylabel', 'cred.polylabel'],
    ['d3-delaunay v6.0.4 — Observable, Inc. / Mapbox', 'ISC', 'https://github.com/d3/d3-delaunay', 'cred.d3'],
    ['Delaunator — Mapbox', 'ISC', 'https://github.com/mapbox/delaunator', 'cred.delaunator'],
    ['robust-predicates — Vladimir Agafonkin', 'Unlicense', 'https://github.com/mourner/robust-predicates', 'cred.robust'],
    ['rgb-lab — Kevin Kwok (antimatter15)', 'MIT', 'https://github.com/antimatter15/rgb-lab', 'cred.rgblab'],
    ['RGB ↔ HSL — Stack Overflow answer 9493060', 'CC BY-SA', 'https://stackoverflow.com/a/9493060', 'cred.hsl'],
    ['A More Efficient Flood Fill — Adam Milazzo', '—', 'http://www.adammil.net/blog/v126_A_More_Efficient_Flood_Fill.html', 'cred.fill'],
    ['PBNify — Daniel Munro', 'MIT', 'https://github.com/daniel-munro/pbnify', 'cred.pbnify'],
    ['Kubelka–Munk (1931) · CIEDE2000 — Sharma, Wu & Dalal (2005)', '—', 'https://doi.org/10.1002/col.20070', 'cred.mix'],
  ];
  function renderCredits() {
    $('creditsList').replaceChildren(
      U.el('div', { class: 'credit' }, U.el('b', { text: 'Pintar por números / Paint by numbers — MIT' }), T('cred.own')),
      ...CREDITS.map(([name, lic, url, key]) => U.el('div', { class: 'credit' },
        U.el('b', { text: `${name} · ${lic}` }), T(key), ' ', U.el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', text: url }))));
  }
  function renderHelpTable() {
    const en = I.lang === 'en';
    const head = U.el('tr', null, U.el('th', { text: T('cmp.app') }), U.el('th', { text: T('cmp.type') }), U.el('th', { text: T('cmp.options') }));
    $('cmpTable').replaceChildren(U.el('thead', null, head), U.el('tbody', null, ...I.CMP.map((r) => U.el('tr', null,
      U.el('td', { text: r[0] }), U.el('td', { text: en ? r[2] : r[1] }), U.el('td', { text: en ? r[4] : r[3] })))),
    U.el('caption', { class: 'small muted', text: T('cmp.note') }));
  }

  // ------------------------------------------------------------------ language
  function setLang(l) {
    I.set(l); U.storeSet('ppn.lang', I.lang);
    I.apply(document);
    renderSamples();
    $('btnLang').textContent = I.lang === 'en' ? 'ES' : 'EN';
    fillDynamicSelects(); writeUI(); renderCredits(); renderHelpTable(); renderAutoSummary();
    document.querySelectorAll('.info').forEach((i) => i.setAttribute('aria-label', T('info.aria')));
    if (state.bmp) { $('imgInfo').textContent = T('img.loaded', { w: state.imgW, h: state.imgH }); $('drop').querySelector('.drop-title').textContent = T('img.change'); }
    if (state.result) renderAll();
    refreshCropUi();
    renderMixBases(); renderMixGuide($('mixGuide')); if (!$('tab-mix').hidden) renderMixes();
    if ($('dlgStrength').open) renderStrength();
    renderInstallStatus();
  }

  // ------------------------------------------------------------------ wiring
  const AUTO_CHOICES = new Set(['widthMm', 'heightMm', 'frame', 'colors', 'shape', 'split']);
  function onSettingChange(k) {
    if (k === 'frame' && S.frame === 'custom' && !PPN.frames.validPoints(S.customShape)) {
      // nothing drawn yet: open the crop editor with the freehand tool
      selectTab('crop'); if (cropper) cropper.setTool('free');
      msg(T(state.bmp ? 'crop.needDraw' : 'msg.noImage'), state.bmp ? '' : 'err');
    }
    if (k === 'frame' && PPN.frames.forcesSquare(S.frame)) { S.heightMm = S.widthMm; }
    if (k === 'colors') { state.colorsTouched = true; state.sample = null; }
    if (k === 'sort' && state.result) { renumber(); renderAll(); }
    const kitChanged = k === 'pencils' && state.result;
    if (S.uiMode === 'auto' && AUTO_CHOICES.has(k)) applyAuto();
    writeUI();
    if (kitChanged) { renumber(); renderAll(); }
    if (GEOMETRY_KEYS.has(k)) { if (['widthMm', 'heightMm', 'frame', 'radius', 'starPoints', 'starInner', 'customShape', 'fit', 'zoom', 'panX', 'panY', 'bg', 'brightness', 'contrast', 'saturation', 'soften'].includes(k)) updateOriginal(); markOutdated(); }
    if (STYLE_KEYS.has(k) && state.result) queuePreview();
    if (['coverage', 'coats', 'margin'].includes(k) && state.result) { renderPalette(); renderStats(); }
    if (['coverage', 'coats', 'margin', 'mixMax', 'mixMinMl'].includes(k)) mixesChanged();
    if (k === 'liveUpdate' && S.liveUpdate && state.outdated) markOutdated();
    if (cropper) { refreshCropUi(); if (cropVisible()) cropper.redraw(); }
  }
  function init() {
    I.set(U.storeGet('ppn.lang') || 'es');
    I.apply(document);
    $('btnLang').textContent = I.lang === 'en' ? 'ES' : 'EN';
    fillDynamicSelects(); writeUI(); renderCredits(); renderHelpTable(); initViewport(); renderPicker();
    initTips(); initCompare(); initCrop(); initMix(); initApp();
    setUiMode(U.storeGet('ppn.mode') || 'auto');
    renderSamples();
    // the browser may put back old ticks and values when it reopens the page: show what the app really has
    window.addEventListener('pageshow', () => { writeUI(); setTimeout(writeUI, 60); });
    $('modeAuto').addEventListener('click', () => setUiMode('auto'));
    $('modeAdv').addEventListener('click', () => setUiMode('advanced'));
    $('btnToAdv').addEventListener('click', () => setUiMode('advanced'));

    for (const k of Object.keys(SCHEMA)) {
      const el = $(k);
      if (!el) continue;
      const ev = el.type === 'range' || el.type === 'color' ? 'input' : 'change';
      el.addEventListener(ev, () => { readInput(k, el); onSettingChange(k); });
      if (el.type === 'range') el.addEventListener('input', refreshOutputs);
    }
    const sizeInput = (id, key) => $(id).addEventListener('change', () => {
      const v = parseFloat($(id).value);
      if (!isFinite(v) || v <= 0) { writeUI(); return; }
      S[key] = U.clamp(U.toMm(v, S.unit), SCHEMA[key].min, SCHEMA[key].max);
      if (PPN.frames.forcesSquare(S.frame)) { S.widthMm = S.heightMm = S[key]; }
      fillDynamicSelects(); onSettingChange(key);
    });
    sizeInput('width', 'widthMm'); sizeInput('height', 'heightMm');
    $('preset').addEventListener('change', () => {
      const p = SIZE_PRESETS.find(([id]) => id === $('preset').value);
      if (!p || !p[1]) return;
      const landscape = S.widthMm > S.heightMm;
      S.widthMm = landscape ? p[2] : p[1]; S.heightMm = landscape ? p[1] : p[2];
      if (p[0] === 'mural' && S.unit !== 'm') S.unit = 'm';
      if (PPN.frames.forcesSquare(S.frame)) S.heightMm = S.widthMm;
      onSettingChange('widthMm');
    });
    $('btnSwap').addEventListener('click', () => { [S.widthMm, S.heightMm] = [S.heightMm, S.widthMm]; onSettingChange('widthMm'); });
    $('btnRatio').addEventListener('click', () => {
      if (!state.bmp) { msg(T('msg.noImage'), 'err'); return; }
      S.heightMm = U.clamp(S.widthMm * state.imgH / state.imgW, 10, 50000);
      if (PPN.frames.forcesSquare(S.frame)) S.frame = 'rect';
      fillDynamicSelects(); onSettingChange('heightMm');
    });
    $('customPalette').addEventListener('input', () => { refreshInfo(); markOutdated(); });
    $('paletteFile').addEventListener('change', async (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      try {
        if (f.size > 512 * 1024) throw Object.assign(new Error('big'), { i18n: 'err.paletteTooBig' });
        const list = PPN.palette.parsePalette(await f.text(), f.name);
        $('customPalette').value = list.map((c) => (c.name ? `${c.hex} ${c.name}` : c.hex)).join('\n');
        S.paletteMode = 'custom'; writeUI(); markOutdated(); msg(T('col.customCount', { n: list.length }), 'ok');
      } catch (er) { msg(errText(er), 'err'); }
    });
    $('btnClearPicker').addEventListener('click', () => { state.picker = []; renderPicker(); markOutdated(); });

    // image input: picker, drag & drop, paste
    $('fileInput').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) loadImage(f); });
    const drop = $('drop');
    ['dragenter', 'dragover'].forEach((ev) => document.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((ev) => document.addEventListener(ev, (e) => { e.preventDefault(); if (ev === 'drop' || e.target === document.documentElement) drop.classList.remove('over'); }));
    document.addEventListener('drop', (e) => { const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) loadImage(f); });
    document.addEventListener('paste', (e) => {
      if (e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT')) return;
      const item = [...(e.clipboardData ? e.clipboardData.items : [])].find((i) => i.type.startsWith('image/'));
      if (item) { e.preventDefault(); loadImage(item.getAsFile()); }
    });

    // eyedropper on the original preview
    $('origCanvas').addEventListener('click', (e) => {
      if (!state.origComposed) return;
      if (S.paletteMode !== 'picker') { msg(T('col.pickerOnly')); return; }
      const c = $('origCanvas'), r = c.getBoundingClientRect();
      const x = Math.floor((e.clientX - r.left) * c.width / r.width), y = Math.floor((e.clientY - r.top) * c.height / r.height);
      const src = state.origComposed.canvas.getContext('2d').getImageData(U.clamp(x - 2, 0, c.width - 5), U.clamp(y - 2, 0, c.height - 5), 5, 5).data;
      let rr = 0, gg = 0, bb = 0; for (let i = 0; i < src.length; i += 4) { rr += src[i]; gg += src[i + 1]; bb += src[i + 2]; }
      const hex = U.hex([rr / 25, gg / 25, bb / 25]);
      if (!state.picker.includes(hex) && state.picker.length < PPN.palette.MAX_COLORS) { state.picker.push(hex); renderPicker(); markOutdated(); }
      msg(T('col.pickerAdded', { hex }), 'ok');
    });

    // tabs
    document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => selectTab(tab.dataset.tab)));
    ['vFill', 'vLines', 'vNumbers'].forEach((id) => $(id).addEventListener('change', renderPreview));

    $('btnGenerate').addEventListener('click', generate);
    $('btnCancel').addEventListener('click', () => { if (state.token) state.token.cancelled = true; });
    document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); generate(); } });
    document.querySelectorAll('.exp').forEach((b) => b.addEventListener('click', () => doExport(b.dataset.exp)));
    $('btnSaveProject').addEventListener('click', saveProject);
    $('projectFile').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) loadProject(f); });
    $('btnPrint').addEventListener('click', printPoster);
    $('btnSavePdf').addEventListener('click', savePdf);
    $('btnPrintReal').addEventListener('click', printReal);
    $('btnUndo').addEventListener('click', undo);
    $('btnPalToCustom').addEventListener('click', () => {
      if (!state.result) return;
      $('customPalette').value = rowsNow().map((r) => `${r.hex} ${r.number}`).join('\n');
      S.paletteMode = 'custom'; writeUI(); msg(T('msg.copied'), 'ok');
    });

    // dialogs
    const open = (id) => () => { const d = $(id); if (d.showModal) d.showModal(); else d.setAttribute('open', ''); };
    $('btnPrivacy').addEventListener('click', open('dlgPrivacy'));
    $('btnCredits').addEventListener('click', open('dlgCredits'));
    $('btnHelp').addEventListener('click', open('dlgHelp'));
    $('btnInstall').addEventListener('click', () => { renderInstallStatus(); open('dlgInstall')(); });
    document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
    document.querySelectorAll('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));
    $('btnForget').addEventListener('click', () => { U.storeClear(); msg(T('msg.forgot'), 'ok'); });
    $('btnLang').addEventListener('click', () => setLang(I.lang === 'en' ? 'es' : 'en'));
  }

  // exposed for automated checks in the browser console (read-only helpers)
  PPN.app = { state, settings: S, generate, doExport };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(window.PPN = window.PPN || {});
