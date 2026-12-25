/*
 * samples.js — test pictures with few, flat colours, drawn here on a canvas (no files, no internet), so the user can
 * print a small one and try the pencils or the paints before starting a big picture.
 * Colours are taken from the box of pencils ("12" pressed hard, "12M" medium, "12S" soft), so they also work as paint.
 * Original code for this project (MIT License, see LICENSE).
 */
(function (PPN) {
  'use strict';
  const U = PPN.util;
  const W = 900, H = 1200, TAU = Math.PI * 2;
  const oval = (c, x, y, rx, ry, a) => { c.beginPath(); c.ellipse(x, y, rx, ry, a || 0, 0, TAU); c.fill(); };
  const poly = (c, ...p) => { c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };

  // id: { colors: { name: box colour }, draw(ctx, use) } — use('name') picks the colour
  const LIST = {
    flower: { colors: { sky: '12S', petal: '1', centre: '8', leaf: '10' }, draw(c, use) {
      use('sky'); c.fillRect(0, 0, W, H);
      use('leaf'); c.fillRect(425, 560, 50, 640); oval(c, 270, 930, 170, 70, 0.5); oval(c, 630, 850, 170, 70, -0.5);
      use('petal'); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; oval(c, 450 + 190 * Math.cos(a), 420 + 190 * Math.sin(a), 150, 78, a); }
      use('centre'); oval(c, 450, 420, 105, 105);
    } },
    house: { colors: { sky: '12S', grass: '10M', wall: '8M', roof: '7', door: '17', sun: '8' }, draw(c, use) {
      use('sky'); c.fillRect(0, 0, W, H);
      use('sun'); oval(c, 715, 190, 100, 100);
      use('grass'); c.fillRect(0, 900, W, 300); oval(c, 450, 930, 700, 110);
      use('wall'); c.fillRect(210, 560, 480, 430);
      use('roof'); poly(c, [140, 570], [450, 290], [760, 570]);
      use('door'); c.fillRect(390, 740, 120, 250);
      use('sky'); c.fillRect(255, 650, 95, 95); c.fillRect(550, 650, 95, 95);
    } },
    fish: { colors: { water: '12M', body: '6', stripe: '22', eye: '21', sand: '8M', weed: '10' }, draw(c, use) {
      use('water'); c.fillRect(0, 0, W, H);
      use('sand'); oval(c, 450, 1160, 720, 170);
      use('weed'); oval(c, 130, 900, 42, 210, 0.12); oval(c, 225, 965, 36, 150, -0.15); oval(c, 780, 940, 40, 180, 0.1);
      use('body'); poly(c, [640, 520], [850, 350], [850, 690]); poly(c, [330, 370], [500, 220], [560, 390]); oval(c, 420, 520, 290, 190);
      use('stripe'); c.save(); c.beginPath(); c.ellipse(420, 520, 290, 190, 0, 0, TAU); c.clip(); c.fillRect(370, 300, 75, 440); c.fillRect(530, 300, 65, 440); c.restore();
      oval(c, 255, 470, 46, 46); oval(c, 165, 210, 42, 42); oval(c, 250, 110, 30, 30);
      use('eye'); oval(c, 248, 472, 24, 24);
    } },
    balloon: { colors: { sky: '12S', red: '7', yellow: '8', blue: '12', basket: '17', cloud: '22' }, draw(c, use) {
      use('sky'); c.fillRect(0, 0, W, H);
      use('cloud'); for (const [x, y, k] of [[170, 860, 1], [735, 1010, 1.1], [760, 190, 0.8]]) { oval(c, x, y, 130 * k, 48 * k); oval(c, x - 35 * k, y - 38 * k, 58 * k, 52 * k); oval(c, x + 42 * k, y - 30 * k, 50 * k, 44 * k); }
      const shape = () => { c.beginPath(); c.ellipse(450, 410, 270, 290, 0, 0, TAU); c.moveTo(688, 545); c.lineTo(505, 830); c.lineTo(395, 830); c.lineTo(212, 545); c.closePath(); };
      use('red'); shape(); c.fill();
      c.save(); shape(); c.clip(); use('yellow'); oval(c, 450, 430, 175, 480); use('blue'); oval(c, 450, 430, 75, 520); c.restore();
      use('basket'); c.fillRect(395, 880, 110, 95); c.fillRect(398, 825, 16, 60); c.fillRect(486, 825, 16, 60);
    } },
  };
  const IDS = Object.keys(LIST);

  /** '12M' -> the colour that pencil gives at that pressure ('#hex'); 22 is the white paper. */
  function boxColor(code) {
    const PEN = PPN.pencils, m = /^(\d+)([SM]?)$/.exec(code), i = +m[1] - 1, level = PEN.LETTERS.indexOf(m[2]);
    if (PEN.IDS[i] === 'blanco') return '#ffffff';
    return PEN.prepare(PEN.defaults()).find((x) => x.layers.length && x.layers[0].i === i && x.layers[0].level === level).mix;
  }
  /** { canvas, colors: ['#hex'] } at the given width, with no intermediate colours at the edges. */
  function draw(id, width) {
    const { colors, draw: paint } = LIST[id], hex = {}, k = (width || W) / W;
    for (const n of Object.keys(colors)) hex[n] = boxColor(colors[n]);
    const canvas = document.createElement('canvas'); canvas.width = Math.round(W * k); canvas.height = Math.round(H * k);
    const c = canvas.getContext('2d', { willReadFrequently: true });
    c.scale(k, k); paint(c, (n) => { c.fillStyle = hex[n]; });
    const all = [...new Set(Object.values(hex))], rgb = all.map(U.parseHex);
    const im = c.getImageData(0, 0, canvas.width, canvas.height), d = im.data;
    for (let p = 0; p < d.length; p += 4) {
      let b = 0, bd = Infinity;
      for (let i = 0; i < rgb.length; i++) { const e = (d[p] - rgb[i][0]) ** 2 + (d[p + 1] - rgb[i][1]) ** 2 + (d[p + 2] - rgb[i][2]) ** 2; if (e < bd) { bd = e; b = i; } }
      d[p] = rgb[b][0]; d[p + 1] = rgb[b][1]; d[p + 2] = rgb[b][2]; d[p + 3] = 255;
    }
    c.putImageData(im, 0, 0);
    return { canvas, colors: all };
  }
  const count = (id) => new Set(Object.values(LIST[id].colors)).size;

  PPN.samples = { IDS, draw, count };
})(window.PPN = window.PPN || {});
