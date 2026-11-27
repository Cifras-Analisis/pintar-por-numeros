// Converts the upstream TypeScript sources (drakarah/paintbynumbersgenerator, MIT) into one plain-JS file.
// Type annotations are erased with Node's built-in stripTypeScriptTypes (no packages downloaded).
// Usage: node port.mjs <srcDir> <outFile> <commitSha>
import { stripTypeScriptTypes } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const [srcDir, outFile, sha] = process.argv.slice(2);
const NL = String.fromCharCode(10);
const order = ['common', 'random', 'structs/point', 'structs/boundingbox', 'structs/typedarrays', 'lib/datastructs',
  'lib/clustering', 'lib/colorconversion', 'lib/fill', 'lib/polylabel', 'settings', 'colorreductionmanagement',
  'facetmanagement', 'facetCreator', 'facetReducer', 'facetBorderTracer', 'facetBorderSegmenter', 'facetLabelPlacer'];
const exported = []; const modes = [];
let body = '';
for (const name of order) {
  const ts = fs.readFileSync(path.join(srcDir, name + '.ts'), 'utf8').split(String.fromCharCode(13)).join('');
  let js;
  try { js = stripTypeScriptTypes(ts, { mode: 'strip' }); modes.push(name + ':strip'); }
  catch (e) { js = stripTypeScriptTypes(ts, { mode: 'transform', sourceMap: false }); modes.push(name + ':transform'); }
  js = js.replace(/^\s*import[^;]*;\s*$/gm, '');
  // tidy the blanks left where type annotations were erased (layout only)
  js = js.split(NL).map(l => {
    const t = l.trimStart();
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return l;
    return l.replace(/(\S) {2,}(?=[=;,)(:{])/g, '$1 ').replace(/(\w) \.(?=[A-Za-z_])/g, '$1.');
  }).join(NL);
  js = js.replace(/^export\s+(?:default\s+)?(async\s+function|function|class|const|let|var|enum)\s+([A-Za-z0-9_$]+)/gm, (m, kw, id) => { exported.push(id); return kw + ' ' + id; });
  js = js.replace(/^export\s*\{\s*\};?\s*$/gm, '');
  body += NL + '// ---------------------------------------------------------------------------' + NL +
    '// Ported from src/' + name + '.ts' + NL +
    '// ---------------------------------------------------------------------------' + NL + js.replace(/\n{3,}/g, NL + NL);
}
const uniq = [...new Set(exported)];
const header = `/*!
 * pbn-core.js — plain-JavaScript port of the image-processing pipeline of
 *
 *   "Paint by numbers generator" by drake7707 (GitHub: drake7707 / drakarah)
 *   https://github.com/drakarah/paintbynumbersgenerator   (ported from commit ${sha})
 *   Live demo: https://drake7707.github.io/paintbynumbersgenerator/
 *
 * Generated from the upstream TypeScript files listed in each "Ported from" section by erasing the
 * type annotations. Algorithms are unchanged except for the local modifications marked "// M<n>":
 *   M1  the upstream dictionary class "Map" is renamed "KeyMap" so it does not shadow the built-in Map
 *   M2  upstream debug console.log/console.warn calls are routed to a no-op (console.error is kept)
 *   M3  a "protected" colour index marks pixels outside the chosen frame shape (circle, heart, ...):
 *       a) k-means ignores transparent (outside) pixels, b) narrow-strip cleanup leaves them alone,
 *       c) outside facets are never removed, d) removed facets prefer inside neighbours
 *   M4  optional iteration cap for k-means (settings.kMeansMaxIterations)
 *   M5  BoundingBox starts with -Infinity instead of Number.MIN_VALUE for its maximums
 *
 * Third-party code that upstream already contained (credited in their sections below):
 *   - polylabel: TypeScript port of https://github.com/mapbox/polylabel (ISC License, (c) Mapbox)
 *   - RGB <-> LAB: https://github.com/antimatter15/rgb-lab (MIT License, (c) Kevin Kwok)
 *   - RGB <-> HSL: https://stackoverflow.com/a/9493060 (Stack Overflow, CC BY-SA)
 *   - Flood fill: Adam Milazzo, "A More Efficient Flood Fill",
 *     http://www.adammil.net/blog/v126_A_More_Efficient_Flood_Fill.html
 *
 * ----------------------------------------------------------------------------------------------
 * MIT License
 *
 * Copyright (c) 2018 drake7707 (drakarah)
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 * ----------------------------------------------------------------------------------------------
 */
`;
const out = header + '(function (PBN) {' + NL + '"use strict";' + NL + body + NL +
  uniq.map(n => 'PBN.' + n + ' = ' + n + ';').join(NL) + NL + '})(window.PBN = window.PBN || {});' + NL;
fs.writeFileSync(outFile, out);
console.log('exports:', uniq.join(', '));
console.log('modes:', modes.join(' '));
