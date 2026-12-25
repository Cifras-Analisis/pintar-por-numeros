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
    const fit = Math.min(box * 0.7, (box * 0.8) / (0.58 * digits));
    const min = digits > 2 ? o.minFont * 0.85 : o.minFont; // or a line of the drawing covers the first digit (11M -> 1M)
    return U.clamp(fit, min, Math.max(o.minFont, o.maxFont));
  }

  /**
   * Colour of a number on the uncoloured template: the one its area will have, but always pale, so that it disappears
   * under the pencil or the paint; very light colours are darkened just enough to be read on white paper.
   */
  function tintFor(rgb) {
    const L = (c) => U.lab(c)[0], mix = (to, t) => rgb.slice(0, 3).map((v) => v + (to - v) * t);
    const now = L(rgb), goal = U.clamp(now, 77, 84);
    if (Math.abs(now - goal) < 0.5) return U.hex(rgb);
    let lo = 0, hi = 1; const to = now < goal ? 255 : 0;
    for (let i = 0; i < 14; i++) { const t = (lo + hi) / 2; if ((L(mix(to, t)) < goal) === (to === 255)) lo = t; else hi = t; }
    return U.hex(mix(to, lo).map(Math.round));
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

    // ---- coloured pencils: every colour is the pencil's own colour with the paper showing through the strokes.
    // data-pencil / data-grain tell pdf.js how to draw the same thing
    const shades = L.fill && o.pencil ? result.colors.map((c) => o.pencil.shade(U.hex(c))) : null;
    if (shades) {
      const T = Math.max(W, H) / 5;
      parts.push('<defs>');
      for (const l of new Set(shades.filter(Boolean).map((q) => q.level))) parts.push(`<image id="${pre}-grain-${l}" width="${n(T)}" height="${n(T)}" preserveAspectRatio="none" href="${PPN.pencils.grain(l).url}"/>`);
      shades.forEach((q, ci) => {
        if (q) parts.push(`<pattern id="${pre}-pencil-${ci}" width="${n(T)}" height="${n(T)}" patternUnits="userSpaceOnUse" patternTransform="rotate(${ci % 2 ? -52 : -30})" data-pencil="${q.hex}" data-grain="${q.level}"><rect width="${n(T)}" height="${n(T)}" fill="${q.hex}"/><use href="#${pre}-grain-${q.level}"/></pattern>`);
      });
      parts.push('</defs>\n');
    }
    const paintOf = (ci) => (shades && shades[ci] ? `url(#${pre}-pencil-${ci})` : U.hex(result.colors[ci]));

    // ---- fills (one path per colour, so every colour can be selected at once in other programs)
    if (L.fill) {
      parts.push(layer('layer-fill', t('layer.fill'), clipAttr));
      if (result.kind === 'circles') {
        const by = result.colors.map(() => []);
        const dot = ([x, y, r]) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`;
        // with the pencil texture, one path per colour: filling thousands of circles one by one is very slow to print
        for (const r of result.regions) by[r.c].push(shades ? dot(r.circle) : `<circle cx="${n(r.circle[0])}" cy="${n(r.circle[1])}" r="${n(r.circle[2])}"/>`);
        by.forEach((list, ci) => { if (list.length) parts.push(`<g fill="${paintOf(ci)}" data-color="${o.numbering.num[ci]}">${shades ? `<path d="${list.join('')}"/>` : list.join('')}</g>\n`); });
      } else {
        const by = result.colors.map(() => []);
        for (const r of result.regions) by[r.c].push(r.d);
        by.forEach((list, ci) => {
          if (!list.length) return;
          const hx = paintOf(ci);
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
      parts.push(layer('layer-labels', t('layer.labels'), ` font-family="${FONT}" text-anchor="middle"${o.autoContrast ? ' fill-opacity="0.62"' : ` fill="${o.labelColor}"`}`));
      const tints = !o.autoContrast && o.labelTint ? result.colors.map(tintFor) : null;
      for (const r of result.regions) {
        if (!r.label) continue;
        const num = o.numbering.num[r.c];
        const fs = fontFor(r.label.box, num, o);
        const fill = o.autoContrast ? ` fill="${textColorFor(result.colors[r.c], o)}"` : tints ? ` fill="${tints[r.c]}"` : '';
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

  let ruler = null;
  /** Width in mm of a text at a font size in mm. */
  function textWidth(text, size, bold) {
    if (!ruler) ruler = document.createElement('canvas').getContext('2d');
    ruler.font = (bold ? 'bold ' : '') + '100px Arial, Helvetica, sans-serif';
    return (ruler.measureText(text).width * size) / 100;
  }
  /** Fits a text in `max` mm: first a slightly smaller size (down to 82 %), then cut with "…". Returns [text, size]. */
  function fitText(text, size, max, bold) {
    let t = String(text);
    const w = textWidth(t, size, bold);
    if (w <= max) return [t, size];
    const short = t.replace(/ \([^)]*\)$/, ''); // "Red (cadmium or naphthol)" -> "Red" rather than a cut name
    if (short !== t && size * max / w < size * 0.82) return fitText(short, size, max, bold);
    size = Math.max(size * 0.82, (size * max) / w);
    if (textWidth(t, size, bold) <= max + 0.01) return [t, size];
    while (t.length > 1 && textWidth(t + '…', size, bold) > max) t = t.slice(0, -1);
    return [t.trimEnd() + '…', size];
  }
  function wrapText(text, size, max) {
    const lines = []; let cur = '';
    for (const w of String(text).split(' ')) { const t = cur ? cur + ' ' + w : w; if (cur && textWidth(t, size) > max) { lines.push(cur); cur = w; } else cur = t; }
    return cur ? lines.concat(cur) : lines;
  }

  /**
   * Recipe pages (A4, as many as needed): two columns, one line per paint, each recipe only as tall as it needs.
   * items: [{ number, hex, mix, foot, mark, empty, paints: [{ hex, label, name, parts }] }] with texts already formatted;
   * foot: short text under the swatches; mark: under the number; empty: text shown when there is nothing to apply. o: { title, subtitle, notes: [text], footer, box: { title, items: [{ hex, name, text, used }] }, labelWidth, blue, keys: [{ label, text }], page: (i, n) => text }
   * When the last page would be left half empty, everything grows a little to use the paper.
   */
  function mixSheets(items, o) {
    const W = 210, H = 297, left = 9, right = 201, gutter = 5, bottom = H - 11;
    const colW = (right - left - gutter) / 2;
    // o.blue: blue writing, for printers that are running out of black ink
    const INK = o.blue ? { text: '#1f4e9e', grey: '#3d66ad', off: '#7f9ac6', foot: '#5b7db8', edge: '#5b7db8', line: '#a9bfe2', band: '#e6eefa' } : { text: '#000000', grey: '#444', off: '#888', foot: '#777', edge: '#555', line: '#bbb', band: '#eeeeee' };
    const txt = (x, y, size, text, extra) => `<text x="${n(x)}" y="${n(y)}" font-size="${n(size)}"${/ fill=/.test(extra || '') ? '' : ` fill="${INK.text}"`}${extra || ''}>${U.escXml(text)}</text>`;
    const BOLD = ' font-weight="bold"', GREY = ` fill="${INK.grey}"`;
    const OFF = ` fill="${INK.off}"`;
    const box = (x, y, w, h, hex) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${hex}" stroke="${INK.edge}" stroke-width="0.2"/>`;
    const notes = o.notes.flatMap((t) => wrapText(t, 3.2, right - left));
    const first = 21 + notes.length * 4.3 + 2 + (o.keys ? 9 : 0), other = 17;

    /** Pages of two columns at scale k (line height; the letter grows less). The last page gets even columns. */
    const arrange = (k) => {
      const line = 5 * k, height = (it) => Math.max((it.foot ? 15.2 : 12) * k, 2.2 * k + Math.max(1, it.paints.length) * line);
      const pages = []; let i = 0;
      while (i < items.length || !pages.length) {
        const room = bottom - (pages.length ? other : first);
        const fill = (from, max) => { let h = 0, j = from; while (j < items.length && (h + height(items[j]) <= max || j === from)) h += height(items[j++]); return j; };
        let a = fill(i, room), b = fill(a, room);
        if (a >= items.length) b = a;
        if (b >= items.length) { // last page: lowest height that still takes everything in two columns
          for (let max = 15; max < room; max += 1) { const p = fill(i, max), q = fill(p, max); if (q >= items.length && (p >= items.length || heightOf(i, p) <= max) && heightOf(p, items.length) <= max) { a = p; b = items.length; break; } }
        }
        pages.push([items.slice(i, a), items.slice(a, b)]); i = b;
        if (!items.length) break;
      }
      function heightOf(p, q) { let h = 0; for (let j = p; j < q; j++) h += height(items[j]); return h; }
      return { pages, line, height, k };
    };
    // the box of pencils goes under the last recipes, or on a page of its own when there is no room
    const boxH = o.box ? 9 + Math.ceil(o.box.items.length / 4) * 9 : 0;
    const boxFits = (t) => {
      const used = Math.max(...t.pages[t.pages.length - 1].map((c) => c.reduce((a, it) => a + t.height(it), 0)));
      return !boxH || (t.pages.length > 1 ? other : first) + used + 5 + boxH <= bottom;
    };
    const count = (t) => t.pages.length + (boxFits(t) ? 0 : 1);
    let plan = arrange(1);
    // one line per recipe can also be packed a little tighter (same letter) if that saves the page of the box
    for (let k = 0.97; k > 0.8 && !boxFits(plan); k -= 0.03) { const t = arrange(k); if (count(t) < count(plan)) plan = t; }
    if (plan.k === 1) for (let k = 1.12; k > 1.01; k -= 0.03) { const t = arrange(k); if (count(t) === count(plan)) { plan = t; break; } }
    const { pages, line, height, k } = plan, f = Math.max(1, k); // f: growth of the letter
    if (!boxFits(plan)) pages.push([[], []]);
    return pages.map((cols, p) => {
      let s = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" version="1.1" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" font-family="${FONT}">\n`;
      s += `<rect width="${W}" height="${H}" fill="#ffffff"/>\n`;
      s += txt(left, 13.5, p ? 4.6 : 6.4, o.title, BOLD) + txt(right, 13.5, 3.2, o.page(p + 1, pages.length), GREY + ' text-anchor="end"');
      const top = p ? other : first;
      if (!p) {
        s += txt(left, 19.5, ...fitText(o.subtitle, 3.4, right - left).reverse(), GREY);
        notes.forEach((t, i) => { s += txt(left, 24.5 + i * 4.3, 3.2, t); });
        if (o.keys) { // what the letters after the number mean
          const y = first - 10.5, w = (right - left) / o.keys.length;
          s += `<rect x="${n(left)}" y="${n(y)}" width="${n(right - left)}" height="8" fill="${INK.band}"/>`;
          o.keys.forEach((q, i) => { const x = left + 2 + i * w; s += txt(x, y + 5.6, 4.6, q.label, BOLD) + txt(x + 11, y + 5.4, ...fitText(q.text, 3.4, w - 14).reverse()); });
        }
      }
      s += '\n';
      let low = top;
      cols.forEach((list, c) => {
        const x = left + c * (colW + gutter);
        let y = top;
        for (const it of list) {
          const h = height(it), num = String(it.number);
          s += `<line x1="${n(x)}" x2="${n(x + colW)}" y1="${n(y)}" y2="${n(y)}" stroke="${INK.line}" stroke-width="0.2"/>`;
          s += txt(x, y + 2.6 * k + 4.1 * f, ...fitText(num, 5.6 * f, 10.8, true).reverse(), BOLD);
          // the number's colour on top, the expected mix right below it, touching, so they are easy to compare
          const sx = x + 11.5, sh = 4.5 * k;
          s += it.hex === it.mix ? box(sx, y + 1.8 * k, 9.5, 2 * sh, it.mix) : box(sx, y + 1.8 * k, 9.5, sh, it.hex) + box(sx, y + 1.8 * k + sh, 9.5, sh, it.mix);
          if (it.mark) s += txt(x, y + 10.6 * k, 2.8 * f, it.mark, GREY);
          if (it.foot) s += txt(x, y + 13.6 * k, ...fitText(it.foot, 3 * f, 22.5).reverse());
          const tx = x + 24, max = colW - 24;
          let ty = y + 1.6 * k + 3.6 * f;
          if (!it.paints.length) s += txt(tx, ty, ...fitText(it.empty || '', 3.6 * f, max).reverse());
          it.paints.forEach((q, j) => {
            const yy = ty + j * line, lw = o.labelWidth * f, in5 = q.hex ? 5 : 0, nx = tx + in5 + lw;
            if (q.hex) s += box(tx, yy - 2.9 * f, 3.4, 3.4 * f, q.hex);
            s += txt(tx + in5, yy, ...fitText(q.label, 3.6 * f, lw - 1, true).reverse(), BOLD);
            const pw = q.parts ? textWidth(q.parts, 3 * f) : 0;
            const [name, ns] = fitText(q.name, 3.6 * f, max - in5 - lw - (pw ? pw + 2 : 0));
            s += txt(nx, yy, ns, name);
            if (pw) s += txt(x + colW, yy, 3 * f, q.parts, GREY + ' text-anchor="end"');
          });
          s += '\n';
          y += h;
        }
        low = Math.max(low, y);
      });
      if (cols[1].length) s += `<line x1="${n(left + colW + gutter / 2)}" x2="${n(left + colW + gutter / 2)}" y1="${n(top)}" y2="${n(low)}" stroke="${INK.line}" stroke-width="0.2"/>\n`;
      if (boxH && p === pages.length - 1) {
        const y0 = low + 6, w = (right - left) / 4;
        s += txt(left, y0 + 4, 4.4, o.box.title, BOLD);
        o.box.items.forEach((b, i) => {
          const x = left + (i % 4) * w, y = y0 + 8 + Math.floor(i / 4) * 9;
          s += box(x, y, 6.5, 6.5, b.hex) + txt(x + 8, y + 3, ...fitText(b.name, 3.3, w - 9, b.used).reverse(), b.used ? BOLD : OFF);
          s += txt(x + 8, y + 6.4, ...fitText(b.text, 2.8, w - 9).reverse(), b.used ? GREY : OFF);
        });
        s += '\n';
      }
      s += txt(left, H - 6, 2.6, o.footer || '', ` fill="${INK.foot}"`) + '\n</svg>\n';
      return { svg: s, W, H };
    });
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
