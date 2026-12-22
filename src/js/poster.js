/*
 * poster.js — splits a large design into printable pages (A4, A3, ...) with overlap, crop marks and page labels.
 * Printing happens in a print-only section of the same page (no pop-ups, nothing sent anywhere).
 * Original code for this project (MIT License, see LICENSE).
 */
(function (PPN) {
  'use strict';
  const U = PPN.util;
  const n = U.n;
  const PAPERS = { A4: [210, 297], A3: [297, 420], A2: [420, 594], Letter: [215.9, 279.4], Legal: [215.9, 355.6], Tabloid: [279.4, 431.8] };

  function layout(W, H, o) {
    let [pw, ph] = PAPERS[o.paper] || PAPERS.A4;
    if (o.orient === 'landscape') [pw, ph] = [ph, pw];
    const m = U.clamp(o.margin, 0, Math.min(pw, ph) / 3), ov = U.clamp(o.overlap, 0, Math.min(pw, ph) / 3);
    const aw = pw - 2 * m, ah = ph - 2 * m;
    const stepX = Math.max(1, aw - ov), stepY = Math.max(1, ah - ov);
    const cols = Math.max(1, Math.ceil((W - ov) / stepX)), rows = Math.max(1, Math.ceil((H - ov) / stepY));
    const pages = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) pages.push({ r, c, x: c * stepX, y: r * stepY, w: aw, h: ah });
    return { paperW: pw, paperH: ph, margin: m, overlap: ov, aw, ah, cols, rows, pages };
  }

  // poster preview: the design shows through faintly and the sheets are white but much more transparent, so both the
  // image and the paper shapes can be told apart (overlap zones look whiter because two sheets cover them)
  const ART_OPACITY = 0.4, SHEET_OPACITY = 0.18;
  /** Small SVG preview: artwork outline, an empty <g class="poster-art"> where the app puts the design, page grid. */
  function previewSVG(L, W, H, framePath) {
    const pad = Math.max(W, H) * 0.02, big = Math.max(W, H);
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(-pad)} ${n(-pad)} ${n(W + 2 * pad + L.overlap)} ${n(H + 2 * pad + L.overlap)}" class="poster-preview">`;
    s += `<path d="${framePath}" fill="#ffffff" stroke="#888" stroke-width="${n(big / 400)}"/>`;
    s += `<g class="poster-art" opacity="${ART_OPACITY}"></g>`;
    for (const p of L.pages) {
      s += `<rect x="${n(p.x)}" y="${n(p.y)}" width="${n(p.w)}" height="${n(p.h)}" fill="#ffffff" fill-opacity="${SHEET_OPACITY}" stroke="#c2410c" stroke-width="${n(big / 300)}" stroke-dasharray="${n(big / 80)}"/>`;
    }
    for (const p of L.pages) {
      s += `<text x="${n(p.x + p.w / 2)}" y="${n(p.y + p.h / 2)}" font-family="Arial, sans-serif" font-weight="bold" font-size="${n(Math.min(p.w, p.h) / 5)}" text-anchor="middle" dominant-baseline="central" fill="#c2410c" stroke="#ffffff" stroke-width="${n(Math.min(p.w, p.h) / 60)}" paint-order="stroke">${p.r + 1}·${p.c + 1}</text>`;
    }
    return s + '</svg>';
  }

  /**
   * Prints whole SVG pages at their real size (one sheet per entry): [{ svg, w, h, legend, mix }].
   * The first page sets the paper size; legend and mixing pages use their own named page sizes.
   */
  function printPages(list) {
    const area = document.getElementById('printArea');
    area.replaceChildren();
    for (const pg of list) {
      const doc = new DOMParser().parseFromString(pg.svg, 'image/svg+xml');
      const src = doc.documentElement;
      if (src.nodeName !== 'svg') throw new Error('svg');
      const sheet = U.el('div', { class: 'sheet' + (pg.legend ? ' legend-sheet' : pg.mix ? ' mix-sheet' : '') });
      sheet.style.width = n(pg.w) + 'mm'; sheet.style.height = n(pg.h) + 'mm';
      const svg = document.importNode(src, true);
      svg.setAttribute('width', n(pg.w) + 'mm'); svg.setAttribute('height', n(pg.h) + 'mm');
      sheet.appendChild(svg);
      area.appendChild(sheet);
    }
    const rules = [`@page { size: ${n(list[0].w)}mm ${n(list[0].h)}mm; margin: 0; }`];
    const lg = list.find((p) => p.legend);
    if (lg) rules.push(`@page ppnlegend { size: ${n(lg.w)}mm ${n(lg.h)}mm; margin: 0; }`);
    const mx = list.find((p) => p.mix);
    if (mx) rules.push(`@page ppnmix { size: ${n(mx.w)}mm ${n(mx.h)}mm; margin: 0; }`);
    setPageRule(rules);
    document.body.classList.add('printing-poster');
    const done = () => { document.body.classList.remove('printing-poster'); area.replaceChildren(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => U.print({ w: list[0].w, h: list[0].h }), 50);
  }

  let pageRules = [];
  /** Replaces the @page rule(s) used for printing (a string, an array or null). CSSOM, allowed by the CSP. */
  function setPageRule(texts) {
    const sheetEl = [...document.styleSheets].find((s) => { try { return s.cssRules && true; } catch (e) { return false; } });
    if (!sheetEl) return;
    for (const r of pageRules) { const i = [...sheetEl.cssRules].indexOf(r); if (i >= 0) sheetEl.deleteRule(i); }
    pageRules = [];
    for (const t of [].concat(texts || [])) {
      try { const i = sheetEl.insertRule(t, sheetEl.cssRules.length); pageRules.push(sheetEl.cssRules[i]); } catch (e) { /* named pages unsupported: keep the rest */ }
    }
  }
  /** Builds the print area and opens the browser print dialog. `artSvg` is a full SVG string (forPreview). */
  function print(artSvg, L, W, H, labels) {
    const area = document.getElementById('printArea');
    area.replaceChildren();
    const doc = new DOMParser().parseFromString(artSvg, 'image/svg+xml');
    const src = doc.documentElement;
    if (src.nodeName !== 'svg') throw new Error('svg');
    const NS = 'http://www.w3.org/2000/svg';
    // definitions holder (kept rendered with zero size so references work in every browser)
    const defsSvg = document.createElementNS(NS, 'svg');
    defsSvg.setAttribute('width', '0'); defsSvg.setAttribute('height', '0'); defsSvg.setAttribute('class', 'print-defs');
    const defs = document.createElementNS(NS, 'defs');
    const g = document.createElementNS(NS, 'g'); g.setAttribute('id', 'ppn-poster-art');
    for (const child of [...src.childNodes]) g.appendChild(document.importNode(child, true));
    defs.appendChild(g); defsSvg.appendChild(defs); area.appendChild(defsSvg);
    const markLen = Math.min(6, L.margin * 0.8);
    L.pages.forEach((p, i) => {
      const sheet = U.el('div', { class: 'sheet' });
      sheet.style.width = L.paperW + 'mm'; sheet.style.height = L.paperH + 'mm';
      const svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('width', n(L.paperW) + 'mm'); svg.setAttribute('height', n(L.paperH) + 'mm');
      svg.setAttribute('viewBox', `${n(p.x - L.margin)} ${n(p.y - L.margin)} ${n(L.paperW)} ${n(L.paperH)}`);
      const clipId = 'ppn-page-clip-' + i;
      const cp = document.createElementNS(NS, 'clipPath'); cp.setAttribute('id', clipId);
      const cr = document.createElementNS(NS, 'rect');
      cr.setAttribute('x', n(p.x)); cr.setAttribute('y', n(p.y)); cr.setAttribute('width', n(p.w)); cr.setAttribute('height', n(p.h));
      cp.appendChild(cr); svg.appendChild(cp);
      const use = document.createElementNS(NS, 'use'); use.setAttribute('href', '#ppn-poster-art'); use.setAttribute('clip-path', `url(#${clipId})`);
      svg.appendChild(use);
      const line = (x1, y1, x2, y2, dash) => { const l = document.createElementNS(NS, 'line'); l.setAttribute('x1', n(x1)); l.setAttribute('y1', n(y1)); l.setAttribute('x2', n(x2)); l.setAttribute('y2', n(y2)); l.setAttribute('stroke', dash ? '#c2410c' : '#000'); l.setAttribute('stroke-width', '0.2'); if (dash) l.setAttribute('stroke-dasharray', '2 1.5'); svg.appendChild(l); };
      // crop marks at the printable area corners
      for (const [cx, cy, sx, sy] of [[p.x, p.y, -1, -1], [p.x + p.w, p.y, 1, -1], [p.x, p.y + p.h, -1, 1], [p.x + p.w, p.y + p.h, 1, 1]]) {
        line(cx, cy, cx + sx * markLen, cy); line(cx, cy, cx, cy + sy * markLen);
      }
      // overlap guides (glue zone) on the right and bottom edges
      if (L.overlap > 0 && p.c < L.cols - 1) line(p.x + p.w - L.overlap, p.y, p.x + p.w - L.overlap, p.y + p.h, true);
      if (L.overlap > 0 && p.r < L.rows - 1) line(p.x, p.y + p.h - L.overlap, p.x + p.w, p.y + p.h - L.overlap, true);
      const tx = document.createElementNS(NS, 'text');
      tx.setAttribute('x', n(p.x)); tx.setAttribute('y', n(p.y - Math.max(1.5, L.margin * 0.35)));
      tx.setAttribute('font-family', 'Arial, sans-serif'); tx.setAttribute('font-size', '3'); tx.setAttribute('fill', '#333');
      tx.textContent = `${labels.page} ${i + 1}/${L.pages.length} · ${labels.row} ${p.r + 1} · ${labels.col} ${p.c + 1} · ${labels.size}`;
      svg.appendChild(tx);
      sheet.appendChild(svg);
      area.appendChild(sheet);
    });
    // page size rule via CSSOM (allowed by the CSP; no inline styles)
    setPageRule(`@page { size: ${n(L.paperW)}mm ${n(L.paperH)}mm; margin: 0; }`);
    document.body.classList.add('printing-poster');
    const done = () => { document.body.classList.remove('printing-poster'); area.replaceChildren(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => U.print({ w: L.paperW, h: L.paperH }), 50);
  }

  PPN.poster = { PAPERS, layout, previewSVG, print, printPages, setPageRule };
})(window.PPN = window.PPN || {});
