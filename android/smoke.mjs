// smoke.mjs — end-to-end check of the Android app in an emulator (run by .github/workflows/android.yml).
// It launches a debug build, drives the page through the WebView DevTools protocol, uses Android's own windows
// (save, print, file picker) with adb, and writes screenshots + results to the output folder.
// Node >= 22 (built-in fetch and WebSocket). Usage: node android/smoke.mjs <output-folder>
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const PKG = 'io.github.cifras_analisis.pintarpornumeros';
const OUT = process.argv[2] || 'smoke';
fs.mkdirSync(OUT, { recursive: true });
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 64 << 20 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let shots = 0;
function screenshot(name) {
  const png = execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 64 << 20 });
  fs.writeFileSync(`${OUT}/${String(++shots).padStart(2, '0')}-${name}.png`, png);
}
const results = [];
function check(name, ok, info) {
  results.push({ name, ok: !!ok, info });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info === undefined ? '' : ' — ' + JSON.stringify(info)}`);
}
const focus = () => (adb('shell', 'dumpsys', 'window').split('\n').find((l) => /mCurrentFocus|mFocusedApp/.test(l)) || '').trim();
/** Taps the first on-screen element whose text or description matches. */
function tapText(re) {
  adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml');
  const xml = adb('shell', 'cat', '/sdcard/ui.xml');
  for (const [node] of xml.matchAll(/<node [^>]*>/g)) {
    const text = (/ text="([^"]*)"/.exec(node) || [])[1] || '';
    const desc = (/ content-desc="([^"]*)"/.exec(node) || [])[1] || '';
    const b = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node);
    if (b && (re.test(text) || re.test(desc))) {
      adb('shell', 'input', 'tap', String((+b[1] + +b[3]) >> 1), String((+b[2] + +b[4]) >> 1));
      return text || desc;
    }
  }
  return null;
}

async function main() {
  // 1. launch
  adb('logcat', '-c');
  adb('shell', 'am', 'start', '-W', '-n', `${PKG}/.MainActivity`);
  await sleep(6000);
  screenshot('start');
  check('app in front after launch', focus().includes(PKG), focus());

  // 2. connect to the page (debug builds only expose the WebView DevTools socket); reconnects if the link drops
  let ws = null, seq = 0, reconnects = 0;
  const waiting = new Map(), pageErrors = [];
  async function connect() {
    const pid = adb('shell', 'pidof', PKG).trim();
    adb('forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid}`);
    let pages = [];
    for (let i = 0; i < 30; i++) {
      try { pages = await (await fetch('http://127.0.0.1:9222/json')).json(); } catch (e) { pages = []; }
      if (pages.some((p) => String(p.url).startsWith('file:///android_asset/'))) break;
      await sleep(1000);
    }
    const page = pages.find((p) => String(p.url).startsWith('file:///android_asset/'));
    if (!page) return false;
    ws = new WebSocket(`ws://127.0.0.1:9222/devtools/page/${page.id}`);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && waiting.has(m.id)) { waiting.get(m.id).res(m); waiting.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.text + ' ' + ((m.params.exceptionDetails.exception || {}).description || ''));
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') pageErrors.push(m.params.args.map((a) => a.value || a.description).join(' '));
    };
    ws.onclose = () => { for (const w of waiting.values()) w.rej(new Error('devtools link closed')); waiting.clear(); ws = null; };
    await send('Runtime.enable');
    return true;
  }
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++seq; waiting.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (waiting.has(id)) { waiting.delete(id); rej(new Error('devtools timeout: ' + method)); } }, 60000);
  });
  const run = async (body) => {
    for (let attempt = 0; ; attempt++) {
      if (!ws) { reconnects++; console.log('reconnecting to the page…'); if (!(await connect())) throw new Error('page not found'); }
      try {
        const r = await send('Runtime.evaluate', { expression: `(async () => { ${body} })()`, awaitPromise: true, returnByValue: true, userGesture: true });
        if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
        return r.result.result.value;
      } catch (e) {
        if (attempt >= 2 || !/devtools/.test(e.message)) throw e;
        ws = null; await sleep(2000);
      }
    }
  };
  check('page loaded from the APK', await connect());
  if (!ws) return;
  await run(`window.__smokeMarker = 1; return true;`);
  const sameSession = async () => run(`return window.__smokeMarker === 1;`);

  // 3. basics: the bridge is there, the network is not
  const basics = await run(`return { bridge: typeof window.PPNAndroid, app: !!(window.PPN && PPN.app), version: PPNAndroid.version(),
    lang: document.documentElement.lang, width: innerWidth, protocol: location.protocol };`);
  check('Android bridge and app ready', basics.bridge === 'object' && basics.app && basics.version, basics);
  const net = await run(`try { await fetch('https://example.com/'); return 'reached'; } catch (e) { return 'blocked'; }`);
  check('network blocked', net === 'blocked', net);

  // 4. generate a design from a drawn test image
  const gen = await run(`
    const c = document.createElement('canvas'); c.width = 600; c.height = 750; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 600, 750); g.addColorStop(0, '#1e6fd9'); g.addColorStop(0.5, '#f2c14e'); g.addColorStop(1, '#c2410c');
    x.fillStyle = g; x.fillRect(0, 0, 600, 750); x.fillStyle = '#2f9e44'; x.beginPath(); x.arc(200, 300, 120, 0, 7); x.fill();
    x.fillStyle = '#ffffff'; x.fillRect(350, 450, 180, 200);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'test.png', { type: 'image/png' }));
    const inp = document.getElementById('fileInput'); inp.files = dt.files; inp.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 2500));
    PPN.app.settings.colors = 10;
    await PPN.app.generate();
    return { colors: PPN.app.state.result && PPN.app.state.result.colors.length, msg: document.getElementById('msg').textContent };`);
  check('design generated', gen.colors >= 2, gen); // automatic mode may choose fewer colours than asked
  screenshot('result');
  await run(`document.querySelector('.tab[data-tab="palette"]').click(); return true;`);
  await sleep(1000);
  screenshot('palette-codes');

  // 5. export through Android's "Save" window
  await run(`window.__saved = []; window.addEventListener('ppn-android-saved', (e) => window.__saved.push(e.detail)); PPN.app.doExport('csv'); return true;`);
  await sleep(4000);
  screenshot('save-window');
  check('save window opened', !focus().includes(`${PKG}/`), focus());
  const tapped = tapText(/^(save|guardar)$/i);
  check('tapped Save', tapped, tapped);
  let saved = [];
  for (let i = 0; i < 15 && !saved.length; i++) { await sleep(1000); saved = await run(`return window.__saved;`); }
  const savedMsg = await run(`return document.getElementById('msg').textContent;`);
  check('export saved', saved.length === 1 && saved[0].ok, { saved, msg: savedMsg });
  check('page kept its work while the save window was open', await sameSession());
  const files = adb('shell', 'ls', '-l', '/sdcard/Download/');
  check('file written to Downloads', /_palette\.csv/.test(files), files.trim().split('\n').slice(-3));
  const head = adb('shell', 'head', '-c', '120', '/sdcard/Download/' + (files.match(/\S+_palette\.csv/) || [''])[0]);
  check('saved CSV has the colour codes', /C %,M %,Y %,K %/.test(head), head.slice(0, 120));

  // 6. a larger binary export (PDF, several pieces) and cancelling the save window
  await run(`window.__saved = []; document.getElementById('btnSavePdf').click(); return true;`);
  await sleep(6000);
  screenshot('save-pdf-window');
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  await sleep(2500);
  const cancelled = await run(`return { saved: window.__saved, msg: document.getElementById('msg').textContent };`);
  check('cancelling the save window is reported', cancelled.saved.length === 1 && !cancelled.saved[0].ok && !cancelled.saved[0].error, cancelled);

  // 7. print with Android's print service
  await run(`document.getElementById('btnPrintReal').click(); return true;`);
  await sleep(6000);
  screenshot('print-window');
  const during = await run(`return document.body.className;`);
  check('print layout kept while the print window is open', during.includes('printing-poster'), during);
  // change the paper size: the pages are drawn again and must still be the design, not the app screen
  const paper = tapText(/^(Letter|A4)$/);
  await sleep(1500);
  const a3 = paper && tapText(/^ISO A3$|^A3$/);
  await sleep(4000);
  screenshot('print-window-other-paper');
  const during2 = await run(`return document.body.className;`);
  check('print layout still there after touching the print window', during2.includes('printing-poster'), { during2, paper, a3 });
  for (let i = 0; i < 3 && !focus().includes(PKG + '/'); i++) { adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await sleep(2500); }
  const after = await run(`return document.body.className;`);
  check('page restored after the print window closes', !after.includes('printing'), after);

  // 8. file picker opens and can be cancelled
  await run(`document.getElementById('fileInput').click(); return true;`);
  await sleep(4000);
  screenshot('file-picker');
  check('file picker opened', !focus().includes(`${PKG}/`), focus());
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK');
  await sleep(2000);
  check('back in the app after cancelling', focus().includes(PKG), focus());
  check('page kept its work through print and file windows', await sameSession(), { reconnects });

  // 9. install dialog shows the in-app status
  const inst = await run(`document.getElementById('btnInstall').click(); await new Promise((r) => setTimeout(r, 300));
    const s = document.getElementById('instStatus'); return { text: s.textContent, hidden: s.hidden, options: document.getElementById('instOptions').hidden };`);
  check('install dialog says it is the Android app', !inst.hidden && inst.options, inst);
  await sleep(500);
  screenshot('install-dialog');

  check('no page errors', pageErrors.length === 0, pageErrors);
  if (ws) ws.close();
}

const keepAlive = setInterval(() => {}, 1000); // never exit silently while waiting on the page
try {
  await main();
} catch (e) {
  check('smoke test ran to the end', false, String(e && e.stack || e));
}
const log = adb('logcat', '-d');
fs.writeFileSync(`${OUT}/logcat.txt`, log);
check('no crash', !/FATAL EXCEPTION[\s\S]{0,600}pintarpornumeros/.test(log));
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 1));
const failed = results.filter((r) => !r.ok);
console.log(`${results.length - failed.length}/${results.length} checks passed`);
clearInterval(keepAlive);
process.exit(failed.length ? 1 : 0);
