/*
 * imageprep.js — loads the user's image locally, crops/fits it to the chosen physical size, applies the
 * pre-adjustments and rasterises the frame mask. Nothing leaves the browser.
 * Original code for this project (MIT License, see LICENSE).
 */
(function (PPN) {
  'use strict';
  const U = PPN.util;
  const MAX_FILE = 50 * 1024 * 1024, MAX_SIDE = 20000, MAX_PIXELS = 120e6;
  const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp', 'image/avif'];

  function err(k) { const e = new Error(k); e.i18n = k; return e; }

  /** Decodes an image File/Blob. Returns an ImageBitmap (EXIF orientation applied by the browser). */
  async function loadFile(file) {
    if (!file) throw err('err.noFile');
    if (file.size > MAX_FILE) throw err('err.fileTooBig');
    if (file.type && !TYPES.includes(file.type)) throw err('err.fileType');
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) {
      try { bmp = await createImageBitmap(file); } catch (e2) { throw err('err.decode'); }
    }
    if (bmp.width > MAX_SIDE || bmp.height > MAX_SIDE || bmp.width * bmp.height > MAX_PIXELS) { bmp.close && bmp.close(); throw err('err.imageTooLarge'); }
    return bmp;
  }

  /** Decodes a data URL (from a saved project) without any network API. */
  async function loadDataUrl(url) {
    const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(url);
    if (!m) throw err('err.projectImage');
    const bin = atob(m[2]);
    if (bin.length > MAX_FILE) throw err('err.fileTooBig');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return loadFile(new Blob([bytes], { type: m[1] }));
  }

  /** Re-encodes the source image through a canvas (drops EXIF/GPS and other metadata). */
  function imageToDataUrl(bmp, maxSide) {
    const s = Math.min(1, (maxSide || 4096) / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.92);
  }

  function procSize(W, H, detail) {
    const long = U.clamp(Math.round(detail), 200, 3000);
    return W >= H ? { w: long, h: Math.max(8, Math.round(long * H / W)) } : { w: Math.max(8, Math.round(long * W / H)), h: long };
  }

  function boxBlur(data, w, h, r) {
    const tmp = new Uint8ClampedArray(data.length);
    const pass = (src, dst, horiz) => {
      for (let a = 0; a < (horiz ? h : w); a++) {
        for (let ch = 0; ch < 3; ch++) {
          let acc = 0; const len = horiz ? w : h;
          const at = (b) => (horiz ? (a * w + b) : (b * w + a)) * 4 + ch;
          for (let b = -r; b <= r; b++) acc += src[at(U.clamp(b, 0, len - 1))];
          for (let b = 0; b < len; b++) {
            dst[at(b)] = acc / (2 * r + 1);
            acc += src[at(Math.min(len - 1, b + r + 1))] - src[at(Math.max(0, b - r))];
          }
        }
      }
    };
    for (let i = 0; i < 2; i++) { pass(data, tmp, true); pass(tmp, data, false); }
  }

  /**
   * Composes the processing raster.
   * layout: { W, H, frame:{shape,opt}, fit, zoom, panX, panY, bg }  adjust: { brightness, contrast, saturation, soften, detail }
   * Returns { canvas, input: {width, height, data, mask} }
   */
  function compose(bmp, layout, adjust) {
    const { w, h } = procSize(layout.W, layout.H, adjust.detail);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = layout.bg || '#ffffff'; ctx.fillRect(0, 0, w, h);
    const base = layout.fit === 'contain' ? Math.min(w / bmp.width, h / bmp.height) : Math.max(w / bmp.width, h / bmp.height);
    const sc = base * U.clamp(layout.zoom || 1, 0.2, 10);
    const dw = bmp.width * sc, dh = bmp.height * sc;
    const dx = (w - dw) / 2 - (layout.panX || 0) * (dw - w) / 2;
    const dy = (h - dh) / 2 - (layout.panY || 0) * (dh - h) / 2;
    const blurPx = U.clamp(+adjust.soften || 0, 0, 12) * (w / 1000);
    let blurred = false;
    if (blurPx > 0 && 'filter' in ctx) { ctx.filter = `blur(${blurPx.toFixed(2)}px)`; blurred = ctx.filter !== 'none'; }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, dx, dy, dw, dh);
    ctx.filter = 'none';
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    if (blurPx > 0 && !blurred) boxBlur(d, w, h, Math.max(1, Math.round(blurPx)));
    const b = (+adjust.brightness || 0) * 2.55, ct = (+adjust.contrast || 0) * 2.55, sat = 1 + (+adjust.saturation || 0) / 100;
    const f = (259 * (ct + 255)) / (255 * (259 - ct));
    if (b || ct || sat !== 1) {
      for (let p = 0; p < d.length; p += 4) {
        let r = d[p] + b, g = d[p + 1] + b, bl = d[p + 2] + b;
        r = f * (r - 128) + 128; g = f * (g - 128) + 128; bl = f * (bl - 128) + 128;
        const gray = 0.299 * r + 0.587 * g + 0.114 * bl;
        d[p] = gray + (r - gray) * sat; d[p + 1] = gray + (g - gray) * sat; d[p + 2] = gray + (bl - gray) * sat;
      }
    }
    ctx.putImageData(img, 0, 0);
    // frame mask
    const mc = document.createElement('canvas'); mc.width = w; mc.height = h;
    const mctx = mc.getContext('2d', { willReadFrequently: true });
    mctx.setTransform(w / layout.W, 0, 0, h / layout.H, 0, 0);
    mctx.fillStyle = '#000';
    mctx.fill(new Path2D(PPN.frames.pathD(layout.frame.shape, layout.W, layout.H, layout.frame.opt)));
    const md = mctx.getImageData(0, 0, w, h).data;
    const mask = new Uint8Array(w * h);
    let inside = 0;
    const data = new Uint8ClampedArray(d.length);
    for (let i = 0, p = 0; i < w * h; i++, p += 4) {
      const m = md[p + 3] >= 128 ? 1 : 0; mask[i] = m; inside += m;
      data[p] = d[p]; data[p + 1] = d[p + 1]; data[p + 2] = d[p + 2]; data[p + 3] = m ? 255 : 0;
    }
    if (!inside) throw err('err.emptyFrame');
    return { canvas: c, input: { width: w, height: h, data, mask: inside === w * h ? null : mask } };
  }

  PPN.prep = { loadFile, loadDataUrl, imageToDataUrl, compose, procSize };
})(window.PPN = window.PPN || {});
