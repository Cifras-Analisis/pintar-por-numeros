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
        const ol = (o.colourOutlines && result.colourOutlines) || result.outlines;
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
    // x position, header; CMYK as plain numbers in the order the header gives
    const cols = [[12, t('legend.no')], [22, t('legend.color')], [44, 'HEX'], [68, 'C M Y K %'], [104, t('legend.area')], [134, '%'], [152, 'ml'], [172, t('legend.regions')]];
    if (o.noPaint) cols.splice(6, 1);
    s += `<text x="68" y="${top - 6}" font-size="2.4" fill="#777">${U.escXml(t('legend.cmykHead'))}</text>`;
    cols.forEach(([x, h]) => { s += `<text x="${x}" y="${top - 2}" font-size="3" font-weight="bold">${U.escXml(h)}</text>`; });
    s += '\n';
    rows.forEach((r, i) => {
      const y = top + i * rowH, ty = n(y + 5.8), v = r.codes.values;
      const area = r.areaMm2 >= 1e6 ? f2(r.areaMm2 / 1e6) + ' m²' : f1(r.areaMm2 / 100) + ' cm²';
      const cells = [r.hex, v.cmyk.join(' '), area, f1(r.areaPct), f1(r.ml), String(r.regions)];
      if (o.noPaint) cells.splice(4, 1);
      s += `<line x1="12" x2="198" y1="${n(y)}" y2="${n(y)}" stroke="#ddd" stroke-width="0.2"/>`;
      s += `<text x="12" y="${ty}" font-size="3.6" font-weight="bold">${r.number}</text>`;
      s += `<rect x="22" y="${n(y + 1.5)}" width="16" height="6" rx="1" fill="${r.hex}" stroke="#666" stroke-width="0.2"/>`;
      cells.forEach((c, k) => { s += `<text x="${cols[k + 2][0]}" y="${ty}" font-size="3.2">${U.escXml(c)}</text>`; });
      s += '\n';
    });
    s += `<text x="12" y="${n(H - 8)}" font-size="2.6" fill="#777">${U.escXml(o.footer || '')}</text>\n</svg>\n`;
    return { svg: s, W, H };
  }

  /** Text cut with "…" so that it fits in `max` mm at the given font size. */
  let ruler = null;
  function fitText(text, size, max, bold) {
    if (!ruler) ruler = document.createElement('canvas').getContext('2d');
    ruler.font = (bold ? 'bold ' : '') + '100px Arial, Helvetica, sans-serif';
    const w = (t) => (ruler.measureText(t).width * size) / 100;
    let t = String(text);
    if (w(t) <= max) return t;
    while (t.length > 1 && w(t + '…') > max) t = t.slice(0, -1);
    return t.trimEnd() + '…';
  }

  /**
   * Paint-mixing pages (A4, as many as needed), one row per number:
   * items: [{ number, hex, mix, quality, prep, need, paints: [{ hex, ml, name, parts, tool }] }] with texts already formatted.
   * o: { title, subtitle, notes: [text], footer, page: (i, n) => text }
   */
  function mixSheets(items, o) {
    const W = 210, H = 297, left = 12, right = 198, top = 42, rowH = 17.5, colX = 55, colW = 36;
    const perPage = Math.floor((H - 14 - top) / rowH), count = Math.max(1, Math.ceil(items.length / perPage));
    const txt = (x, y, size, text, extra) => `<text x="${n(x)}" y="${n(y)}" font-size="${size}"${extra || ''}>${U.escXml(text)}</text>`;
    const BOLD = ' font-weight="bold"', GREY = ' fill="#555"';
    const box = (x, y, w, h, hex) => `<rect x="${n(x)}" y="${n(y)}" width="${w}" height="${h}" rx="0.8" fill="${hex}" stroke="#666" stroke-width="0.2"/>`;
    const pages = [];
    for (let p = 0; p < count; p++) {
      let s = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" font-family="${FONT}">\n`;
      s += `<rect width="${W}" height="${H}" fill="#ffffff"/>\n`;
      s += txt(left, 14, 6, o.title, BOLD) + txt(right, 14, 3, o.page(p + 1, count), GREY + ' text-anchor="end"');
      s += txt(left, 20, 3, fitText(o.subtitle, 3, right - left), GREY);
      o.notes.forEach((t, i) => { s += txt(left, 25.5 + i * 3.6, 2.7, fitText(t, 2.7, right - left), GREY); });
      s += '\n';
      items.slice(p * perPage, (p + 1) * perPage).forEach((it, i) => {
        const y = top + i * rowH;
        s += `<line x1="${left}" x2="${right}" y1="${n(y)}" y2="${n(y)}" stroke="#ddd" stroke-width="0.2"/>`;
        s += txt(left, y + 7, 4.6, String(it.number), BOLD);
        // colour of the number -> colour expected from the mix (arrow drawn: the PDF font has no arrow)
        s += box(23, y + 2, 11, 6, it.hex) + box(39, y + 2, 11, 6, it.mix);
        s += `<path d="M35 ${n(y + 5)}H38M37 ${n(y + 4.2)}L38 ${n(y + 5)}L37 ${n(y + 5.8)}" fill="none" stroke="#666" stroke-width="0.3"/>`;
        [it.quality, it.prep, it.need].forEach((t, k) => { s += txt(23, y + 10.8 + k * 2.6, 2.3, fitText(t, 2.3, colX - 25), GREY); });
        it.paints.forEach((q, k) => {
          const x = colX + k * colW, tw = colW - 7;
          s += box(x, y + 2, 4.5, 4.5, q.hex);
          s += txt(x + 6, y + 5.6, 3.8, q.ml, BOLD);
          s += txt(x + 6, y + 9.2, 2.55, fitText(q.name, 2.55, tw));
          s += txt(x + 6, y + 12.2, 2.3, fitText(q.parts, 2.3, tw), GREY);
          s += txt(x + 6, y + 15, 2.3, fitText(q.tool, 2.3, tw), GREY);
        });
        s += '\n';
      });
      s += txt(left, H - 8, 2.6, o.footer || '', ' fill="#777"') + '\n</svg>\n';
      pages.push({ svg: s, W, H });
    }
    return pages;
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

  PPN.render = { svg, paletteRows, legendSheet, mixSheets, svgToPng, pngSize, fontFor };
})(window.PPN = window.PPN || {});
