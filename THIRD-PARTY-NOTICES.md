# Third-party notices · Avisos de terceros

This project reuses or adapts the following works. Thank you to their authors.
Este proyecto reutiliza o adapta las siguientes obras. Gracias a sus autores.

| Work | Author | License | Used for | Where |
|---|---|---|---|---|
| [Paint by numbers generator](https://github.com/drakarah/paintbynumbersgenerator) (commit `8c717508`) | drake7707 / drakarah | MIT | Organic-regions algorithm: k-means colour quantisation, facet building and reduction, border tracing, Haar-wavelet border smoothing and label placement. Ported from TypeScript to JavaScript with documented changes M1–M5. The step order of `GUIProcessManager.process()` is adapted in `pipeline-organic.js`. | `src/js/pbn/pbn-core.js`, `src/js/pipeline-organic.js`, `tools/` |
| [polylabel](https://github.com/mapbox/polylabel) | Mapbox | ISC | Number placement (pole of inaccessibility), through drakarah's TypeScript port | inside `pbn-core.js` |
| [rgb-lab](https://github.com/antimatter15/rgb-lab) | Kevin Kwok (antimatter15) | MIT | RGB ↔ CIE-LAB conversion, through drakarah's port | inside `pbn-core.js` |
| [Stack Overflow answer 9493060](https://stackoverflow.com/a/9493060) | Stack Overflow contributors | CC BY-SA | RGB ↔ HSL conversion, through drakarah's port | inside `pbn-core.js` |
| [A More Efficient Flood Fill](http://www.adammil.net/blog/v126_A_More_Efficient_Flood_Fill.html) | Adam Milazzo | article | Flood-fill algorithm, through drakarah's port | inside `pbn-core.js` |
| [d3-delaunay](https://github.com/d3/d3-delaunay) v6.0.4 | Observable, Inc.; Mapbox | ISC | Voronoi cells and Delaunay (low-poly) triangles | `src/js/vendor/d3-delaunay.min.js` |
| [Delaunator](https://github.com/mapbox/delaunator) | Mapbox | ISC | Bundled in d3-delaunay | same file |
| [robust-predicates](https://github.com/mourner/robust-predicates) | Vladimir Agafonkin, after J. R. Shewchuk | Unlicense | Bundled in d3-delaunay | same file |
| [PBNify](https://github.com/daniel-munro/pbnify) | Daniel Munro | MIT | Inspiration only (picking palette colours by clicking the photo); no code copied | — |

Colourfulness metric used in automatic mode: D. Hasler and S. Süsstrunk, "Measuring colourfulness in natural images", Proc. SPIE 5007, 2003 (method only, no code).

---

## MIT License — Paint by numbers generator

```
MIT License

Copyright (c) 2018 drake7707 (drakarah)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

(The upstream LICENSE file reads "Copyright (c) 2018" without a name; the author is the repository owner, drake7707 / drakarah.)

## MIT License — rgb-lab

```
MIT License

Copyright (c) 2014 Kevin Kwok <antimatter15@gmail.com>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## ISC License — polylabel

```
ISC License
Copyright (c) Mapbox

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND ISC DISCLAIMS ALL WARRANTIES WITH REGARD TO
THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS.
IN NO EVENT SHALL ISC BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR
CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA
OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,
ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

## ISC License — d3-delaunay

```
Copyright 2018-2021 Observable, Inc.
Copyright 2021 Mapbox

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
```

## ISC License — Delaunator

```
ISC License

Copyright (c) Mapbox

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
```

## The Unlicense — robust-predicates

```
This is free and unencumbered software released into the public domain.

Anyone is free to copy, modify, publish, use, compile, sell, or
distribute this software, either in source code form or as a compiled
binary, for any purpose, commercial or non-commercial, and by any
means.

In jurisdictions that recognize copyright laws, the author or authors
of this software dedicate any and all copyright interest in the
software to the public domain. We make this dedication for the benefit
of the public at large and to the detriment of our heirs and
successors. We intend this dedication to be an overt act of
relinquishment in perpetuity of all present and future rights to this
software under copyright law.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS BE LIABLE FOR ANY CLAIM, DAMAGES OR
OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
OTHER DEALINGS IN THE SOFTWARE.

For more information, please refer to <https://unlicense.org>
```

## CC BY-SA — Stack Overflow answer 9493060

The RGB ↔ HSL functions come from <https://stackoverflow.com/a/9493060>, published on Stack Overflow under the
Creative Commons Attribution-ShareAlike license (<https://creativecommons.org/licenses/by-sa/3.0/>), as already
credited in the upstream source.
