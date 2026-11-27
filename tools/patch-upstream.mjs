// Applies the documented local modifications (M1..M5) to the generated port. Fails loudly if a pattern is missing.
import fs from 'node:fs';
const f = process.argv[2];
let s = fs.readFileSync(f, 'utf8');
function rep(from, to, all) {
  const n = s.split(from).length - 1;
  if (n === 0) { console.error('PATTERN NOT FOUND: ' + from); process.exit(1); }
  if (!all && n !== 1) { console.error('PATTERN NOT UNIQUE (' + n + '): ' + from); process.exit(1); }
  s = s.split(from).join(to);
}
// M1
rep('class Map {', 'class KeyMap { // M1');
rep('new Map ()', 'new KeyMap()', true);
rep('PBN.Map = Map;', 'PBN.KeyMap = KeyMap;');
// M2 + M3 state
rep('console.log(', 'pbnDebug(', true);
rep('console.warn(', 'pbnDebug(', true);
rep('(function (PBN) {\n"use strict";\n', '(function (PBN) {\n"use strict";\n' +
  'function pbnDebug() { /* M2: upstream debug output silenced */ }\n' +
  '// M3: colour index that marks pixels outside the chosen frame shape (never removed, never spread)\n' +
  'let protectedColorIndex = -1;\n' +
  'PBN.setProtectedColorIndex = function (i) { protectedColorIndex = i; };\n');
// M3a
rep('const a = imgData.data[idx++];\n', 'const a = imgData.data[idx++];\n                if (a === 0) { continue; } // M3a: outside the frame\n');
// M4
rep('while (kmeans.currentDeltaDistanceDifference > settings.kMeansMinDeltaDifference) {',
    'while (kmeans.currentDeltaDistanceDifference > settings.kMeansMinDeltaDifference && kmeans.currentIteration < (settings.kMeansMaxIterations || Infinity)) { // M4');
// M3b
rep('const cur = imgColorIndices.get(i, j);\n', 'const cur = imgColorIndices.get(i, j);\n                if (cur === protectedColorIndex || top === protectedColorIndex || bottom === protectedColorIndex || left === protectedColorIndex || right === protectedColorIndex) { continue; } // M3b\n');
// M3c
rep('if (f != null && f.pointCount < smallerThan) {', 'if (f != null && f.color !== protectedColorIndex && f.pointCount < smallerThan) { // M3c');
rep('facetResult.facets.filter(f => f != null).length', 'facetResult.facets.filter(f => f != null && f.color !== protectedColorIndex).length /* M3c */', true);
rep('const facetProcessingOrder = facetResult.facets.filter((f) => f != null).slice(0)\n', 'const facetProcessingOrder = facetResult.facets.filter((f) => f != null && f.color !== protectedColorIndex).slice(0) // M3c\n');
// M3d
rep('const distance = bpt.distanceToCoord(x, y);', 'const distance = bpt.distanceToCoord(x, y) + (neighbour.color === protectedColorIndex ? 1e6 : 0); // M3d');
// M5 (only inside class BoundingBox)
const i0 = s.indexOf('class BoundingBox {'); const i1 = s.indexOf('\n}', i0);
if (i0 < 0) { console.error('BoundingBox not found'); process.exit(1); }
let bb = s.slice(i0, i1);
if (bb.split('= Number.MIN_VALUE;').length !== 3) { console.error('BoundingBox pattern'); process.exit(1); }
bb = bb.split('= Number.MIN_VALUE;').join('= -Infinity; // M5');
s = s.slice(0, i0) + bb + s.slice(i1);
fs.writeFileSync(f, s);
console.log('patched OK');
