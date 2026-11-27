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

  /** Small SVG preview: artwork outline + page grid. */
  function previewSVG(L, W, H, framePath) {
    const pad = Math.max(W, H) * 0.02;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(-pad)} ${n(-pad)} ${n(W + 2 * pad + L.overlap)} ${n(H + 2 * pad + L.overlap)}" class="poster-preview">`;
    s += `<path d="${framePath}" fill="#f3efe6" stroke="#888" stroke-width="${n(Math.max(W, H) / 400)}"/>`;
    for (const p of L.pages) {
      s += `<rect x="${n(p.x)}" y="${n(p.y)}" width="${n(p.w)}" height="${n(p.h)}" fill="none" stroke="#c2410c" stroke-width="${n(Math.max(W, H) / 300)}" stroke-dasharray="${n(Math.max(W, H) / 80)}"/>`;
      s += `<text x="${n(p.x + p.w / 2)}" y="${n(p.y + p.h / 2)}" font-family="Arial, sans-serif" font-size="${n(Math.min(p.w, p.h) / 5)}" text-anchor="middle" fill="#c2410c">${p.r + 1}·${p.c + 1}</text>`;
    }
    return s + '</svg>';
  }

  let pageRule = null;
  /** Sets the single @page rule used for printing (null removes it). CSSOM, allowed by the CSP. */
  function setPageRule(text) {
    const sheetEl = [...document.styleSheets].find((s) => { try { return s.cssRules && true; } catch (e) { return false; } });
    if (!sheetEl) return;
    if (pageRule) { const i = [...sheetEl.cssRules].indexOf(pageRule); if (i >= 0) sheetEl.deleteRule(i); pageRule = null; }
    if (text) { const i = sheetEl.insertRule(text, sheetEl.cssRules.length); pageRule = sheetEl.cssRules[i]; }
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
    setTimeout(() => window.print(), 50);
  }

  PPN.poster = { PAPERS, layout, previewSVG, print, setPageRule };
})(window.PPN = window.PPN || {});
