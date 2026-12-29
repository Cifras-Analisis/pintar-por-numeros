// El cuadro de la portada: se escoge un color y se toca cada zona con ese número. No guarda ni envía nada.
(() => {
  const box = document.querySelector('.portada .cuadro'), T = JSON.parse(box.dataset.textos), COL = JSON.parse(box.dataset.colores);
  const zones = [...box.querySelectorAll('path')], labels = [...box.querySelectorAll('text')], pots = [...box.querySelectorAll('.potes button')], [fill, clear] = box.querySelectorAll('.mandos button'), say = box.querySelector('.mandos span');
  let now = 0;
  const left = (n) => zones.filter((z) => (!n || +z.dataset.n === n) && !z.classList.contains('lista'));
  function status(text) { say.textContent = text ?? (left().length ? T.quedan.replace('{n}', left().length) : T.fin); }
  function pick(n) {
    now = n;
    pots.forEach((p, i) => { p.setAttribute('aria-checked', i + 1 === n); p.tabIndex = i + 1 === (n || 1) ? 0 : -1; });
    zones.forEach((z) => z.classList.toggle('toca', +z.dataset.n === n && !z.classList.contains('lista')));
  }
  function paint(z) {
    const n = +z.dataset.n;
    z.classList.remove('toca'); z.classList.add('lista'); z.style.fill = COL[n]; z.style.stroke = COL[n]; labels[zones.indexOf(z)].style.opacity = 0;
    if (!left(n).length) { pots[n - 1].classList.add('hecho'); const next = pots.findIndex((_, i) => left(i + 1).length) + 1; if (next && n === now) pick(next); }
    status();
  }
  box.querySelector('svg').addEventListener('click', (e) => {
    const z = e.target.closest('path');
    if (!z || z.classList.contains('lista')) return;
    if (+z.dataset.n === now) { paint(z); return; }
    z.classList.add('no'); setTimeout(() => z.classList.remove('no'), 260); status(T.otro.replace('{n}', z.dataset.n));
  });
  pots.forEach((p, i) => p.addEventListener('click', () => { pick(i + 1); status(); }));
  box.querySelector('.potes').addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return;
    e.preventDefault(); const n = ((now - 1 + d + pots.length) % pots.length) + 1; pick(n); pots[n - 1].focus(); status();
  });
  fill.addEventListener('click', () => { const n = now; left(n).forEach((z) => paint(z)); });
  clear.addEventListener('click', () => { zones.forEach((z, i) => { z.classList.remove('lista'); z.style.fill = ''; z.style.stroke = ''; labels[i].style.opacity = ''; }); pots.forEach((p) => p.classList.remove('hecho')); pick(1); status(); });
  pick(1); status();
})();
