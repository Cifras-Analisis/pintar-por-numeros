/*
 * render.js — builds real-size SVG files (1 user unit = 1 mm) with layers, PNG rasters with DPI metadata,
 * and legend / palette tables.
 * Original code for this project (MIT License, see LICENSE). Label sizing follows the idea of upstream
 * drakarah/paintbynumbersgenerator (MIT): numbers are fitted into the box found with polylabel.
 */
(function (PPN) {
  'use strict';
  const U = PPN.util;
  const n = U.n;
  const FONT = 'Arial, Helvetica, sans-serif';

  /** Palette rows with statistics, in numbering order. */
  function paletteRows(result, numbering, paint) {
    const areas = new Float64Array(result.colors.length), counts = new Int32Array(result.colors.length);
    for (const r of result.regions) { areas[r.c] += r.area; counts[r.c]++; }
    let total = 0; for (const a of areas) total += a;
    const cover = paint ? paint.coverage : 100, coats = paint ? paint.coats : 1, margin = paint ? paint.margin : 0;
    return numbering.order.map((ci) => ({
      idx: ci, number: numbering.num[ci], rgb: result.colors[ci].slice(0, 3), hex: U.hex(result.colors[ci]), codes: PPN.codes.codes(result.colors[ci]),
      regions: counts[ci], areaMm2: areas[ci], areaPct: total ? (100 * areas[ci]) / total : 0,
      ml: (areas[ci] / 1e6) * cover * coats * (1 + margin / 100),
    }));
  }

  function fontFor(box, number, o) {
    const digits = String(number).length;
    const fit = Math.min(box * 1.05, (box * 0.95) / (0.58 * digits));
    return U.clamp(fit, o.minFont, Math.max(o.minFont, o.maxFont));
  }

  function textColorFor(rgb, o) {
    if (!o.autoContrast) return o.labelColor;
    return U.luminance(rgb) > 0.35 ? '#000000' : '#ffffff';
  }

  /**
   * Builds the SVG markup.
   * o: { W, H, frame, numbering, layers: {fill, outline, labels, frame, legend}, lineColor, lineWidth, labelColor,
   *      minFont, maxFont, frameColor, frameWidth, autoContrast, clip, background, legendRows, title, lang, forPreview }
   */
  function svg(result, o) {
    const W = o.W, H = o.H, L = o.layers;
    const parts = [];
    const legendH = L.legend && o.legendRows ? legendHeight(o.legendRows.length, W) : 0;
    const TH = H + legendH;
    const seam = Math.max(W, H) / 3000;
    const t = (k) => PPN.i18n.t(k);
    if (!o.forPreview) parts.push('<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n');
    parts.push(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" version="1.1" width="${n(W)}mm" height="${n(TH)}mm" viewBox="0 0 ${n(W)} ${n(TH)}">\n`);
    if (!o.forPreview) {
      parts.push(`<title>${U.escXml(o.title || 'Paint by numbers')}</title>\n`);
      parts.push(`<desc>${U.escXml(t('svg.desc'))} ${n(W)} x ${n(H)} mm. Pintar por numeros / Paint by numbers (MIT). Region algorithm: drakarah/paintbynumbersgenerator (MIT). Voronoi/Delaunay: d3-delaunay (ISC).</desc>\n`);
    }
    const framePath = PPN.frames.pathD(o.frame.shape, W, H, o.frame.opt);
    const pre = o.idPrefix || 'ppn';
    const clipAttr = o.clip ? ` clip-path="url(#${pre}-frame-clip)"` : '';
    if (o.clip) parts.push(`<defs><clipPath id="${pre}-frame-clip"><path d="${framePath}"/></clipPath></defs>\n`);
    const layer = (id, label, attrs) => `<g id="${o.forPreview ? pre + '-' : ''}${id}" inkscape:groupmode="layer" inkscape:label="${U.escXml(label)}"${attrs || ''}>\n`;
    if (o.background) parts.push(`<rect x="0" y="0" width="${n(W)}" height="${n(TH)}" fill="${o.background}"/>\n`);

    // ---- fills (one path per colour, so every colour can be selected at once in other programs)
    if (L.fill) {
      parts.push(layer('layer-fill', t('layer.fill'), clipAttr));
      if (result.kind === 'circles') {
        const by = result.colors.map(() => []);
        for (const r of result.regions) by[r.c].push(`<circle cx="${n(r.circle[0])}" cy="${n(r.circle[1])}" r="${n(r.circle[2])}"/>`);
        by.forEach((list, ci) => { if (list.length) parts.push(`<g fill="${U.hex(result.colors[ci])}" data-color="${o.numbering.num[ci]}">${list.join('')}</g>\n`); });
      } else {
        const by = result.colors.map(() => []);
        for (const r of result.regions) by[r.c].push(r.d);
        by.forEach((list, ci) => {
          if (!list.length) return;
          const hx = U.hex(result.colors[ci]);
          parts.push(`<path fill="${hx}" stroke="${hx}" stroke-width="${n(seam)}" stroke-linejoin="round" data-color="${o.numbering.num[ci]}" d="${list.join('')}"/>\n`);
        });
      }
      parts.push('</g>\n');
    }
    // ---- outlines
    if (L.outline) {
      parts.push(layer('layer-outline', t('layer.outline'), `${clipAttr} fill="none" stroke="${o.lineColor}" stroke-width="${n(o.lineWidth)}" stroke-linejoin="round" stroke-linecap="round"`));
      if (result.kind === 'circles') {
        const list = result.regions.map((r) => `<circle cx="${n(r.circle[0])}" cy="${n(r.circle[1])}" r="${n(r.circle[2])}"/>`);
        for (let i = 0; i < list.length; i += 2000) parts.push(list.slice(i, i + 2000).join('') + '\n');
      } else {
        const ol = result.outlines;
        for (let i = 0; i < ol.length; i += 400) parts.push(`<path d="${ol.slice(i, i + 400).join('')}"/>\n`);
      }
      parts.push('</g>\n');
    }
    // ---- numbers
    if (L.labels) {
      parts.push(layer('layer-labels', t('layer.labels'), ` font-family="${FONT}" text-anchor="middle"${o.autoContrast ? '' : ` fill="${o.labelColor}"`}`));
      for (const r of result.regions) {
        if (!r.label) continue;
        const num = o.numbering.num[r.c];
        const fs = fontFor(r.label.box, num, o);
        const fill = o.autoContrast ? ` fill="${textColorFor(result.colors[r.c], o)}"` : '';
        parts.push(`<text x="${n(r.label.x)}" y="${n(r.label.y + fs * 0.35)}" font-size="${n(fs)}"${fill}>${num}</text>`);
      }
      parts.push('\n</g>\n');
    }
    // ---- frame line
    if (L.frame) {
      parts.push(layer('layer-frame', t('layer.frame'), ''));
      parts.push(`<path d="${framePath}" fill="none" stroke="${o.frameColor}" stroke-width="${n(o.frameWidth)}"/>\n</g>\n`);
    }
    // ---- legend under the artwork
    if (legendH) parts.push(legendSVG(o.legendRows, W, H, o));
    parts.push('</svg>\n');
    return parts.join('');
  }

  function legendHeight(count, W) {
    const cols = Math.max(1, Math.floor(W / 42));
    return 14 + Math.ceil(count / cols) * 13;
  }
  function legendSVG(rows, W, y0, o) {
    const cols = Math.max(1, Math.floor(W / 42)), cw = W / cols;
    let s = `<g id="layer-legend" inkscape:groupmode="layer" inkscape:label="${U.escXml(PPN.i18n.t('layer.legend'))}" font-family="${FONT}" font-size="3.2" fill="#222">\n`;
    rows.forEach((r, i) => {
      const cx = (i % cols) * cw + 2, cy = y0 + 8 + Math.floor(i / cols) * 13;
      s += `<rect x="${n(cx)}" y="${n(cy)}" width="9" height="10" rx="1" fill="${r.hex}" stroke="#555" stroke-width="0.2"/>`;
      s += `<text x="${n(cx + 11)}" y="${n(cy + 3.4)}" font-weight="bold">${r.number}</text>`;
      s += `<text x="${n(cx + 11)}" y="${n(cy + 6.6)}" font-size="2.6" fill="#555">${r.hex}</text>`;
      s += `<text x="${n(cx + 11)}" y="${n(cy + 9.6)}" font-size="2.3" fill="#555">${r.codes.cmyk}</text>\n`;
    });
    return s + '</g>\n';
  }

  /** Stand-alone legend page (A4 width, grows in height), with paint estimate columns. */
  function legendSheet(rows, o) {
    const W = 210, rowH = 9, top = 36;
    const H = Math.max(297, top + rows.length * rowH + 20);
    const t = (k) => PPN.i18n.t(k);
    const f1 = (v) => PPN.i18n.num(v, 1), f2 = (v) => PPN.i18n.num(v, 2);
    let s = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${W}mm" height="${n(H)}mm" viewBox="0 0 ${W} ${n(H)}" font-family="${FONT}">\n`;
    s += `<rect width="${W}" height="${n(H)}" fill="#ffffff"/>\n`;
    s += `<text x="12" y="14" font-size="6" font-weight="bold">${U.escXml(t('legend.title'))}</text>\n`;
    s += `<text x="12" y="20" font-size="3" fill="#555">${U.escXml(o.subtitle || '')}</text>\n`;
    s += `<text x="12" y="25" font-size="2.5" fill="#777">${U.escXml(t('legend.codesNote'))}</text>\n`;
    // x position, header; codes are plain numbers in the order the header gives (as in Photoshop's fields)
    const cols = [[12, t('legend.no')], [20, t('legend.color')], [35, 'HEX'], [50, 'C M Y K %'], [71, 'R G B'], [91, 'H° S% B%'], [112, 'L a b'],
      [133, t('legend.area')], [152, '%'], [163, 'ml'], [178, t('legend.regions')]];
    s += `<text x="50" y="${top - 6}" font-size="2.4" fill="#777">${U.escXml(t('legend.cmykHead'))}</text>`;
    s += `<text x="71" y="${top - 6}" font-size="2.4" fill="#777">${U.escXml(t('legend.psHead'))}</text>`;
    cols.forEach(([x, h]) => { s += `<text x="${x}" y="${top - 2}" font-size="2.8" font-weight="bold">${U.escXml(h)}</text>`; });
    s += '\n';
    rows.forEach((r, i) => {
      const y = top + i * rowH, ty = n(y + 5.8), v = r.codes.values;
      const area = r.areaMm2 >= 1e6 ? f2(r.areaMm2 / 1e6) + ' m²' : f1(r.areaMm2 / 100) + ' cm²';
      const cells = [r.hex, v.cmyk.join(' '), v.rgb.join(' '), `${v.hsb[0]}° ${v.hsb[1]} ${v.hsb[2]}`, v.lab.join(' '), area, f1(r.areaPct), f1(r.ml), String(r.regions)];
      s += `<line x1="12" x2="198" y1="${n(y)}" y2="${n(y)}" stroke="#ddd" stroke-width="0.2"/>`;
      s += `<text x="12" y="${ty}" font-size="3.6" font-weight="bold">${r.number}</text>`;
      s += `<rect x="20" y="${n(y + 1.5)}" width="12" height="6" rx="1" fill="${r.hex}" stroke="#666" stroke-width="0.2"/>`;
      cells.forEach((c, k) => { s += `<text x="${cols[k + 2][0]}" y="${ty}" font-size="2.8">${U.escXml(c)}</text>`; });
      s += '\n';
    });
    s += `<text x="12" y="${n(H - 8)}" font-size="2.6" fill="#777">${U.escXml(o.footer || '')}</text>\n</svg>\n`;
    return { svg: s, W, H };
  }

  // ---------- PNG ----------
  const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
  const crc32 = (bytes) => { let c = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  /** Inserts a pHYs chunk so other programs open the PNG at the right physical size. */
  async function withDpi(blob, dpi) {
    const buf = new Uint8Array(await blob.arrayBuffer());
    const ppm = Math.round(dpi / 0.0254);
    const chunk = new Uint8Array(21);
    const dv = new DataView(chunk.buffer);
    dv.setUint32(0, 9); chunk.set([0x70, 0x48, 0x59, 0x73], 4); dv.setUint32(8, ppm); dv.setUint32(12, ppm); chunk[16] = 1;
    dv.setUint32(17, crc32(chunk.subarray(4, 17)));
    const ihdrEnd = 8 + 25; // signature + IHDR chunk
    const out = new Uint8Array(buf.length + 21);
    out.set(buf.subarray(0, ihdrEnd), 0); out.set(chunk, ihdrEnd); out.set(buf.subarray(ihdrEnd), ihdrEnd + 21);
    return new Blob([out], { type: 'image/png' });
  }
  /** Rasterises SVG markup (local blob URL only). */
  function svgToPng(svgText, wPx, hPx, dpi, background) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml' }));
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = wPx; c.height = hPx;
          const ctx = c.getContext('2d');
          if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, wPx, hPx); }
          ctx.drawImage(img, 0, 0, wPx, hPx);
          URL.revokeObjectURL(url);
          c.toBlob((b) => { if (!b) return reject(new Error('png')); withDpi(b, dpi).then(resolve, () => resolve(b)); }, 'image/png');
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('svg render')); };
      img.src = url;
    });
  }
  const MAX_SIDE = 12000, MAX_PIXELS = 120e6;
  function pngSize(Wmm, Hmm, dpi) {
    let w = Math.round(Wmm / 25.4 * dpi), h = Math.round(Hmm / 25.4 * dpi), d = dpi, reduced = false;
    while (w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS) { d *= 0.9; w = Math.round(Wmm / 25.4 * d); h = Math.round(Hmm / 25.4 * d); reduced = true; }
    return { w, h, dpi: Math.round(d), reduced };
  }

  PPN.render = { svg, paletteRows, legendSheet, svgToPng, pngSize, fontFor };
})(window.PPN = window.PPN || {});
