/*!
 * pbn-core.js — plain-JavaScript port of the image-processing pipeline of
 *
 *   "Paint by numbers generator" by drake7707 (GitHub: drake7707 / drakarah)
 *   https://github.com/drakarah/paintbynumbersgenerator   (ported from commit 8c717508798525cca25548f1fb52e73025f0661a)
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
(function (PBN) {
"use strict";
function pbnDebug() { /* M2: upstream debug output silenced */ }
// M3: colour index that marks pixels outside the chosen frame shape (never removed, never spread)
let protectedColorIndex = -1;
PBN.setProtectedColorIndex = function (i) { protectedColorIndex = i; };

// ---------------------------------------------------------------------------
// Ported from src/common.ts
// ---------------------------------------------------------------------------
async function delay(ms) {
    if (typeof window !== "undefined") {
        return new Promise((exec)=>window.setTimeout(exec, ms));
    } else {
        return new Promise((exec)=>exec());
    }
}
class CancellationToken {
    isCancelled = false;
}

// ---------------------------------------------------------------------------
// Ported from src/random.ts
// ---------------------------------------------------------------------------

class Random {

            seed ;
           constructor(seed ) {
        if (typeof seed === "undefined") {
            this.seed = new Date().getTime();
        } else {
            this.seed = seed;
        }
    }

           next() {
        const x = Math.sin(this.seed++) * 10000;
        return x - Math.floor(x);
    }
}

// ---------------------------------------------------------------------------
// Ported from src/structs/point.ts
// ---------------------------------------------------------------------------
class Point {
    x;
    y;
    constructor(x, y){
        this.x = x;
        this.y = y;
    }
    distanceTo(pt) {
        return Math.abs(pt.x - this.x) + Math.abs(pt.y - this.y);
    }
    distanceToCoord(x, y) {
        return Math.abs(x - this.x) + Math.abs(y - this.y);
    }
}

// ---------------------------------------------------------------------------
// Ported from src/structs/boundingbox.ts
// ---------------------------------------------------------------------------
class BoundingBox {

           minX = Number.MAX_VALUE;
           minY = Number.MAX_VALUE;
           maxX = -Infinity; // M5
           maxY = -Infinity; // M5

    get width() {
        return this.maxX - this.minX + 1;
    }
    get height() {
        return this.maxY - this.minY + 1;
    }
}

// ---------------------------------------------------------------------------
// Ported from src/structs/typedarrays.ts
// ---------------------------------------------------------------------------
class Uint32Array2D {
    width;
    height;
    arr;
    constructor(width, height){
        this.width = width;
        this.height = height;
        this.arr = new Uint32Array(width * height);
    }
    get(x, y) {
        return this.arr[y * this.width + x];
    }
    set(x, y, value) {
        this.arr[y * this.width + x] = value;
    }
}
class Uint8Array2D {
    width;
    height;
    arr;
    constructor(width, height){
        this.width = width;
        this.height = height;
        this.arr = new Uint8Array(width * height);
    }
    get(x, y) {
        return this.arr[y * this.width + x];
    }
    set(x, y, value) {
        this.arr[y * this.width + x] = value;
    }
    matchAllAround(x, y, value) {
        const idx = y * this.width + x;
        return x - 1 >= 0 && this.arr[idx - 1] === value && y - 1 >= 0 && this.arr[idx - this.width] === value && x + 1 < this.width && this.arr[idx + 1] === value && y + 1 < this.height && this.arr[idx + this.width] === value;
    }
}
class BooleanArray2D {
    width;
    height;
    arr;
    constructor(width, height){
        this.width = width;
        this.height = height;
        this.arr = new Uint8Array(width * height);
    }
    get(x, y) {
        return this.arr[y * this.width + x] !== 0;
    }
    set(x, y, value) {
        this.arr[y * this.width + x] = value ? 1 : 0;
    }
}

// ---------------------------------------------------------------------------
// Ported from src/lib/datastructs.ts
// ---------------------------------------------------------------------------

                              
                                          
 
                            
                     
 

                                                           

 

class KeyMap { // M1
            obj ;

    constructor() {
        this.obj = {};
    }

           containsKey(key ) {
        return key in this.obj;
    }

           getKeys() {
        const keys = [];
        for (const el in this.obj) {
            if (this.obj.hasOwnProperty(el)) {
                keys.push(el);
            }
        }
        return keys;
    }

           get(key ) {
        const o = this.obj[key];
        if (typeof o === "undefined") {
            return null;
        } else {
            return o ;
        }
    }

           put(key , value ) {
        this.obj[key] = value;
    }

           remove(key ) {
        delete this.obj[key];
    }

           clone() {
        const m = new KeyMap();
        m.obj = {};
        for (const p in this.obj) {
            m.obj[p] = this.obj[p];
        }
        return m;
    }
}
class Heap {

            array ;
            keyMap ;

    constructor() {
        this.array = [];
        this.keyMap = new KeyMap();
    }

           add(obj ) {
        if (this.keyMap.containsKey(obj.getKey())) {
            throw new Error("Item with key " + obj.getKey() + " already exists in the heap");
        }

        this.array.push(obj);
        this.keyMap.put(obj.getKey(), this.array.length - 1);
        this.checkParentRequirement(this.array.length - 1);
    }

           replaceAt(idx , newobj ) {
        this.array[idx] = newobj;
        this.keyMap.put(newobj.getKey(), idx);
        this.checkParentRequirement(idx);
        this.checkChildrenRequirement(idx);
    }

           shift() {
        return this.removeAt(0);
    }

           remove(obj ) {
        const idx = this.keyMap.get(obj.getKey());

        if (idx === -1) {
            return;
        }
        this.removeAt(idx );
    }

           removeWhere(predicate ) {
        const itemsToRemove = [];
        for (let i = this.array.length - 1; i >= 0; i--) {
            if (predicate(this.array[i])) {
                itemsToRemove.push(this.array[i]);
            }
        }
        for (const el of itemsToRemove) {
            this.remove(el);
        }
        for (const el of this.array) {
            if (predicate(el)) {
                pbnDebug("Idx of element not removed: " + this.keyMap.get(el.getKey()));
                throw new Error("element not removed: " + el.getKey());
            }
        }
    }

            removeAt(idx ) {
        const obj = this.array[idx];
        this.keyMap.remove(obj.getKey());
        const isLastElement = idx === this.array.length - 1;
        if (this.array.length > 0) {
            const newobj = this.array.pop();
            if (!isLastElement && this.array.length > 0) {
                this.replaceAt(idx, newobj);
            }
        }
        return obj;
    }

           foreach(func ) {
        const arr = this.array.sort((e, e2) => e.compareTo(e2));
        for (const el of arr) {
            func(el);
        }
    }

           peek() {
        return this.array[0];
    }

           contains(key ) {
        return this.keyMap.containsKey(key);
    }

           at(key ) {
        const obj = this.keyMap.get(key);
        if (typeof obj === "undefined") {
            return null;
        } else {
            return this.array[obj          ];
        }
    }

           size() {
        return this.array.length;
    }

           checkHeapRequirement(item ) {
        const idx = this.keyMap.get(item.getKey()) ;
        if (idx != null) {
            this.checkParentRequirement(idx);
            this.checkChildrenRequirement(idx);
        }
    }

            checkChildrenRequirement(idx ) {
        let stop = false;
        while (!stop) {
            const left = this.getLeftChildIndex(idx);
            let right = left === -1 ? -1 : left + 1;

            if (left === -1) {
                return;
            }
            if (right >= this.size()) {
                right = -1;
            }

            let minIdx ;
            if (right === -1) {
                minIdx = left;
            } else {
                minIdx = (this.array[left].compareTo(this.array[right]) < 0) ? left : right;
            }

            if (this.array[idx].compareTo(this.array[minIdx]) > 0) {
                this.swap(idx, minIdx);
                idx = minIdx; // iteratively instead of recursion for this.checkChildrenRequirement(minIdx);
            } else {
                stop = true;
            }
        }
    }

            checkParentRequirement(idx ) {
        let curIdx = idx;
        let parentIdx = Heap.getParentIndex(curIdx);
        while (parentIdx >= 0 && this.array[parentIdx].compareTo(this.array[curIdx]) > 0) {
            this.swap(curIdx, parentIdx);

            curIdx = parentIdx;
            parentIdx = Heap.getParentIndex(curIdx);
        }
    }

           dump() {
        if (this.size() === 0) {
            return;
        }

        const idx = 0;
        const leftIdx = this.getLeftChildIndex(idx);
        const rightIdx = leftIdx + 1;

        pbnDebug(this.array);
        pbnDebug("--- keymap ---");
        pbnDebug(this.keyMap);
    }

            swap(i , j ) {
        this.keyMap.put(this.array[i].getKey(), j);
        this.keyMap.put(this.array[j].getKey(), i);

        const tmp = this.array[i];
        this.array[i] = this.array[j];
        this.array[j] = tmp;
    }

            getLeftChildIndex(curIdx ) {
        const idx = ((curIdx + 1) * 2) - 1;
        if (idx >= this.array.length) {
            return -1;
        } else {
            return idx;
        }
    }

            static getParentIndex(curIdx ) {
        if (curIdx === 0) {
            return -1;
        }

        return Math.floor((curIdx + 1) / 2) - 1;
    }

           clone() {
        const h = new Heap ();
        h.array = this.array.slice(0);
        h.keyMap = this.keyMap.clone();
        return h;
    }
}

class PriorityQueue {

            heap = new Heap ();

           enqueue(obj ) {
        this.heap.add(obj);
    }

           peek() {
        return this.heap.peek();
    }

           updatePriority(key ) {
        this.heap.checkHeapRequirement(key);
    }

           get(key ) {
        return this.heap.at(key);
    }

    get size() {
        return this.heap.size();
    }

           dequeue() {
        return this.heap.shift();
    }

           dump() {
        this.heap.dump();
    }

           contains(key ) {
        return this.heap.contains(key);
    }
           removeWhere(predicate ) {
        this.heap.removeWhere(predicate);
    }

           foreach(func ) {
        this.heap.foreach(func);
    }

           clone() {
        const p = new PriorityQueue ();
        p.heap = this.heap.clone();
        return p;
    }
}

// ---------------------------------------------------------------------------
// Ported from src/lib/clustering.ts
// ---------------------------------------------------------------------------

class Vector {
    values;
    weight;
    tag;
    constructor(values, weight = 1){
        this.values = values;
        this.weight = weight;
    }
    distanceTo(p) {
        let sumSquares = 0;
        for(let i = 0; i < this.values.length; i++){
            sumSquares += (p.values[i] - this.values[i]) * (p.values[i] - this.values[i]);
        }
        return Math.sqrt(sumSquares);
    }
    static average(pts) {
        if (pts.length === 0) {
            throw Error("Can't average 0 elements");
        }
        const dims = pts[0].values.length;
        const values = [];
        for(let i = 0; i < dims; i++){
            values.push(0);
        }
        let weightSum = 0;
        for (const p of pts){
            weightSum += p.weight;
            for(let i = 0; i < dims; i++){
                values[i] += p.weight * p.values[i];
            }
        }
        for(let i = 0; i < values.length; i++){
            values[i] /= weightSum;
        }
        return new Vector(values);
    }
}
class KMeans {
    points;
    k;
    random;
    currentIteration = 0;
    pointsPerCategory = [];
    centroids = [];
    currentDeltaDistanceDifference = 0;
    constructor(points, k, random, centroids = null){
        this.points = points;
        this.k = k;
        this.random = random;
        if (centroids != null) {
            this.centroids = centroids;
            for(let i = 0; i < this.k; i++){
                this.pointsPerCategory.push([]);
            }
        } else {
            this.initCentroids();
        }
    }
    initCentroids() {
        for(let i = 0; i < this.k; i++){
            this.centroids.push(this.points[Math.floor(this.points.length * this.random.next())]);
            this.pointsPerCategory.push([]);
        }
    }
    step() {
        for(let i = 0; i < this.k; i++){
            this.pointsPerCategory[i] = [];
        }
        for (const p of this.points){
            let minDist = Number.MAX_VALUE;
            let centroidIndex = -1;
            for(let k = 0; k < this.k; k++){
                const dist = this.centroids[k].distanceTo(p);
                if (dist < minDist) {
                    centroidIndex = k;
                    minDist = dist;
                }
            }
            this.pointsPerCategory[centroidIndex].push(p);
        }
        let totalDistanceDiff = 0;
        for(let k = 0; k < this.pointsPerCategory.length; k++){
            const cat = this.pointsPerCategory[k];
            if (cat.length > 0) {
                const avg = Vector.average(cat);
                const dist = this.centroids[k].distanceTo(avg);
                totalDistanceDiff += dist;
                this.centroids[k] = avg;
            }
        }
        this.currentDeltaDistanceDifference = totalDistanceDiff;
        this.currentIteration++;
    }
}

// ---------------------------------------------------------------------------
// Ported from src/lib/colorconversion.ts
// ---------------------------------------------------------------------------
// From https://stackoverflow.com/a/9493060/694640

/**
  * Converts an RGB color value to HSL. Conversion formula
  * adapted from http://en.wikipedia.org/wiki/HSL_color_space.
  * Assumes r, g, and b are contained in the set [0, 255] and
  * returns h, s, and l in the set [0, 1].
  *
  * @param   Number  r       The red color value
  * @param   Number  g       The green color value
  * @param   Number  b       The blue color value
  * @return  Array           The HSL representation
  */
function rgbToHsl(r , g , b ) {
    r /= 255, g /= 255, b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h, s, l = (max + min) / 2;

    if (max === min) {
        h = s = 0; // achromatic
    } else {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case r: h = (g - b) / d + (g < b ? 6 : 0); break;
            case g: h = (b - r) / d + 2; break;
            case b: h = (r - g) / d + 4; break;
            default: h = 0;
        }
        h /= 6;
    }

    return [h, s, l];
}

/**
 * Converts an HSL color value to RGB. Conversion formula
 * adapted from http://en.wikipedia.org/wiki/HSL_color_space.
 * Assumes h, s, and l are contained in the set [0, 1] and
 * returns r, g, and b in the set [0, 255].
 *
 * @param   Number  h       The hue
 * @param   Number  s       The saturation
 * @param   Number  l       The lightness
 * @return  Array           The RGB representation
 */
function hslToRgb(h , s , l ) {
    let r, g, b;

    if (s === 0) {
        r = g = b = l; // achromatic
    } else {
        const hue2rgb = (p , q , t ) => {
            if (t < 0) { t += 1; }
            if (t > 1) { t -= 1; }
            if (t < 1 / 6) { return p + (q - p) * 6 * t; }
            if (t < 1 / 2) { return q; }
            if (t < 2 / 3) { return p + (q - p) * (2 / 3 - t) * 6; }
            return p;
        };

        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        r = hue2rgb(p, q, h + 1 / 3);
        g = hue2rgb(p, q, h);
        b = hue2rgb(p, q, h - 1 / 3);
    }

    return [r * 255, g * 255, b * 255];
}

// From https://github.com/antimatter15/rgb-lab/blob/master/color.js

function lab2rgb(lab ) {
    let y = (lab[0] + 16) / 116,
        x = lab[1] / 500 + y,
        z = y - lab[2] / 200,
        r, g, b;

    x = 0.95047 * ((x * x * x > 0.008856) ? x * x * x : (x - 16 / 116) / 7.787);
    y = 1.00000 * ((y * y * y > 0.008856) ? y * y * y : (y - 16 / 116) / 7.787);
    z = 1.08883 * ((z * z * z > 0.008856) ? z * z * z : (z - 16 / 116) / 7.787);

    r = x * 3.2406 + y * -1.5372 + z * -0.4986;
    g = x * -0.9689 + y * 1.8758 + z * 0.0415;
    b = x * 0.0557 + y * -0.2040 + z * 1.0570;

    r = (r > 0.0031308) ? (1.055 * Math.pow(r, 1 / 2.4) - 0.055) : 12.92 * r;
    g = (g > 0.0031308) ? (1.055 * Math.pow(g, 1 / 2.4) - 0.055) : 12.92 * g;
    b = (b > 0.0031308) ? (1.055 * Math.pow(b, 1 / 2.4) - 0.055) : 12.92 * b;

    return [Math.max(0, Math.min(1, r)) * 255,
    Math.max(0, Math.min(1, g)) * 255,
    Math.max(0, Math.min(1, b)) * 255];
}

function rgb2lab(rgb ) {
    let r = rgb[0] / 255,
        g = rgb[1] / 255,
        b = rgb[2] / 255,
        x, y, z;

    r = (r > 0.04045) ? Math.pow((r + 0.055) / 1.055, 2.4) : r / 12.92;
    g = (g > 0.04045) ? Math.pow((g + 0.055) / 1.055, 2.4) : g / 12.92;
    b = (b > 0.04045) ? Math.pow((b + 0.055) / 1.055, 2.4) : b / 12.92;

    x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
    y = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 1.00000;
    z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;

    x = (x > 0.008856) ? Math.pow(x, 1 / 3) : (7.787 * x) + 16 / 116;
    y = (y > 0.008856) ? Math.pow(y, 1 / 3) : (7.787 * y) + 16 / 116;
    z = (z > 0.008856) ? Math.pow(z, 1 / 3) : (7.787 * z) + 16 / 116;

    return [(116 * y) - 16, 500 * (x - y), 200 * (y - z)];
}

// ---------------------------------------------------------------------------
// Ported from src/lib/fill.ts
// ---------------------------------------------------------------------------

// Faster flood fill from
// http://www.adammil.net/blog/v126_A_More_Efficient_Flood_Fill.html

function fill(x , y , width , height , visited , setFill ) {

    // at this point, we know array[y,x] is clear, and we want to move as far as possible to the upper-left. moving
    // up is much more important than moving left, so we could try to make this smarter by sometimes moving to
    // the right if doing so would allow us to move further up, but it doesn't seem worth the complexit
    let xx = x;
    let yy = y;
    while (true) {
        const ox = xx;
        const oy = yy;
        while (yy !== 0 && !visited(xx, yy - 1)) { yy--; }
        while (xx !== 0 && !visited(xx - 1, yy)) { xx--; }
        if (xx === ox && yy === oy) { break; }
    }
    fillCore(xx, yy, width, height, visited, setFill);

}

function fillCore(x , y , width , height , visited , setFill ) {

    // at this point, we know that array[y,x] is clear, and array[y-1,x] and array[y,x-1] are set.
    // we'll begin scanning down and to the right, attempting to fill an entire rectangular block
    let lastRowLength = 0; // the number of cells that were clear in the last row we scanned
    do {
        let rowLength = 0;
        let sx = x; // keep track of how long this row is. sx is the starting x for the main scan below
        // now we want to handle a case like |***|, where we fill 3 cells in the first row and then after we move to
        // the second row we find the first  | **| cell is filled, ending our rectangular scan. rather than handling
        // this via the recursion below, we'll increase the starting value of 'x' and reduce the last row length to
        // match. then we'll continue trying to set the narrower rectangular block
        if (lastRowLength !== 0 && visited(x, y)) {
            do {
                if (--lastRowLength === 0) { return; } // shorten the row. if it's full, we're done
            } while (visited(++x, y)); // otherwise, update the starting point of the main scan to match
            sx = x;
        } else {
            for (; x !== 0 && !visited(x - 1, y); rowLength++ , lastRowLength++) {
                x--;
                setFill(x, y); // to avoid scanning the cells twice, we'll fill them and update rowLength here
                // if there's something above the new starting point, handle that recursively. this deals with cases
                // like |* **| when we begin filling from (2,0), move down to (2,1), and then move left to (0,1).
                // the  |****| main scan assumes the portion of the previous row from x to x+lastRowLength has already
                // been filled. adjusting x and lastRowLength breaks that assumption in this case, so we must fix it
                if (y !== 0 && !visited(x, y - 1)) { fill(x, y - 1, width, height, visited, setFill); } // use _Fill since there may be more up and left
            }
        }

        // now at this point we can begin to scan the current row in the rectangular block. the span of the previous
        // row from x (inclusive) to x+lastRowLength (exclusive) has already been filled, so we don't need to
        // check it. so scan across to the right in the current row
        for (; sx < width && !visited(sx, y); rowLength++ , sx++) { setFill(sx, y); }
        // now we've scanned this row. if the block is rectangular, then the previous row has already been scanned,
        // so we don't need to look upwards and we're going to scan the next row in the next iteration so we don't
        // need to look downwards. however, if the block is not rectangular, we may need to look upwards or rightwards
        // for some portion of the row. if this row was shorter than the last row, we may need to look rightwards near
        // the end, as in the case of |*****|, where the first row is 5 cells long and the second row is 3 cells long.
        // we must look to the right  |*** *| of the single cell at the end of the second row, i.e. at (4,1)
        if (rowLength < lastRowLength) {
            for (const end = x + lastRowLength; ++sx < end;) {                                          // there. any clear cells would have been connected to the previous
                if (!visited(sx, y)) { fillCore(sx, y, width, height, visited, setFill); } // row. the cells up and left must be set so use FillCore
            }
        } else if (rowLength > lastRowLength && y !== 0) {
            for (let ux = x + lastRowLength; ++ux < sx;) {
                if (!visited(ux, y - 1)) { fill(ux, y - 1, width, height, visited, setFill); } // since there may be clear cells up and left, use _Fill
            }
        }
        lastRowLength = rowLength; // record the new row length
    } while (lastRowLength !== 0 && ++y < height); // if we get to a full row or to the bottom, we're done

}

// ---------------------------------------------------------------------------
// Ported from src/lib/polylabel.ts
// ---------------------------------------------------------------------------

// This is a typescript port of https://github.com/mapbox/polylabel to calculate the pole of inaccessibility quickly

                             
                           

                 
              
              
 
                       
              
                     
 

function polylabel(polygon , precision = 1.0) {

    // find the bounding box of the outer ring
    let minX = Number.MAX_VALUE;
    let minY = Number.MAX_VALUE;
    let maxX = Number.MIN_VALUE;
    let maxY = Number.MIN_VALUE;

    for (let i = 0; i < polygon[0].length; i++) {
        const p = polygon[0][i];
        if (p.x < minX) { minX = p.x; }
        if (p.y < minY) { minY = p.y; }
        if (p.x > maxX) { maxX = p.x; }
        if (p.y > maxY) { maxY = p.y; }
    }

    const width = maxX - minX;
    const height = maxY - minY;
    const cellSize = Math.min(width, height);
    let h = cellSize / 2;

    // a priority queue of cells in order of their "potential" (max distance to polygon)
    const cellQueue = new PriorityQueue ();

    if (cellSize === 0) { return { pt: { x: minX, y: minY }, distance: 0 }; }

    // cover polygon with initial cells
    for (let x = minX; x < maxX; x += cellSize) {
        for (let y = minY; y < maxY; y += cellSize) {
            cellQueue.enqueue(new Cell(x + h, y + h, h, polygon));
        }
    }

    // take centroid as the first best guess
    let bestCell = getCentroidCell(polygon);

    // special case for rectangular polygons
    const bboxCell = new Cell(minX + width / 2, minY + height / 2, 0, polygon);
    if (bboxCell.d > bestCell.d) { bestCell = bboxCell; }

    let numProbes = cellQueue.size;

    while (cellQueue.size > 0) {
        // pick the most promising cell from the queue
        const cell = cellQueue.dequeue();

        // update the best cell if we found a better one
        if (cell.d > bestCell.d) {
            bestCell = cell;
        }

        // do not drill down further if there's no chance of a better solution
        if (cell.max - bestCell.d <= precision) { continue; }

        // split the cell into four cells
        h = cell.h / 2;
        cellQueue.enqueue(new Cell(cell.x - h, cell.y - h, h, polygon));
        cellQueue.enqueue(new Cell(cell.x + h, cell.y - h, h, polygon));
        cellQueue.enqueue(new Cell(cell.x - h, cell.y + h, h, polygon));
        cellQueue.enqueue(new Cell(cell.x + h, cell.y + h, h, polygon));
        numProbes += 4;
    }

    return { pt: { x: bestCell.x, y: bestCell.y }, distance: bestCell.d };
}

class Cell {
           x ; // cell center x
           y ; // cell center y
           h ; // half the cell size
           d ; // distance from cell center to polygon
           max ; // max distance to polygon within a cell
    constructor(x , y , h , polygon ) {
        this.x = x;
        this.y = y;
        this.h = h;
        this.d = pointToPolygonDist(x, y, polygon);
        this.max = this.d + this.h * Math.SQRT2;
    }

           compareTo(other ) {
        return (other ).max - this.max;
    }

           getKey() {
        return this.x + "," + this.y;
    }
}

// get squared distance from a point px,py to a segment [a-b]
function getSegDistSq(px , py , a , b ) {

    let x = a.x;
    let y = a.y;
    let dx = b.x - x;
    let dy = b.y - y;

    if (dx !== 0 || dy !== 0) {
        const t = ((px - x) * dx + (py - y) * dy) / (dx * dx + dy * dy);

        if (t > 1) {
            x = b.x;
            y = b.y;

        } else if (t > 0) {
            x += dx * t;
            y += dy * t;
        }
    }

    dx = px - x;
    dy = py - y;

    return dx * dx + dy * dy;
}

/**
 * Signed distance from point to polygon outline (negative if point is outside)
 */
function pointToPolygonDist(x , y , polygon ) {
    let inside = false;
    let minDistSq = Infinity;

    for (let k = 0; k < polygon.length; k++) {
        const ring = polygon[k];

        for (let i = 0, len = ring.length, j = len - 1; i < len; j = i++) {
            const a = ring[i];
            const b = ring[j];

            if ((a.y > y !== b.y > y) &&
                (x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x)) { inside = !inside; }

            minDistSq = Math.min(minDistSq, getSegDistSq(x, y, a, b));
        }
    }

    return (inside ? 1 : -1) * Math.sqrt(minDistSq);
}

// get polygon centroid
function getCentroidCell(polygon ) {
    let area = 0;
    let x = 0;
    let y = 0;
    const points = polygon[0];

    for (let i = 0, len = points.length, j = len - 1; i < len; j = i++) {
        const a = points[i];
        const b = points[j];
        const f = a.x * b.y - b.x * a.y;
        x += (a.x + b.x) * f;
        y += (a.y + b.y) * f;
        area += f * 3;
    }
    if (area === 0) { return new Cell(points[0].x, points[0].y, 0, polygon); }
    return new Cell(x / area, y / area, 0, polygon);
}

// ---------------------------------------------------------------------------
// Ported from src/settings.ts
// ---------------------------------------------------------------------------

var ClusteringColorSpace = /*#__PURE__*/ function(ClusteringColorSpace) {
    ClusteringColorSpace[ClusteringColorSpace["RGB"] = 0] = "RGB";
    ClusteringColorSpace[ClusteringColorSpace["HSL"] = 1] = "HSL";
    ClusteringColorSpace[ClusteringColorSpace["LAB"] = 2] = "LAB";
    return ClusteringColorSpace;
}({});
class Settings {
    kMeansNrOfClusters = 16;
    kMeansMinDeltaDifference = 1;
    kMeansClusteringColorSpace = 0;
    kMeansColorRestrictions = [];
    colorAliases = {};
    narrowPixelStripCleanupRuns = 3;
    removeFacetsSmallerThanNrOfPoints = 20;
    removeFacetsFromLargeToSmall = true;
    maximumNumberOfFacets = Number.MAX_VALUE;
    nrOfTimesToHalveBorderSegments = 2;
    resizeImageIfTooLarge = true;
    resizeImageWidth = 1024;
    resizeImageHeight = 1024;
    randomSeed = new Date().getTime();
}

// ---------------------------------------------------------------------------
// Ported from src/colorreductionmanagement.ts
// ---------------------------------------------------------------------------
/**
 * Color reduction management of the process: clustering to reduce colors & creating color map
 */

class ColorMapResult {
           imgColorIndices ;
           colorsByIndex ;
           width ;
           height ;
}

class ColorReducer {

    /**
     *  Creates a map of the various colors used
     */
           static createColorMap(kmeansImgData ) {
        const imgColorIndices = new Uint8Array2D(kmeansImgData.width, kmeansImgData.height);
        let colorIndex = 0;
        const colors = {};
        const colorsByIndex = [];

        let idx = 0;
        for (let j = 0; j < kmeansImgData.height; j++) {
            for (let i = 0; i < kmeansImgData.width; i++) {
                const r = kmeansImgData.data[idx++];
                const g = kmeansImgData.data[idx++];
                const b = kmeansImgData.data[idx++];
                const a = kmeansImgData.data[idx++];
                let currentColorIndex;
                const color = r + "," + g + "," + b;
                if (typeof colors[color] === "undefined") {
                    currentColorIndex = colorIndex;
                    colors[color] = colorIndex;
                    colorsByIndex.push([r, g, b]);
                    colorIndex++;
                } else {
                    currentColorIndex = colors[color];
                }
                imgColorIndices.set(i, j, currentColorIndex);
            }
        }

        const result = new ColorMapResult();
        result.imgColorIndices = imgColorIndices;
        result.colorsByIndex = colorsByIndex;
        result.width = kmeansImgData.width;
        result.height = kmeansImgData.height;

        return result;
    }

    /**
     *  Applies K-means clustering on the imgData to reduce the colors to
     *  k clusters and then output the result to the given outputImgData
     */
           static async applyKMeansClustering(imgData , outputImgData , ctx , settings , onUpdate = null) {
        const vectors = [];
        let idx = 0;
        let vIdx = 0;

        const bitsToChopOff = 2; // r,g,b gets rounded to every 4 values, 0,4,8,...

        // group by color, add points as 1D index to prevent Point object allocation
        const pointsByColor = {};
        for (let j = 0; j < imgData.height; j++) {
            for (let i = 0; i < imgData.width; i++) {
                let r = imgData.data[idx++];
                let g = imgData.data[idx++];
                let b = imgData.data[idx++];
                const a = imgData.data[idx++];
                if (a === 0) { continue; } // M3a: outside the frame

                // small performance boost: reduce bitness of colors by chopping off the last bits
                // this will group more colors with only slight variation in color together, reducing the size of the points

                r = r >> bitsToChopOff << bitsToChopOff;
                g = g >> bitsToChopOff << bitsToChopOff;
                b = b >> bitsToChopOff << bitsToChopOff;

                const color = `${r},${g},${b}`;
                if (!(color in pointsByColor)) {
                    pointsByColor[color] = [j * imgData.width + i];
                } else {
                    pointsByColor[color].push(j * imgData.width + i);
                }
            }
        }

        for (const color of Object.keys(pointsByColor)) {
            const rgb = color.split(",").map((v) => parseInt(v));

            // determine vector data based on color space conversion
            let data ;
            if (settings.kMeansClusteringColorSpace === ClusteringColorSpace.RGB) {
                data = rgb;
            } else if (settings.kMeansClusteringColorSpace === ClusteringColorSpace.HSL) {
                data = rgbToHsl(rgb[0], rgb[1], rgb[2]);
            } else if (settings.kMeansClusteringColorSpace === ClusteringColorSpace.LAB) {
                data = rgb2lab(rgb);
            } else {
                data = rgb;
            }
            // determine the weight (#pointsOfColor / #totalpoints) of each color
            const weight = pointsByColor[color].length / (imgData.width * imgData.height);

            const vec = new Vector(data, weight);
            vec.tag = rgb;
            vectors[vIdx++] = vec;
        }

        const random = new Random(settings.randomSeed === 0 ? new Date().getTime() : settings.randomSeed);
        // vectors of all the unique colors are built, time to cluster them
        const kmeans = new KMeans(vectors, settings.kMeansNrOfClusters, random);

        let curTime = new Date().getTime();

        kmeans.step();
        while (kmeans.currentDeltaDistanceDifference > settings.kMeansMinDeltaDifference && kmeans.currentIteration < (settings.kMeansMaxIterations || Infinity)) { // M4
            kmeans.step();

            // update GUI every 500ms
            if (new Date().getTime() - curTime > 500) {
                curTime = new Date().getTime();

                await delay(0);
                if (onUpdate != null) {
                    ColorReducer.updateKmeansOutputImageData(kmeans, settings, pointsByColor, imgData, outputImgData, false);
                    onUpdate(kmeans);
                }
            }

        }

        // update the output image data (because it will be used for further processing)
        ColorReducer.updateKmeansOutputImageData(kmeans, settings, pointsByColor, imgData, outputImgData, true);

        if (onUpdate != null) {
            onUpdate(kmeans);
        }
    }

    /**
     *  Updates the image data from the current kmeans centroids and their respective associated colors (vectors)
     */
           static updateKmeansOutputImageData(kmeans , settings , pointsByColor , imgData , outputImgData , restrictToSpecifiedColors ) {

        for (let c = 0; c < kmeans.centroids.length; c++) {
            // for each cluster centroid
            const centroid = kmeans.centroids[c];

            // points per category are the different unique colors belonging to that cluster
            for (const v of kmeans.pointsPerCategory[c]) {

                // determine the rgb color value of the cluster centroid
                let rgb ;
                if (settings.kMeansClusteringColorSpace === ClusteringColorSpace.RGB) {
                    rgb = centroid.values;
                } else if (settings.kMeansClusteringColorSpace === ClusteringColorSpace.HSL) {
                    const hsl = centroid.values;
                    rgb = hslToRgb(hsl[0], hsl[1], hsl[2]);
                } else if (settings.kMeansClusteringColorSpace === ClusteringColorSpace.LAB) {
                    const lab = centroid.values;
                    rgb = lab2rgb(lab);
                } else {
                    rgb = centroid.values;
                }

                 // remove decimals
                 rgb = rgb.map(v => Math.floor(v));

                if (restrictToSpecifiedColors) {
                    if (settings.kMeansColorRestrictions.length > 0) {
                        // there are color restrictions, for each centroid find the color from the color restrictions that's the closest
                        let minDistance = Number.MAX_VALUE;
                        let closestRestrictedColor = null;
                        for (const color of settings.kMeansColorRestrictions) {
                            // RGB distance is not very good for the human eye perception, convert both to lab and then calculate the distance
                            const centroidLab = rgb2lab(rgb);

                            let restrictionLab ;
                            if (typeof color === "string") {
                                restrictionLab = rgb2lab(settings.colorAliases[color]);
                            } else {
                                restrictionLab = rgb2lab(color);
                            }

                            const distance = Math.sqrt((centroidLab[0] - restrictionLab[0]) * (centroidLab[0] - restrictionLab[0]) +
                                (centroidLab[1] - restrictionLab[1]) * (centroidLab[1] - restrictionLab[1]) +
                                (centroidLab[2] - restrictionLab[2]) * (centroidLab[2] - restrictionLab[2]));
                            if (distance < minDistance) {
                                minDistance = distance;
                                closestRestrictedColor = color;
                            }
                        }
                        // use this color instead
                        if (closestRestrictedColor !== null) {
                            if (typeof closestRestrictedColor === "string") {
                                rgb = settings.colorAliases[closestRestrictedColor];
                            } else {
                                rgb = closestRestrictedColor;
                            }
                        }
                    }
                }

                let pointRGB = v.tag;

                // replace all pixels of the old color by the new centroid color
                const pointColor = `${Math.floor(pointRGB[0])},${Math.floor(pointRGB[1])},${Math.floor(pointRGB[2])}`;
                for (const pt of pointsByColor[pointColor]) {
                    const ptx = pt % imgData.width;
                    const pty = Math.floor(pt / imgData.width);
                    let dataOffset = (pty * imgData.width + ptx) * 4;
                    outputImgData.data[dataOffset++] = rgb[0];
                    outputImgData.data[dataOffset++] = rgb[1];
                    outputImgData.data[dataOffset++] = rgb[2];
                }
            }
        }
    }

    /**
     *  Builds a distance matrix for each color to each other
     */
           static buildColorDistanceMatrix(colorsByIndex ) {
        const colorDistances = new Array(colorsByIndex.length);
        for (let j = 0; j < colorsByIndex.length; j++) {
            colorDistances[j] = new Array(colorDistances.length);
        }
        for (let j = 0; j < colorsByIndex.length; j++) {
            for (let i = j; i < colorsByIndex.length; i++) {
                const c1 = colorsByIndex[j];
                const c2 = colorsByIndex[i];
                const distance = Math.sqrt((c1[0] - c2[0]) * (c1[0] - c2[0]) +
                    (c1[1] - c2[1]) * (c1[1] - c2[1]) +
                    (c1[2] - c2[2]) * (c1[2] - c2[2]));
                colorDistances[i][j] = distance;
                colorDistances[j][i] = distance;
            }
        }
        return colorDistances;
    }

           static async processNarrowPixelStripCleanup(colormapResult ) {
        // build the color distance matrix, which describes the distance of each color to each other
        const colorDistances = ColorReducer.buildColorDistanceMatrix(colormapResult.colorsByIndex);

        let count = 0;
        const imgColorIndices = colormapResult.imgColorIndices;
        for (let j = 1; j < colormapResult.height - 1; j++) {
            for (let i = 1; i < colormapResult.width - 1; i++) {
                const top = imgColorIndices.get(i, j - 1);
                const bottom = imgColorIndices.get(i, j + 1);
                const left = imgColorIndices.get(i - 1, j);
                const right = imgColorIndices.get(i + 1, j);
                const cur = imgColorIndices.get(i, j);
                if (cur === protectedColorIndex || top === protectedColorIndex || bottom === protectedColorIndex || left === protectedColorIndex || right === protectedColorIndex) { continue; } // M3b
                if (cur !== top && cur !== bottom && cur !== left && cur !== right) {
                    // single pixel
                } else if (cur !== top && cur !== bottom) {
                    // check the color distance whether the top or bottom color is closer
                    const topColorDistance = colorDistances[cur][top];
                    const bottomColorDistance = colorDistances[cur][bottom];
                    imgColorIndices.set(i, j, topColorDistance < bottomColorDistance ? top : bottom);
                    count++;
                } else if (cur !== left && cur !== right) {
                    // check the color distance whether the top or bottom color is closer
                    const leftColorDistance = colorDistances[cur][left];
                    const rightColorDistance = colorDistances[cur][right];
                    imgColorIndices.set(i, j, leftColorDistance < rightColorDistance ? left : right);
                    count++;
                }
            }
        }
        pbnDebug(count + " pixels replaced to remove narrow pixel strips");
    }
}

// ---------------------------------------------------------------------------
// Ported from src/facetmanagement.ts
// ---------------------------------------------------------------------------


var OrientationEnum = /*#__PURE__*/ function(OrientationEnum) {
    OrientationEnum[OrientationEnum["Left"] = 0] = "Left";
    OrientationEnum[OrientationEnum["Top"] = 1] = "Top";
    OrientationEnum[OrientationEnum["Right"] = 2] = "Right";
    OrientationEnum[OrientationEnum["Bottom"] = 3] = "Bottom";
    return OrientationEnum;
}({});
class PathPoint extends Point {
    orientation;
    constructor(pt, orientation){
        super(pt.x, pt.y), this.orientation = orientation;
    }
    getWallX() {
        let x = this.x;
        if (this.orientation === 0) {
            x -= 0.5;
        } else if (this.orientation === 2) {
            x += 0.5;
        }
        return x;
    }
    getWallY() {
        let y = this.y;
        if (this.orientation === 1) {
            y -= 0.5;
        } else if (this.orientation === 3) {
            y += 0.5;
        }
        return y;
    }
    getNeighbour(facetResult) {
        switch(this.orientation){
            case 0:
                if (this.x - 1 >= 0) {
                    return facetResult.facetMap.get(this.x - 1, this.y);
                }
                break;
            case 2:
                if (this.x + 1 < facetResult.width) {
                    return facetResult.facetMap.get(this.x + 1, this.y);
                }
                break;
            case 1:
                if (this.y - 1 >= 0) {
                    return facetResult.facetMap.get(this.x, this.y - 1);
                }
                break;
            case 3:
                if (this.y + 1 < facetResult.height) {
                    return facetResult.facetMap.get(this.x, this.y + 1);
                }
                break;
        }
        return -1;
    }
    toString() {
        return this.x + "," + this.y + " " + this.orientation;
    }
}
class Facet {
    id;
    color;
    pointCount = 0;
    borderPoints;
    neighbourFacets;
    neighbourFacetsIsDirty = false;
    bbox;
    borderPath;
    borderSegments;
    labelBounds;
    getFullPathFromBorderSegments(useWalls) {
        const newpath = [];
        const addPoint = (pt)=>{
            if (useWalls) {
                newpath.push(new Point(pt.getWallX(), pt.getWallY()));
            } else {
                newpath.push(new Point(pt.x, pt.y));
            }
        };
        let lastSegment = null;
        for (const seg of this.borderSegments){
            if (lastSegment != null) {
                if (lastSegment.reverseOrder) {
                    addPoint(lastSegment.originalSegment.points[0]);
                } else {
                    addPoint(lastSegment.originalSegment.points[lastSegment.originalSegment.points.length - 1]);
                }
            }
            for(let i = 0; i < seg.originalSegment.points.length; i++){
                const idx = seg.reverseOrder ? seg.originalSegment.points.length - 1 - i : i;
                addPoint(seg.originalSegment.points[idx]);
            }
            lastSegment = seg;
        }
        return newpath;
    }
}
class FacetResult {
    facetMap;
    facets;
    width;
    height;
}

// ---------------------------------------------------------------------------
// Ported from src/facetCreator.ts
// ---------------------------------------------------------------------------


class FacetCreator {
    /**
     *  Constructs the facets with its border points for each area of pixels of the same color
     */
           static async getFacets(width , height , imgColorIndices , onUpdate = null) {
        const result = new FacetResult();
        result.width = width;
        result.height = height;
        // setup visited mask
        const visited = new BooleanArray2D(result.width, result.height);
        // setup facet map & array
        result.facetMap = new Uint32Array2D(result.width, result.height);
        result.facets = [];
        // depth first traversal to find the different facets
        let count = 0;
        for (let j = 0; j < result.height; j++) {
            for (let i = 0; i < result.width; i++) {
                const colorIndex = imgColorIndices.get(i, j);
                if (!visited.get(i, j)) {
                    const facetIndex = result.facets.length;
                    // build a facet starting at point i,j
                    const facet = FacetCreator.buildFacet(facetIndex, colorIndex, i, j, visited, imgColorIndices, result);
                    result.facets.push(facet);
                    if (count % 100 === 0) {
                        await delay(0);
                        if (onUpdate != null) {
                            onUpdate(count / (result.width * result.height));
                        }
                    }
                }
                count++;
            }
        }
        await delay(0);
        // fill in the neighbours of all facets by checking the neighbours of the border points
        for (const f of result.facets) {
            if (f != null) {
                FacetCreator.buildFacetNeighbour(f, result);
            }
        }
        if (onUpdate != null) {
            onUpdate(1);
        }
        return result;
    }

    /**
     *  Builds a facet at given x,y using depth first search to visit all pixels of the same color
     */
           static buildFacet(facetIndex , facetColorIndex , x , y , visited , imgColorIndices , facetResult ) {
        const facet = new Facet();
        facet.id = facetIndex;
        facet.color = facetColorIndex;
        facet.bbox = new BoundingBox();
        facet.borderPoints = [];
        
        facet.neighbourFacetsIsDirty = true; // not built neighbours yet
        facet.neighbourFacets = null;

        fill(x, y, facetResult.width, facetResult.height, (ptx, pty) => visited.get(ptx, pty) || imgColorIndices.get(ptx, pty) !== facetColorIndex, (ptx, pty) => {
            visited.set(ptx, pty, true);
            facetResult.facetMap.set(ptx, pty, facetIndex);
            facet.pointCount++;
            // determine if the point is a border or not
            /*  const isInnerPoint = (ptx - 1 >= 0 && imgColorIndices.get(ptx - 1, pty) === facetColorIndex) &&
                  (pty - 1 >= 0 && imgColorIndices.get(ptx, pty - 1) === facetColorIndex) &&
                  (ptx + 1 < facetResult.width && imgColorIndices.get(ptx + 1, pty) === facetColorIndex) &&
                  (pty + 1 < facetResult.height && imgColorIndices.get(ptx, pty + 1) === facetColorIndex);
            */
            const isInnerPoint = imgColorIndices.matchAllAround(ptx, pty, facetColorIndex);
            if (!isInnerPoint) {
                facet.borderPoints.push(new Point(ptx, pty));
            }
            // update bounding box of facet
            if (ptx > facet.bbox.maxX) {
                facet.bbox.maxX = ptx;
            }
            if (pty > facet.bbox.maxY) {
                facet.bbox.maxY = pty;
            }
            if (ptx < facet.bbox.minX) {
                facet.bbox.minX = ptx;
            }
            if (pty < facet.bbox.minY) {
                facet.bbox.minY = pty;
            }
        });
        /*
           // using a 1D flattened stack (x*width+y), we can avoid heap allocations of Point objects, which halves the garbage collection time
         let stack: number[] = [];
         stack.push(y * facetResult.width + x);

         while (stack.length > 0) {
             let pt = stack.pop()!;
             let ptx = pt % facetResult.width;
             let pty = Math.floor(pt / facetResult.width);

             // if the point wasn't visited before and matches
             // the same color
             if (!visited.get(ptx, pty) &&
                 imgColorIndices.get(ptx, pty) == facetColorIndex) {

                 visited.set(ptx, pty, true);
                 facetResult.facetMap.set(ptx, pty, facetIndex);
                 facet.pointCount++;

                 // determine if the point is a border or not
                 let isInnerPoint = (ptx - 1 >= 0 && imgColorIndices.get(ptx - 1, pty) == facetColorIndex) &&
                     (pty - 1 >= 0 && imgColorIndices.get(ptx, pty - 1) == facetColorIndex) &&
                     (ptx + 1 < facetResult.width && imgColorIndices.get(ptx + 1, pty) == facetColorIndex) &&
                     (pty + 1 < facetResult.height && imgColorIndices.get(ptx, pty + 1) == facetColorIndex);

                 if (!isInnerPoint)
                     facet.borderPoints.push(new Point(ptx, pty));

                 // update bounding box of facet
                 if (ptx > facet.bbox.maxX) facet.bbox.maxX = ptx;
                 if (pty > facet.bbox.maxY) facet.bbox.maxY = pty;
                 if (ptx < facet.bbox.minX) facet.bbox.minX = ptx;
                 if (pty < facet.bbox.minY) facet.bbox.minY = pty;

                 // visit direct adjacent points
                 if (ptx - 1 >= 0 && !visited.get(ptx - 1, pty))
                     stack.push(pty * facetResult.width + (ptx - 1)); //stack.push(new Point(pt.x - 1, pt.y));
                 if (pty - 1 >= 0 && !visited.get(ptx, pty - 1))
                     stack.push((pty - 1) * facetResult.width + ptx); //stack.push(new Point(pt.x, pt.y - 1));
                 if (ptx + 1 < facetResult.width && !visited.get(ptx + 1, pty))
                     stack.push(pty * facetResult.width + (ptx + 1));//stack.push(new Point(pt.x + 1, pt.y));
                 if (pty + 1 < facetResult.height && !visited.get(ptx, pty + 1))
                     stack.push((pty + 1) * facetResult.width + ptx); //stack.push(new Point(pt.x, pt.y + 1));
             }
         }
         */
        return facet;
    }

    /**
     * Check which neighbour facets the given facet has by checking the neighbour facets at each border point
     */
           static buildFacetNeighbour(facet , facetResult ) {
        facet.neighbourFacets = [];
        const uniqueFacets = {}; // poor man's set
        for (const pt of facet.borderPoints) {
            if (pt.x - 1 >= 0) {
                const leftFacetId = facetResult.facetMap.get(pt.x - 1, pt.y);
                if (leftFacetId !== facet.id) {
                    uniqueFacets[leftFacetId] = true;
                }
            }
            if (pt.y - 1 >= 0) {
                const topFacetId = facetResult.facetMap.get(pt.x, pt.y - 1);
                if (topFacetId !== facet.id) {
                    uniqueFacets[topFacetId] = true;
                }
            }
            if (pt.x + 1 < facetResult.width) {
                const rightFacetId = facetResult.facetMap.get(pt.x + 1, pt.y);
                if (rightFacetId !== facet.id) {
                    uniqueFacets[rightFacetId] = true;
                }
            }
            if (pt.y + 1 < facetResult.height) {
                const bottomFacetId = facetResult.facetMap.get(pt.x, pt.y + 1);
                if (bottomFacetId !== facet.id) {
                    uniqueFacets[bottomFacetId] = true;
                }
            }
        }
        for (const k of Object.keys(uniqueFacets)) {
            if (uniqueFacets.hasOwnProperty(k)) {
                facet.neighbourFacets.push(parseInt(k));
            }
        }
        // the neighbour array is updated so it's not dirty anymore
        facet.neighbourFacetsIsDirty = false;
    }
}

// ---------------------------------------------------------------------------
// Ported from src/facetReducer.ts
// ---------------------------------------------------------------------------


class FacetReducer {

    /**
     *  Remove all facets that have a pointCount smaller than the given number.
     */
           static async reduceFacets(smallerThan , removeFacetsFromLargeToSmall , maximumNumberOfFacets , colorsByIndex , facetResult , imgColorIndices , onUpdate = null) {
        const visitedCache = new BooleanArray2D(facetResult.width, facetResult.height);

        // build the color distance matrix, which describes the distance of each color to each other
        const colorDistances = ColorReducer.buildColorDistanceMatrix(colorsByIndex);

        // process facets from large to small. This results in better consistency with the original image
        // because the small facets act as boundary for the large merges keeping them mostly in place of where they should remain
        // then afterwards the smaller ones are deleted which will just end up completely isolated and thus entirely replaced
        // with the outer facet. But then again, what do I know, I'm just a comment.
        const facetProcessingOrder = facetResult.facets.filter((f) => f != null).slice(0).sort((a, b) => b.pointCount > a.pointCount ? 1 : (b.pointCount < a.pointCount ? -1 : 0)).map((f) => f.id);

        if (!removeFacetsFromLargeToSmall) {
            facetProcessingOrder.reverse();
        }

        let curTime = new Date().getTime();
        for (let fidx = 0; fidx < facetProcessingOrder.length; fidx++) {
            const f = facetResult.facets[facetProcessingOrder[fidx]];
            // facets can be removed by merging by others due to a previous facet deletion
            if (f != null && f.color !== protectedColorIndex && f.pointCount < smallerThan) { // M3c
                FacetReducer.deleteFacet(f.id, facetResult, imgColorIndices, colorDistances, visitedCache);

                if (new Date().getTime() - curTime > 500) {
                    curTime = new Date().getTime();
                    await delay(0);
                    if (onUpdate != null) {
                        onUpdate(0.5 * fidx / facetProcessingOrder.length);
                    }
                }
            }

        }

        let facetCount = facetResult.facets.filter(f => f != null && f.color !== protectedColorIndex).length /* M3c */;
        if (facetCount > maximumNumberOfFacets) {
            pbnDebug(`There are still ${facetCount} facets, more than the maximum of ${maximumNumberOfFacets}. Removing the smallest facets`);
        }

        const startFacetCount = facetCount;
        while (facetCount > maximumNumberOfFacets) {

            // because facets can be merged, reevaluate the order of facets to make sure the smallest one is removed 
            // this is slower but more accurate
            const facetProcessingOrder = facetResult.facets.filter((f) => f != null && f.color !== protectedColorIndex).slice(0) // M3c
                .sort((a, b) => b.pointCount > a.pointCount ? 1 : (b.pointCount < a.pointCount ? -1 : 0))
                .map((f) => f.id)
                .reverse();

            const facetToRemove = facetResult.facets[facetProcessingOrder[0]];

            FacetReducer.deleteFacet(facetToRemove.id, facetResult, imgColorIndices, colorDistances, visitedCache);
            facetCount = facetResult.facets.filter(f => f != null && f.color !== protectedColorIndex).length /* M3c */;

            if (new Date().getTime() - curTime > 500) {
                curTime = new Date().getTime();
                await delay(0);
                if (onUpdate != null) {
                    onUpdate(0.5 + 0.5 - (facetCount - maximumNumberOfFacets) / (startFacetCount - maximumNumberOfFacets));
                }
            }
        }
        // this.trimFacets(facetResult, imgColorIndices, colorDistances, visitedCache);

        if (onUpdate != null) {
            onUpdate(1);
        }
    }

    // /**
    //  * Trims facets with narrow paths either horizontally or vertically, potentially splitting the facet into multiple facets
    //  */
    // public static trimFacets(facetResult: FacetResult, imgColorIndices: Uint8Array2D, colorDistances: number[][], visitedArrayCache: BooleanArray2D) {
    //     for (const facet of facetResult.facets) {
    //         if (facet !== null) {

    //             const facetPointsToReallocate: Point[] = [];

    //             for (let y: number = facet.bbox.minY; y <= facet.bbox.maxY; y++) {
    //                 for (let x: number = facet.bbox.minX; x <= facet.bbox.maxX; x++) {
    //                     if (x > 0 && y > 0 && x < facetResult.width - 1 && y < facetResult.height - 1 &&
    //                         facetResult.facetMap.get(x, y) === facet.id) {

    //                         // check if isolated horizontally
    //                         const top = facetResult.facetMap.get(x, y - 1);
    //                         const bottom = facetResult.facetMap.get(x, y + 1);

    //                         if (top !== facet.id && bottom !== facet.id) {
    //                             // . ? .
    //                             // . F .
    //                             // . ? .
    //                             // mark pixel of facet that it should be removed
    //                             facetPointsToReallocate.push(new Point(x, y));

    //                             const closestNeighbour = FacetReducer.getClosestNeighbourForPixel(facet, facetResult, x, y, colorDistances);
    //                             // copy over color of closest neighbour
    //                             imgColorIndices.set(x, y, facetResult.facets[closestNeighbour]!.color);
    //                             pbnDebug("Flagged " + x + "," + y + " to trim");
    //                         }
    //                     }
    //                 }
    //             }

    //             if (facetPointsToReallocate.length > 0) {
    //                 FacetReducer.rebuildForFacetChange(visitedArrayCache, facet, imgColorIndices, facetResult);
    //             }
    //         }
    //     }
    // }

    /**
     * Deletes a facet. All points belonging to the facet are moved to the nearest neighbour facet
     * based on the distance of the neighbour border points. This results in a voronoi like filling in of the
     * void the deletion made
     */
            static deleteFacet(facetIdToRemove , facetResult , imgColorIndices , colorDistances , visitedArrayCache ) {
        const facetToRemove = facetResult.facets[facetIdToRemove];
        if (facetToRemove === null) { // already removed
            return;
        }

        if (facetToRemove.neighbourFacetsIsDirty) {
            FacetCreator.buildFacetNeighbour(facetToRemove, facetResult);
        }

        if (facetToRemove.neighbourFacets.length > 0) {
            // there are many small facets, it's faster to just iterate over all points within its bounding box
            // and seeing which belong to the facet than to keep track of the inner points (along with the border points)
            // per facet, because that generates a lot of extra heap objects that need to be garbage collected each time
            // a facet is rebuilt
            for (let j = facetToRemove.bbox.minY; j <= facetToRemove.bbox.maxY; j++) {
                for (let i = facetToRemove.bbox.minX; i <= facetToRemove.bbox.maxX; i++) {
                    if (facetResult.facetMap.get(i, j) === facetToRemove.id) {
                        const closestNeighbour = FacetReducer.getClosestNeighbourForPixel(facetToRemove, facetResult, i, j, colorDistances);
                        if (closestNeighbour !== -1) {
                            // copy over color of closest neighbour
                            imgColorIndices.set(i, j, facetResult.facets[closestNeighbour] .color);
                        } else {
                            pbnDebug(`No closest neighbour found for point ${i},${j}`);
                        }
                    }
                }
            }
        } else {
            pbnDebug(`Facet ${facetToRemove.id} does not have any neighbours`);
        }

        // Rebuild all the neighbour facets that have been changed. While it could probably be faster by just adding the points manually
        // to the facet map and determine if the border points are still valid, it's more complex than that. It's possible that due to the change in points
        // that 2 neighbours of the same colors have become linked and need to merged as well. So it's easier to just rebuild the entire facet
        FacetReducer.rebuildForFacetChange(visitedArrayCache, facetToRemove, imgColorIndices, facetResult);

        // now mark the facet to remove as deleted
        facetResult.facets[facetToRemove.id] = null;
    }

            static rebuildForFacetChange(visitedArrayCache , facet , imgColorIndices , facetResult ) {
        FacetReducer.rebuildChangedNeighbourFacets(visitedArrayCache, facet, imgColorIndices, facetResult);

        // sanity check: make sure that all points have been replaced by neighbour facets. It's possible that some points will have
        // been left out because there is no continuity with the neighbour points
        // this occurs for diagonal points to the neighbours and more often when the closest
        // color is chosen when distances are equal.
        // It's probably possible to enforce that this will never happen in the above code but
        // this is a constraint that is expensive to enforce and doesn't happen all that much
        // so instead try and merge if with any of its direct neighbours if possible
        let needsToRebuild = false;
        for (let y = facet.bbox.minY; y <= facet.bbox.maxY; y++) {
            for (let x = facet.bbox.minX; x <= facet.bbox.maxX; x++) {
                if (facetResult.facetMap.get(x, y) === facet.id) {
                    pbnDebug(`Point ${x},${y} was reallocated to neighbours for facet ${facet.id}`);
                    needsToRebuild = true;
                    if (x - 1 >= 0 && facetResult.facetMap.get(x - 1, y) !== facet.id && facetResult.facets[facetResult.facetMap.get(x - 1, y)] !== null) {
                        imgColorIndices.set(x, y, facetResult.facets[facetResult.facetMap.get(x - 1, y)] .color);
                    } else if (y - 1 >= 0 && facetResult.facetMap.get(x, y - 1) !== facet.id && facetResult.facets[facetResult.facetMap.get(x, y - 1)] !== null) {
                        imgColorIndices.set(x, y, facetResult.facets[facetResult.facetMap.get(x, y - 1)] .color);
                    } else if (x + 1 < facetResult.width && facetResult.facetMap.get(x + 1, y) !== facet.id && facetResult.facets[facetResult.facetMap.get(x + 1, y)] !== null) {
                        imgColorIndices.set(x, y, facetResult.facets[facetResult.facetMap.get(x + 1, y)] .color);
                    } else if (y + 1 < facetResult.height && facetResult.facetMap.get(x, y + 1) !== facet.id && facetResult.facets[facetResult.facetMap.get(x, y + 1)] !== null) {
                        imgColorIndices.set(x, y, facetResult.facets[facetResult.facetMap.get(x, y + 1)] .color);
                    } else {
                        console.error(`Unable to reallocate point ${x},${y}`);
                    }
                }
            }
        }
        // now we need to go through the thing again to build facets and update the neighbours
        if (needsToRebuild) {
            FacetReducer.rebuildChangedNeighbourFacets(visitedArrayCache, facet, imgColorIndices, facetResult);
        }
    }

    /**
     * Determines the closest neighbour for a given pixel of a facet, based on the closest distance to the neighbour AND the when tied, the closest color
     */
            static getClosestNeighbourForPixel(facetToRemove , facetResult , x , y , colorDistances ) {
        let closestNeighbour = -1;
        let minDistance = Number.MAX_VALUE;
        let minColorDistance = Number.MAX_VALUE;
        // ensure the neighbour facets is up to date if it was marked as dirty
        if (facetToRemove.neighbourFacetsIsDirty) {
            FacetCreator.buildFacetNeighbour(facetToRemove, facetResult);
        }
        // determine which neighbour will receive the current point based on the distance, and if there are more with the same
        // distance, then take the neighbour with the closes color
        for (const neighbourIdx of facetToRemove.neighbourFacets ) {
            const neighbour = facetResult.facets[neighbourIdx];
            if (neighbour != null) {
                for (const bpt of neighbour.borderPoints) {
                    const distance = bpt.distanceToCoord(x, y) + (neighbour.color === protectedColorIndex ? 1e6 : 0); // M3d
                    if (distance < minDistance) {
                        minDistance = distance;
                        closestNeighbour = neighbourIdx;
                        minColorDistance = Number.MAX_VALUE; // reset color distance
                    } else if (distance === minDistance) {
                        // if the distance is equal as the min distance
                        // then see if the neighbour's color is closer to the current color
                        // note: this causes morepoints to be reallocated to different neighbours
                        // in the sanity check later, but still yields a better visual result
                        const colorDistance = colorDistances[facetToRemove.color][neighbour.color];
                        if (colorDistance < minColorDistance) {
                            minColorDistance = colorDistance;
                            closestNeighbour = neighbourIdx;
                        }
                    }
                }
            }
        }
        return closestNeighbour;
    }

    /**
     *  Rebuilds the given changed facets
     */
            static rebuildChangedNeighbourFacets(visitedArrayCache , facetToRemove , imgColorIndices , facetResult ) {
        const changedNeighboursSet = {};

        if (facetToRemove.neighbourFacetsIsDirty) {
            FacetCreator.buildFacetNeighbour(facetToRemove, facetResult);
        }

        for (const neighbourIdx of facetToRemove.neighbourFacets ) {
            const neighbour = facetResult.facets[neighbourIdx];
            if (neighbour != null) {
                // re-evaluate facet
                // track all the facets that needs to have their neighbour list updated, which is also going to be all the neighbours of the neighbours that are being updated
                changedNeighboursSet[neighbourIdx] = true;

                if (neighbour.neighbourFacetsIsDirty) {
                    FacetCreator.buildFacetNeighbour(neighbour, facetResult);
                }

                for (const n of neighbour.neighbourFacets ) {
                    changedNeighboursSet[n] = true;
                }

                // rebuild the neighbour facet
                const newFacet = FacetCreator.buildFacet(neighbourIdx, neighbour.color, neighbour.borderPoints[0].x, neighbour.borderPoints[0].y, visitedArrayCache, imgColorIndices, facetResult);
                facetResult.facets[neighbourIdx] = newFacet;

                // it's possible that any of the neighbour facets are now overlapping
                // because if for example facet Red - Green - Red, Green is removed
                // then it will become Red - Red and both facets will overlap
                // this means the facet will have 0 points remaining
                if (newFacet.pointCount === 0) {
                    // remove the empty facet as well
                    facetResult.facets[neighbourIdx] = null;
                }
            }
        }
        // reset the visited array for all neighbours
        // while the visited array could be recreated per facet to remove, it's quite big and introduces
        // a lot of allocation / cleanup overhead. Due to the size of the facets it's usually faster
        // to just flag every point of the facet as false again
        if (facetToRemove.neighbourFacetsIsDirty) {
            FacetCreator.buildFacetNeighbour(facetToRemove, facetResult);
        }

        for (const neighbourIdx of facetToRemove.neighbourFacets ) {
            const neighbour = facetResult.facets[neighbourIdx];
            if (neighbour != null) {
                for (let y = neighbour.bbox.minY; y <= neighbour.bbox.maxY; y++) {
                    for (let x = neighbour.bbox.minX; x <= neighbour.bbox.maxX; x++) {
                        if (facetResult.facetMap.get(x, y) === neighbour.id) {
                            visitedArrayCache.set(x, y, false);
                        }
                    }
                }
            }
        }
        // rebuild neighbour array for affected neighbours
        for (const k of Object.keys(changedNeighboursSet)) {
            if (changedNeighboursSet.hasOwnProperty(k)) {
                const neighbourIdx = parseInt(k);
                const f = facetResult.facets[neighbourIdx];
                if (f != null) {
                    // it's a lot faster when deferring the neighbour array updates
                    // because a lot of facets that are deleted share the same facet neighbours
                    // and removing the unnecessary neighbour array checks until they it's needed
                    // speeds things up significantly
                    // FacetCreator.buildFacetNeighbour(f, facetResult);
                    f.neighbourFacets = null;
                    f.neighbourFacetsIsDirty = true;
                }
            }
        }
    }

}


// ---------------------------------------------------------------------------
// Ported from src/facetBorderTracer.ts
// ---------------------------------------------------------------------------


class FacetBorderTracer {
    
    /**
     *  Traces the border path of the facet from the facet border points.
     *  Imagine placing walls around the outer side of the border points.
     */
           static async buildFacetBorderPaths(facetResult , onUpdate = null) {
        let count = 0;
        const borderMask = new BooleanArray2D(facetResult.width, facetResult.height);
        // sort by biggest facets first
        const facetProcessingOrder = facetResult.facets.filter((f) => f != null).slice(0).sort((a, b) => b.pointCount > a.pointCount ? 1 : (b.pointCount < a.pointCount ? -1 : 0)).map((f) => f.id);
        for (let fidx = 0; fidx < facetProcessingOrder.length; fidx++) {
            const f = facetResult.facets[facetProcessingOrder[fidx]] ;
            if (f != null) {
                for (const bp of f.borderPoints) {
                    borderMask.set(bp.x, bp.y, true);
                }
                // keep track of which walls are already set on each pixel
                // e.g. xWall.get(x,y) is the left wall of point x,y
                // as the left wall of (x+1,y) and right wall of (x,y) is the same
                // the right wall of x,y can be set with xWall.set(x+1,y).
                // Analogous for the horizontal walls in yWall
                const xWall = new BooleanArray2D(facetResult.width + 1, facetResult.height + 1);
                const yWall = new BooleanArray2D(facetResult.width + 1, facetResult.height + 1);
                // the first border point will guaranteed be one of the outer ones because
                // it will be the first point that is encountered of the facet when building
                // them in buildFacet with DFS.
                // --> Or so I thought, which is apparently not the case in rare circumstances
                // sooooo go look for a border that edges with the bounding box, this is definitely
                // on the outer side then.
                let borderStartIndex = -1;
                for (let i = 0; i < f.borderPoints.length; i++) {
                    if ((f.borderPoints[i].x === f.bbox.minX || f.borderPoints[i].x === f.bbox.maxX) ||
                        (f.borderPoints[i].y === f.bbox.minY || f.borderPoints[i].y === f.bbox.maxY)) {
                        borderStartIndex = i;
                        break;
                    }
                }
                // determine the starting point orientation (the outside of facet)
                const pt = new PathPoint(f.borderPoints[borderStartIndex], OrientationEnum.Left);
                // L T R B
                if (pt.x - 1 < 0 || facetResult.facetMap.get(pt.x - 1, pt.y) !== f.id) {
                    pt.orientation = OrientationEnum.Left;
                }
                else if (pt.y - 1 < 0 || facetResult.facetMap.get(pt.x, pt.y - 1) !== f.id) {
                    pt.orientation = OrientationEnum.Top;
                }
                else if (pt.x + 1 >= facetResult.width || facetResult.facetMap.get(pt.x + 1, pt.y) !== f.id) {
                    pt.orientation = OrientationEnum.Right;
                }
                else if (pt.y + 1 >= facetResult.height || facetResult.facetMap.get(pt.x, pt.y + 1) !== f.id) {
                    pt.orientation = OrientationEnum.Bottom;
                }
                // build a border path from that point
                const path = FacetBorderTracer.getPath(pt, facetResult, f, borderMask, xWall, yWall);
                f.borderPath = path;
                if (count % 100 === 0) {
                    await delay(0);
                    if (onUpdate != null) {
                        onUpdate(fidx / facetProcessingOrder.length);
                    }
                }
            }
            count++;
        }
        if (onUpdate != null) {
            onUpdate(1);
        }
    }

    /**
     * Returns a border path starting from the given point
     */
            static getPath(pt , facetResult , f , borderMask , xWall , yWall ) {
        const debug = false;
        let finished = false;
        const count = 0;
        const path = [];
        FacetBorderTracer.addPointToPath(path, pt, xWall, f, yWall);
        // check rotations first, then straight along the ouside and finally diagonally
        // this ensures that bends are always taken as tight as possible
        // so it doesn't skip border points to later loop back to and get stuck (hopefully)
        while (!finished) {
            if (debug) {
                pbnDebug(pt.x + " " + pt.y + " " + pt.orientation);
            }
            // yes, technically i could do some trickery to only get the left/top cases
            // by shifting the pixels but that means some more shenanigans in correct order of things
            // so whatever. (And yes I tried it but it wasn't worth the debugging hell that ensued)
            const possibleNextPoints = [];
            //   +---+---+
            //   |  <|   |
            //   +---+---+
            if (pt.orientation === OrientationEnum.Left) {
                // check rotate to top
                //   +---+---+
                //   |   |   |
                //   +---xnnnn (x = old wall, n = new wall, F = current facet x,y)
                //   |   x F |
                //   +---x---+
                if (((pt.y - 1 >= 0 && facetResult.facetMap.get(pt.x, pt.y - 1) !== f.id) // top exists and is a neighbour facet
                    || pt.y - 1 < 0) // or top doesn't exist, which is the boundary of the image
                    && !yWall.get(pt.x, pt.y)) { // and the wall isn't set yet
                    // can place top _ wall at x,y
                    if (debug) {
                        pbnDebug("can place top _ wall at x,y");
                    }
                    const nextpt = new PathPoint(new Point(pt.x, pt.y), OrientationEnum.Top);
                    possibleNextPoints.push(nextpt);
                }
                // check rotate to bottom
                //   +---+---+
                //   |   |   |
                //   +---x---+ (x = old wall, n = new wall, F = current facet x,y)
                //   |   x F |
                //   +---xnnnn
                if (((pt.y + 1 < facetResult.height && facetResult.facetMap.get(pt.x, pt.y + 1) !== f.id) // bottom exists and is a neighbour facet
                    || pt.y + 1 >= facetResult.height) // or bottom doesn't exist, which is the boundary of the image
                    && !yWall.get(pt.x, pt.y + 1)) { // and the wall isn't set yet
                    // can place bottom  _ wall at x,y
                    if (debug) {
                        pbnDebug("can place bottom _ wall at x,y");
                    }
                    const nextpt = new PathPoint(new Point(pt.x, pt.y), OrientationEnum.Bottom);
                    possibleNextPoints.push(nextpt);
                }
                // check upwards
                //   +---n---+
                //   |   n   |
                //   +---x---+ (x = old wall, n = new wall, F = current facet x,y)
                //   |   x F |
                //   +---x---+
                if (pt.y - 1 >= 0 // top exists
                    && facetResult.facetMap.get(pt.x, pt.y - 1) === f.id // and is part of the same facet
                    && (pt.x - 1 < 0 || facetResult.facetMap.get(pt.x - 1, pt.y - 1) !== f.id) // and
                    && borderMask.get(pt.x, pt.y - 1)
                    && !xWall.get(pt.x, pt.y - 1)) {
                    // can place | wall at x,y-1
                    if (debug) {
                        pbnDebug(`can place left | wall at x,y-1`);
                    }
                    const nextpt = new PathPoint(new Point(pt.x, pt.y - 1), OrientationEnum.Left);
                    possibleNextPoints.push(nextpt);
                }
                // check downwards
                //   +---x---+
                //   |   x F |
                //   +---x---+ (x = old wall, n = new wall, F = current facet x,y)
                //   |   n   |
                //   +---n---+
                if (pt.y + 1 < facetResult.height
                    && facetResult.facetMap.get(pt.x, pt.y + 1) === f.id
                    && (pt.x - 1 < 0 || facetResult.facetMap.get(pt.x - 1, pt.y + 1) !== f.id)
                    && borderMask.get(pt.x, pt.y + 1)
                    && !xWall.get(pt.x, pt.y + 1)) {
                    // can place | wall at x,y+1
                    if (debug) {
                        pbnDebug("can place left | wall at x,y+1");
                    }
                    const nextpt = new PathPoint(new Point(pt.x, pt.y + 1), OrientationEnum.Left);
                    possibleNextPoints.push(nextpt);
                }
                // check left upwards
                //   +---+---+
                //   |   |   |
                //   nnnnx---+ (x = old wall, n = new wall, F = current facet x,y)
                //   |   x F |
                //   +---x---+
                if (pt.y - 1 >= 0 && pt.x - 1 >= 0 // there is a left upwards
                    && facetResult.facetMap.get(pt.x - 1, pt.y - 1) === f.id // and it belongs to the same facet
                    && borderMask.get(pt.x - 1, pt.y - 1) // and is on the border
                    && !yWall.get(pt.x - 1, pt.y - 1 + 1) // and the bottom wall isn't set yet
                    && !yWall.get(pt.x, pt.y) // and the path didn't come from the top of the current one to prevent getting a T shaped path (issue: https://i.imgur.com/ggUWuXi.png)
                ) {
                    // can place bottom _ wall at x-1,y-1
                    if (debug) {
                        pbnDebug("can place bottom _ wall at x-1,y-1");
                    }
                    const nextpt = new PathPoint(new Point(pt.x - 1, pt.y - 1), OrientationEnum.Bottom);
                    possibleNextPoints.push(nextpt);
                }
                // check left downwards
                //   +---x---+
                //   |   x F |
                //   nnnnx---+ (x = old wall, n = new wall, F = current facet x,y)
                //   |   |   |
                //   +---+---+
                if (pt.y + 1 < facetResult.height && pt.x - 1 >= 0 // there is a left downwards
                    && facetResult.facetMap.get(pt.x - 1, pt.y + 1) === f.id // and belongs to the same facet
                    && borderMask.get(pt.x - 1, pt.y + 1) // and is on the border
                    && !yWall.get(pt.x - 1, pt.y + 1) // and the top wall isn't set yet
                    && !yWall.get(pt.x, pt.y + 1) // and the path didn't come from the bottom of the current point to prevent T shape
                ) {
                    // can place top _ wall at x-1,y+1
                    if (debug) {
                        pbnDebug("can place top _ wall at x-1,y+1");
                    }
                    const nextpt = new PathPoint(new Point(pt.x - 1, pt.y + 1), OrientationEnum.Top);
                    possibleNextPoints.push(nextpt);
                }
            }
            else if (pt.orientation === OrientationEnum.Top) {
                // check rotate to left
                if (((pt.x - 1 >= 0
                    && facetResult.facetMap.get(pt.x - 1, pt.y) !== f.id)
                    || pt.x - 1 < 0)
                    && !xWall.get(pt.x, pt.y)) {
                    // can place left | wall at x,y
                    if (debug) {
                        pbnDebug("can place left | wall at x,y");
                    }
                    const nextpt = new PathPoint(new Point(pt.x, pt.y), OrientationEnum.Left);
                    possibleNextPoints.push(nextpt);
                }
                // check rotate to right
                if (((pt.x + 1 < facetResult.width
                    && facetResult.facetMap.get(pt.x + 1, pt.y) !== f.id)
                    || pt.x + 1 >= facetResult.width)
                    && !xWall.get(pt.x + 1, pt.y)) {
                    // can place right | wall at x,y
                    if (debug) {
                        pbnDebug("can place right | wall at x,y");
                    }
                    const nextpt = new PathPoint(new Point(pt.x, pt.y), OrientationEnum.Right);
                    possibleNextPoints.push(nextpt);
                }
                // check leftwards
                if (pt.x - 1 >= 0
                    && facetResult.facetMap.get(pt.x - 1, pt.y) === f.id
                    && (pt.y - 1 < 0 || facetResult.facetMap.get(pt.x - 1, pt.y - 1) !== f.id)
                    && borderMask.get(pt.x - 1, pt.y)
                    && !yWall.get(pt.x - 1, pt.y)) {
                    // can place top _ wall at x-1,y
                    if (debug) {
                        pbnDebug(`can place top _ wall at x-1,y`);
                    }
                    const nextpt = new PathPoint(new Point(pt.x - 1, pt.y), OrientationEnum.Top);
                    possibleNextPoints.push(nextpt);
                }
                // check rightwards
                if (pt.x + 1 < facetResult.width
                    && facetResult.facetMap.get(pt.x + 1, pt.y) === f.id
                    && (pt.y - 1 < 0 || facetResult.facetMap.get(pt.x + 1, pt.y - 1) !== f.id)
                    && borderMask.get(pt.x + 1, pt.y)
                    && !yWall.get(pt.x + 1, pt.y)) {
                    // can place top _ wall at x+1,y
                    if (debug) {
                        pbnDebug(`can place top _ wall at x+1,y`);
                    }
                    const nextpt = new PathPoint(new Point(pt.x + 1, pt.y), OrientationEnum.Top);
                    possibleNextPoints.push(nextpt);
                }
                // check left upwards
                if (pt.y - 1 >= 0 && pt.x - 1 >= 0 // there is a left upwards
                    && facetResult.facetMap.get(pt.x - 1, pt.y - 1) === f.id // and it belongs to the same facet
                    && borderMask.get(pt.x - 1, pt.y - 1) // and it's part of the border
                    && !xWall.get(pt.x - 1 + 1, pt.y - 1) // the right wall isn't set yet
                    && !xWall.get(pt.x, pt.y) // and the left wall of the current point isn't set yet to prevent |- path
                ) {
                    // can place right | wall at x-1,y-1
                    if (debug) {
                        pbnDebug("can place right | wall at x-1,y-1");
                    }
                    const nextpt = new PathPoint(new Point(pt.x - 1, pt.y - 1), OrientationEnum.Right);
                    possibleNextPoints.push(nextpt);
                }
                // check right upwards
                if (pt.y - 1 >= 0 && pt.x + 1 < facetResult.width // there is a right upwards
                    && facetResult.facetMap.get(pt.x + 1, pt.y - 1) === f.id // and it belongs to the same facet
                    && borderMask.get(pt.x + 1, pt.y - 1) // and it's on the border
                    && !xWall.get(pt.x + 1, pt.y - 1) // and the left wall isn't set yet
                    && !xWall.get(pt.x + 1, pt.y) // and the right wall of the current point isn't set yet to prevent -| path
                ) {
                    // can place left |  wall at x+1,y-1
                    if (debug) {
                        pbnDebug("can place left |  wall at x+1,y-1");
                    }
                    const nextpt = new PathPoint(new Point(pt.x + 1, pt.y - 1), OrientationEnum.Left);
                    possibleNextPoints.push(nextpt);
                }
            }
            else if (pt.orientation === OrientationEnum.Right) {
                // check rotate to top
                if (((pt.y - 1 >= 0
                    && facetResult.facetMap.get(pt.x, pt.y - 1) !== f.id)
                    || pt.y - 1 < 0)
                    && !yWall.get(pt.x, pt.y)) {
                    // can place top _ wall at x,y
                    if (debug) {
                        pbnDebug("can place top _ wall at x,y");
                    }
                    const nextpt = new PathPoint(new Point(pt.x, pt.y), OrientationEnum.Top);
                    possibleNextPoints.push(nextpt);
                }
                // check rotate to bottom
                if (((pt.y + 1 < facetResult.height
                    && facetResult.facetMap.get(pt.x, pt.y + 1) !== f.id)
                    || pt.y + 1 >= facetResult.height)
                    && !yWall.get(pt.x, pt.y + 1)) {
                    // can place bottom  _ wall at x,y
                    if (debug) {
                        pbnDebug("can place bottom _ wall at x,y");
                    }
                    const nextpt = new PathPoint(new Point(pt.x, pt.y), OrientationEnum.Bottom);
                    possibleNextPoints.push(nextpt);
                }
                // check upwards
                if (pt.y - 1 >= 0
                    && facetResult.facetMap.get(pt.x, pt.y - 1) === f.id
                    && (pt.x + 1 >= facetResult.width || facetResult.facetMap.get(pt.x + 1, pt.y - 1) !== f.id)
                    && borderMask.get(pt.x, pt.y - 1)
                    && !xWall.get(pt.x + 1, pt.y - 1)) {
                    // can place right | wall at x,y-1
                    if (debug) {
                        pbnDebug(`can place right | wall at x,y-1`);
                    }
                    const nextpt = new PathPoint(new Point(pt.x, pt.y - 1), OrientationEnum.Right);
                    possibleNextPoints.push(nextpt);
                }
                // check downwards
                if (pt.y + 1 < facetResult.height
                    && facetResult.facetMap.get(pt.x, pt.y + 1) === f.id
                    && (pt.x + 1 >= facetResult.width || facetResult.facetMap.get(pt.x + 1, pt.y + 1) !== f.id)
                    && borderMask.get(pt.x, pt.y + 1)
                    && !xWall.get(pt.x + 1, pt.y + 1)) {
                    // can place right | wall at x,y+1
                    if (debug) {
                        pbnDebug("can place right | wall at x,y+1");
                    }
                    const nextpt = new PathPoint(new Point(pt.x, pt.y + 1), OrientationEnum.Right);
                    possibleNextPoints.push(nextpt);
                }
                // check right upwards
                if (pt.y - 1 >= 0 && pt.x + 1 < facetResult.width // there is a right upwards
                    && facetResult.facetMap.get(pt.x + 1, pt.y - 1) === f.id // and belongs to the same facet
                    && borderMask.get(pt.x + 1, pt.y - 1) // and is on the border
                    && !yWall.get(pt.x + 1, pt.y - 1 + 1) // and the bottom wall isn't set yet
                    && !yWall.get(pt.x, pt.y) // and the top wall of the current point isn't set to prevent a T shape
                ) {
                    // can place bottom _ wall at x+1,y-1
                    if (debug) {
                        pbnDebug("can place bottom _ wall at x+1,y-1");
                    }
                    const nextpt = new PathPoint(new Point(pt.x + 1, pt.y - 1), OrientationEnum.Bottom);
                    possibleNextPoints.push(nextpt);
                }
                // check right downwards
                if (pt.y + 1 < facetResult.height && pt.x + 1 < facetResult.width // there is a right downwards
                    && facetResult.facetMap.get(pt.x + 1, pt.y + 1) === f.id // and belongs to the same facet
                    && borderMask.get(pt.x + 1, pt.y + 1) // and is on the border
                    && !yWall.get(pt.x + 1, pt.y + 1) // and the top wall isn't visited yet
                    && !yWall.get(pt.x, pt.y + 1) // and the bottom wall of the current point isn't set to prevent a T shape
                ) {
                    // can place top _ wall at x+1,y+1
                    if (debug) {
                        pbnDebug("can place top _ wall at x+1,y+1");
                    }
                    const nextpt = new PathPoint(new Point(pt.x + 1, pt.y + 1), OrientationEnum.Top);
                    possibleNextPoints.push(nextpt);
                }
            }
            else if (pt.orientation === OrientationEnum.Bottom) {
                // check rotate to left
                if (((pt.x - 1 >= 0
                    && facetResult.facetMap.get(pt.x - 1, pt.y) !== f.id)
                    || pt.x - 1 < 0)
                    && !xWall.get(pt.x, pt.y)) {
                    // can place left | wall at x,y
                    if (debug) {
                        pbnDebug("can place left | wall at x,y");
                    }
                    const nextpt = new PathPoint(new Point(pt.x, pt.y), OrientationEnum.Left);
                    possibleNextPoints.push(nextpt);
                }
                // check rotate to right
                if (((pt.x + 1 < facetResult.width
                    && facetResult.facetMap.get(pt.x + 1, pt.y) !== f.id)
                    || pt.x + 1 >= facetResult.width)
                    && !xWall.get(pt.x + 1, pt.y)) {
                    // can place right | wall at x,y
                    if (debug) {
                        pbnDebug("can place right | wall at x,y");
                    }
                    const nextpt = new PathPoint(new Point(pt.x, pt.y), OrientationEnum.Right);
                    possibleNextPoints.push(nextpt);
                }
                // check leftwards
                if (pt.x - 1 >= 0
                    && facetResult.facetMap.get(pt.x - 1, pt.y) === f.id
                    && (pt.y + 1 >= facetResult.height || facetResult.facetMap.get(pt.x - 1, pt.y + 1) !== f.id)
                    && borderMask.get(pt.x - 1, pt.y)
                    && !yWall.get(pt.x - 1, pt.y + 1)) {
                    // can place bottom _ wall at x-1,y
                    if (debug) {
                        pbnDebug(`can place bottom _ wall at x-1,y`);
                    }
                    const nextpt = new PathPoint(new Point(pt.x - 1, pt.y), OrientationEnum.Bottom);
                    possibleNextPoints.push(nextpt);
                }
                // check rightwards
                if (pt.x + 1 < facetResult.width
                    && facetResult.facetMap.get(pt.x + 1, pt.y) === f.id
                    && (pt.y + 1 >= facetResult.height || facetResult.facetMap.get(pt.x + 1, pt.y + 1) !== f.id)
                    && borderMask.get(pt.x + 1, pt.y)
                    && !yWall.get(pt.x + 1, pt.y + 1)) {
                    // can place top _ wall at x+1,y
                    if (debug) {
                        pbnDebug(`can place bottom _ wall at x+1,y`);
                    }
                    const nextpt = new PathPoint(new Point(pt.x + 1, pt.y), OrientationEnum.Bottom);
                    possibleNextPoints.push(nextpt);
                }
                // check left downwards
                if (pt.y + 1 < facetResult.height && pt.x - 1 >= 0 // there is a left downwards
                    && facetResult.facetMap.get(pt.x - 1, pt.y + 1) === f.id // and it's the same facet
                    && borderMask.get(pt.x - 1, pt.y + 1) // and it's on the border
                    && !xWall.get(pt.x - 1 + 1, pt.y + 1) // and the right wall isn't set yet
                    && !xWall.get(pt.x, pt.y) // and the left wall of the current point isn't set yet to prevent |- path
                ) {
                    // can place right | wall at x-1,y-1
                    if (debug) {
                        pbnDebug("can place right | wall at x-1,y+1");
                    }
                    const nextpt = new PathPoint(new Point(pt.x - 1, pt.y + 1), OrientationEnum.Right);
                    possibleNextPoints.push(nextpt);
                }
                // check right downwards
                if (pt.y + 1 < facetResult.height && pt.x + 1 < facetResult.width // there is a right downwards
                    && facetResult.facetMap.get(pt.x + 1, pt.y + 1) === f.id // and it's the same facet
                    && borderMask.get(pt.x + 1, pt.y + 1) // and it's on the border
                    && !xWall.get(pt.x + 1, pt.y + 1) // and the left wall isn't set yet
                    && !xWall.get(pt.x + 1, pt.y) // and the right wall of the current point isn't set yet to prevent -| path
                ) {
                    // can place left |  wall at x+1,y+1
                    if (debug) {
                        pbnDebug("can place left |  wall at x+1,y+1");
                    }
                    const nextpt = new PathPoint(new Point(pt.x + 1, pt.y + 1), OrientationEnum.Left);
                    possibleNextPoints.push(nextpt);
                }
            }

            if (possibleNextPoints.length > 1) {
                // TODO it's now not necessary anymore to aggregate all possibilities, the first one is going to be the correct
                // selection to trace the entire border, so the if checks above can include a skip once ssible point is found again
                pt = possibleNextPoints[0];
                FacetBorderTracer.addPointToPath(path, pt, xWall, f, yWall);
            }
            else if (possibleNextPoints.length === 1) {
                pt = possibleNextPoints[0];
                FacetBorderTracer.addPointToPath(path, pt, xWall, f, yWall);
            }
            else {
                finished = true;
            }
        }
        // clear up the walls set for the path so the array can be reused
        for (const pathPoint of path) {
            switch (pathPoint.orientation) {
                case OrientationEnum.Left:
                    xWall.set(pathPoint.x, pathPoint.y, false);
                    break;
                case OrientationEnum.Top:
                    yWall.set(pathPoint.x, pathPoint.y, false);
                    break;
                case OrientationEnum.Right:
                    xWall.set(pathPoint.x + 1, pathPoint.y, false);
                    break;
                case OrientationEnum.Bottom:
                    yWall.set(pathPoint.x, pathPoint.y + 1, false);
                    break;
            }
        }
        return path;
    }

    /**
     * Add a point to the border path and ensure the correct xWall/yWalls is set
     */
            static addPointToPath(path , pt , xWall , f , yWall ) {
        path.push(pt);
        switch (pt.orientation) {
            case OrientationEnum.Left:
                xWall.set(pt.x, pt.y, true);
                break;
            case OrientationEnum.Top:
                yWall.set(pt.x, pt.y, true);
                break;
            case OrientationEnum.Right:
                xWall.set(pt.x + 1, pt.y, true);
                break;
            case OrientationEnum.Bottom:
                yWall.set(pt.x, pt.y + 1, true);
                break;
        }
    }
}

// ---------------------------------------------------------------------------
// Ported from src/facetBorderSegmenter.ts
// ---------------------------------------------------------------------------


class PathSegment {
    points;
    neighbour;
    constructor(points, neighbour){
        this.points = points;
        this.neighbour = neighbour;
    }
}
class FacetBoundarySegment {
    originalSegment;
    neighbour;
    reverseOrder;
    constructor(originalSegment, neighbour, reverseOrder){
        this.originalSegment = originalSegment;
        this.neighbour = neighbour;
        this.reverseOrder = reverseOrder;
    }
}
class FacetBorderSegmenter {
    static async buildFacetBorderSegments(facetResult, nrOfTimesToHalvePoints = 2, onUpdate = null) {
        const segmentsPerFacet = FacetBorderSegmenter.prepareSegmentsPerFacet(facetResult);
        FacetBorderSegmenter.reduceSegmentComplexity(facetResult, segmentsPerFacet, nrOfTimesToHalvePoints);
        await FacetBorderSegmenter.matchSegmentsWithNeighbours(facetResult, segmentsPerFacet, onUpdate);
    }
    static prepareSegmentsPerFacet(facetResult) {
        const segmentsPerFacet = new Array(facetResult.facets.length);
        for (const f of facetResult.facets){
            if (f != null) {
                const segments = [];
                if (f.borderPath.length > 1) {
                    let currentPoints = [];
                    currentPoints.push(f.borderPath[0]);
                    for(let i = 1; i < f.borderPath.length; i++){
                        const prevBorderPoint = f.borderPath[i - 1];
                        const curBorderPoint = f.borderPath[i];
                        const oldNeighbour = prevBorderPoint.getNeighbour(facetResult);
                        const curNeighbour = curBorderPoint.getNeighbour(facetResult);
                        let isTransitionPoint = false;
                        if (oldNeighbour !== curNeighbour) {
                            isTransitionPoint = true;
                        } else {
                            if (oldNeighbour !== -1) {
                                if (prevBorderPoint.x === curBorderPoint.x && prevBorderPoint.y === curBorderPoint.y) {
                                    if (prevBorderPoint.orientation === OrientationEnum.Top && curBorderPoint.orientation === OrientationEnum.Left || prevBorderPoint.orientation === OrientationEnum.Left && curBorderPoint.orientation === OrientationEnum.Top) {
                                        const diagNeighbour = facetResult.facetMap.get(curBorderPoint.x - 1, curBorderPoint.y - 1);
                                        if (diagNeighbour !== oldNeighbour) {
                                            isTransitionPoint = true;
                                        }
                                    } else if (prevBorderPoint.orientation === OrientationEnum.Top && curBorderPoint.orientation === OrientationEnum.Right || prevBorderPoint.orientation === OrientationEnum.Right && curBorderPoint.orientation === OrientationEnum.Top) {
                                        const diagNeighbour = facetResult.facetMap.get(curBorderPoint.x + 1, curBorderPoint.y - 1);
                                        if (diagNeighbour !== oldNeighbour) {
                                            isTransitionPoint = true;
                                        }
                                    } else if (prevBorderPoint.orientation === OrientationEnum.Bottom && curBorderPoint.orientation === OrientationEnum.Left || prevBorderPoint.orientation === OrientationEnum.Left && curBorderPoint.orientation === OrientationEnum.Bottom) {
                                        const diagNeighbour = facetResult.facetMap.get(curBorderPoint.x - 1, curBorderPoint.y + 1);
                                        if (diagNeighbour !== oldNeighbour) {
                                            isTransitionPoint = true;
                                        }
                                    } else if (prevBorderPoint.orientation === OrientationEnum.Bottom && curBorderPoint.orientation === OrientationEnum.Right || prevBorderPoint.orientation === OrientationEnum.Right && curBorderPoint.orientation === OrientationEnum.Bottom) {
                                        const diagNeighbour = facetResult.facetMap.get(curBorderPoint.x + 1, curBorderPoint.y + 1);
                                        if (diagNeighbour !== oldNeighbour) {
                                            isTransitionPoint = true;
                                        }
                                    }
                                }
                            }
                        }
                        currentPoints.push(curBorderPoint);
                        if (isTransitionPoint) {
                            if (currentPoints.length > 1) {
                                const segment = new PathSegment(currentPoints, oldNeighbour);
                                segments.push(segment);
                                currentPoints = [
                                    curBorderPoint
                                ];
                            }
                        }
                    }
                    if (currentPoints.length > 1) {
                        const oldNeighbour = f.borderPath[f.borderPath.length - 1].getNeighbour(facetResult);
                        if (segments.length > 0 && segments[0].neighbour === oldNeighbour) {
                            const mergedPoints = currentPoints.concat(segments[0].points);
                            segments[0].points = mergedPoints;
                        } else {
                            const segment = new PathSegment(currentPoints, oldNeighbour);
                            segments.push(segment);
                            currentPoints = [];
                        }
                    }
                }
                segmentsPerFacet[f.id] = segments;
            }
        }
        return segmentsPerFacet;
    }
    static reduceSegmentComplexity(facetResult, segmentsPerFacet, nrOfTimesToHalvePoints) {
        for (const f of facetResult.facets){
            if (f != null) {
                for (const segment of segmentsPerFacet[f.id]){
                    for(let i = 0; i < nrOfTimesToHalvePoints; i++){
                        segment.points = FacetBorderSegmenter.reduceSegmentHaarWavelet(segment.points, true, facetResult.width, facetResult.height);
                    }
                }
            }
        }
    }
    static reduceSegmentHaarWavelet(newpath, skipOutsideBorders, width, height) {
        if (newpath.length <= 5) {
            return newpath;
        }
        const reducedPath = [];
        reducedPath.push(newpath[0]);
        for(let i = 1; i < newpath.length - 2; i += 2){
            if (!skipOutsideBorders || skipOutsideBorders && !FacetBorderSegmenter.isOutsideBorderPoint(newpath[i], width, height)) {
                const cx = (newpath[i].x + newpath[i + 1].x) / 2;
                const cy = (newpath[i].y + newpath[i + 1].y) / 2;
                reducedPath.push(new PathPoint(new Point(cx, cy), OrientationEnum.Left));
            } else {
                reducedPath.push(newpath[i]);
                reducedPath.push(newpath[i + 1]);
            }
        }
        reducedPath.push(newpath[newpath.length - 1]);
        return reducedPath;
    }
    static isOutsideBorderPoint(point, width, height) {
        return point.x === 0 || point.y === 0 || point.x === width - 1 || point.y === height - 1;
    }
    static calculateArea(path) {
        let total = 0;
        for(let i = 0; i < path.length; i++){
            const addX = path[i].x;
            const addY = path[i === path.length - 1 ? 0 : i + 1].y;
            const subX = path[i === path.length - 1 ? 0 : i + 1].x;
            const subY = path[i].y;
            total += addX * addY * 0.5;
            total -= subX * subY * 0.5;
        }
        return Math.abs(total);
    }
    static async matchSegmentsWithNeighbours(facetResult, segmentsPerFacet, onUpdate = null) {
        const MAX_DISTANCE = 4;
        for (const f of facetResult.facets){
            if (f != null) {
                f.borderSegments = new Array(segmentsPerFacet[f.id].length);
            }
        }
        let count = 0;
        for (const f of facetResult.facets){
            if (f != null) {
                const debug = false;
                for(let s = 0; s < segmentsPerFacet[f.id].length; s++){
                    const segment = segmentsPerFacet[f.id][s];
                    if (segment != null && f.borderSegments[s] == null) {
                        f.borderSegments[s] = new FacetBoundarySegment(segment, segment.neighbour, false);
                        if (debug) {
                            pbnDebug("Setting facet " + f.id + " segment " + s + " to " + f.borderSegments[s]);
                        }
                        if (segment.neighbour !== -1) {
                            const neighbourFacet = facetResult.facets[segment.neighbour];
                            let matchFound = false;
                            if (neighbourFacet != null) {
                                const neighbourSegments = segmentsPerFacet[segment.neighbour];
                                for(let ns = 0; ns < neighbourSegments.length; ns++){
                                    const neighbourSegment = neighbourSegments[ns];
                                    if (neighbourSegment != null && neighbourSegment.neighbour === f.id) {
                                        const segStartPoint = segment.points[0];
                                        const segEndPoint = segment.points[segment.points.length - 1];
                                        const nSegStartPoint = neighbourSegment.points[0];
                                        const nSegEndPoint = neighbourSegment.points[neighbourSegment.points.length - 1];
                                        let matchesStraight = segStartPoint.distanceTo(nSegStartPoint) <= MAX_DISTANCE && segEndPoint.distanceTo(nSegEndPoint) <= MAX_DISTANCE;
                                        let matchesReverse = segStartPoint.distanceTo(nSegEndPoint) <= MAX_DISTANCE && segEndPoint.distanceTo(nSegStartPoint) <= MAX_DISTANCE;
                                        if (matchesStraight && matchesReverse) {
                                            if (segStartPoint.distanceTo(nSegStartPoint) + segEndPoint.distanceTo(nSegEndPoint) < segStartPoint.distanceTo(nSegEndPoint) + segEndPoint.distanceTo(nSegStartPoint)) {
                                                matchesStraight = true;
                                                matchesReverse = false;
                                            } else {
                                                matchesStraight = false;
                                                matchesReverse = true;
                                            }
                                        }
                                        if (matchesStraight) {
                                            if (debug) {
                                                pbnDebug("Match found for facet " + f.id + " to neighbour " + neighbourFacet.id);
                                            }
                                            neighbourFacet.borderSegments[ns] = new FacetBoundarySegment(segment, f.id, false);
                                            if (debug) {
                                                pbnDebug("Setting facet " + neighbourFacet.id + " segment " + ns + " to " + neighbourFacet.borderSegments[ns]);
                                            }
                                            segmentsPerFacet[neighbourFacet.id][ns] = null;
                                            matchFound = true;
                                            break;
                                        } else if (matchesReverse) {
                                            if (debug) {
                                                pbnDebug("Reverse match found for facet " + f.id + " to neighbour " + neighbourFacet.id);
                                            }
                                            neighbourFacet.borderSegments[ns] = new FacetBoundarySegment(segment, f.id, true);
                                            if (debug) {
                                                pbnDebug("Setting facet " + neighbourFacet.id + " segment " + ns + " to " + neighbourFacet.borderSegments[ns]);
                                            }
                                            segmentsPerFacet[neighbourFacet.id][ns] = null;
                                            matchFound = true;
                                            break;
                                        }
                                    }
                                }
                            }
                            if (!matchFound && debug) {
                                console.error("No match found for segment of " + f.id + ": " + ("siding " + segment.neighbour + " " + segment.points[0] + " -> " + segment.points[segment.points.length - 1]));
                            }
                        }
                    }
                    segmentsPerFacet[f.id][s] = null;
                }
                if (count % 100 === 0) {
                    await delay(0);
                    if (onUpdate != null) {
                        onUpdate(f.id / facetResult.facets.length);
                    }
                }
            }
            count++;
        }
        if (onUpdate != null) {
            onUpdate(1);
        }
    }
}

// ---------------------------------------------------------------------------
// Ported from src/facetLabelPlacer.ts
// ---------------------------------------------------------------------------


class FacetLabelPlacer {
    /**
     *  Determines where to place the labels for each facet. This is done by calculating where
     *  in the polygon the largest circle can be contained, also called the pole of inaccessibility
     *  That's the spot where there will be the most room for the label.
     *  One tricky gotcha: neighbour facets can lay completely inside other facets and can overlap the label
     *  if only the outer border of the facet is taken in account. This is solved by adding the neighbours facet polygon that fall
     *  within the facet as additional polygon rings (why does everything look so easy to do yet never is under the hood :/)
     */
           static async buildFacetLabelBounds(facetResult , onUpdate = null) {
        let count = 0;
        for (const f of facetResult.facets) {
            if (f != null) {
                const polyRings = [];
                // get the border path from the segments (that can have been reduced compared to facet actual border path)
                const borderPath = f.getFullPathFromBorderSegments(true);
                // outer path must be first ring
                polyRings.push(borderPath);
                const onlyOuterRing = [borderPath];
                // now add all the neighbours of the facet as "inner" rings,
                // regardless if they are inner or not. These are seen as areas where the label
                // cannot be placed
                if (f.neighbourFacetsIsDirty) {
                    FacetCreator.buildFacetNeighbour(f, facetResult);
                }
                for (const neighbourIdx of f.neighbourFacets ) {
                    const neighbourPath = facetResult.facets[neighbourIdx] .getFullPathFromBorderSegments(true);
                    const fallsInside = FacetLabelPlacer.doesNeighbourFallInsideInCurrentFacet(neighbourPath, f, onlyOuterRing);
                    if (fallsInside) {
                        polyRings.push(neighbourPath);
                    }
                }
                const result = polylabel(polyRings);
                f.labelBounds = new BoundingBox();
                // determine inner square within the circle
                const innerPadding = 2 * Math.sqrt(2 * result.distance);
                f.labelBounds.minX = result.pt.x - innerPadding;
                f.labelBounds.maxX = result.pt.x + innerPadding;
                f.labelBounds.minY = result.pt.y - innerPadding;
                f.labelBounds.maxY = result.pt.y + innerPadding;
                if (count % 100 === 0) {
                    await delay(0);
                    if (onUpdate != null) {
                        onUpdate(f.id / facetResult.facets.length);
                    }
                }
            }
            count++;
        }
        if (onUpdate != null) {
            onUpdate(1);
        }
    }
    
    /**
     *  Checks whether a neighbour border path is fully within the current facet border path
     */
            static doesNeighbourFallInsideInCurrentFacet(neighbourPath , f , onlyOuterRing ) {
        let fallsInside = true;
        // fast test to see if the neighbour falls inside the bbox of the facet
        for (let i = 0; i < neighbourPath.length && fallsInside; i++) {
            if (neighbourPath[i].x >= f.bbox.minX && neighbourPath[i].x <= f.bbox.maxX &&
                neighbourPath[i].y >= f.bbox.minY && neighbourPath[i].y <= f.bbox.maxY) {
                // ok
            }
            else {
                fallsInside = false;
            }
        }
        if (fallsInside) {
            // do a more fine grained but more expensive check to see if each of the points fall within the polygon
            for (let i = 0; i < neighbourPath.length && fallsInside; i++) {
                const distance = pointToPolygonDist(neighbourPath[i].x, neighbourPath[i].y, onlyOuterRing);
                if (distance < 0) {
                    // falls outside
                    fallsInside = false;
                }
            }
        }
        return fallsInside;
    }
}

PBN.delay = delay;
PBN.CancellationToken = CancellationToken;
PBN.Random = Random;
PBN.Point = Point;
PBN.BoundingBox = BoundingBox;
PBN.Uint32Array2D = Uint32Array2D;
PBN.Uint8Array2D = Uint8Array2D;
PBN.BooleanArray2D = BooleanArray2D;
PBN.KeyMap = KeyMap;
PBN.PriorityQueue = PriorityQueue;
PBN.Vector = Vector;
PBN.KMeans = KMeans;
PBN.rgbToHsl = rgbToHsl;
PBN.hslToRgb = hslToRgb;
PBN.lab2rgb = lab2rgb;
PBN.rgb2lab = rgb2lab;
PBN.fill = fill;
PBN.polylabel = polylabel;
PBN.pointToPolygonDist = pointToPolygonDist;
PBN.ClusteringColorSpace = ClusteringColorSpace;
PBN.Settings = Settings;
PBN.ColorMapResult = ColorMapResult;
PBN.ColorReducer = ColorReducer;
PBN.OrientationEnum = OrientationEnum;
PBN.PathPoint = PathPoint;
PBN.Facet = Facet;
PBN.FacetResult = FacetResult;
PBN.FacetCreator = FacetCreator;
PBN.FacetReducer = FacetReducer;
PBN.FacetBorderTracer = FacetBorderTracer;
PBN.PathSegment = PathSegment;
PBN.FacetBoundarySegment = FacetBoundarySegment;
PBN.FacetBorderSegmenter = FacetBorderSegmenter;
PBN.FacetLabelPlacer = FacetLabelPlacer;
})(window.PBN = window.PBN || {});
