# Pintar por números · Paint by numbers

Convierte una foto en una plantilla de **pintar por números a tamaño real** (mm, cm, m o pulgadas), con hasta
**150 colores**, 10 formas de cuadro (o la que dibujes tú sobre la foto) y 11 formas de pieza. Exporta **SVG vectorial** para Inkscape, Illustrator,
CorelDRAW, Affinity, LightBurn, Cricut o Silhouette.
**Funciona 100 % en tu navegador y sin conexión: la foto nunca sale de tu equipo.**

*Turns a photo into a **real-size paint-by-numbers template** with up to **150 colours**, 10 frame shapes (or one you
draw over the photo) and 11 piece shapes, exported as true-scale **SVG**. **Runs 100% in your browser, offline: your photo never leaves your device.***

- **Usar en línea / Use online:** https://cifras-analisis.github.io/pintar-por-numeros/
- **Página de la app / About the app:** https://cifras-analisis.github.io/pintar-por-numeros/acerca/ · [English](https://cifras-analisis.github.io/pintar-por-numeros/acerca/en/)
- **Usar sin conexión / Use offline:** descarga [`pintar-por-numeros.html`](pintar-por-numeros.html) y ábrelo con doble clic.
  *Download `pintar-por-numeros.html` and double-click it.*
- **Como app / As an app:** en el ordenador, ábrela en Chrome o Edge y pulsa «📲 Instalar app» (o el icono de instalar de la
  barra de direcciones); en Android, descarga el
  [APK](https://github.com/Cifras-Analisis/pintar-por-numeros/releases/latest/download/pintar-por-numeros.apk)
  (sin ningún permiso, ni siquiera internet). *On a computer, open it in Chrome or Edge and press “📲 Install app”; on
  Android, download the APK (it requests no permissions, not even internet).*

## Funciones / Features

| | |
|---|---|
| **Modos / Modes** | **Automático**: eliges tamaño, forma del cuadro, nº de colores y forma de pieza; el programa analiza la foto (luz, contraste, color, textura, bordes) y ajusta lo demás. **Personalizado**: todas las opciones, cada una con un icono ⓘ que explica qué cambia. El resultado se actualiza al cambiar opciones y se puede comparar con la foto arrastrando una línea. |
| **Tamaño / Size** | mm, cm, m, in · medidas habituales (20×30 … 100×150 cm, A4–A2, mural 2×3 m) · vertical/horizontal · ajustar a la proporción de la foto |
| **Cuadro / Frame** | rectángulo, cuadrado, rectángulo redondeado, círculo, elipse, hexágono, octógono, arco, corazón, estrella · recortar o foto completa · zoom y encuadre |
| **Recortar / Crop** | pestaña «✂ Recortar»: la foto entera con el marco encima; arrástralo para moverlo, tira de las esquinas, rueda del ratón o dos dedos para acercar (hasta 10×) · **forma dibujada a mano** (trazo libre) o **por puntos**: el contorno se convierte en el cuadro, que toma sus proporciones |
| **Colores / Colours** | 2–150 · paleta automática (k-means RGB/HSL/LAB), predefinida, tus pinturas (lista, `.gpl`, `.csv`, `.json`) o cuentagotas sobre la foto · numerar por superficie, tono o luminosidad |
| **Códigos / Colour codes** | cada color con su **HEX** y su **CMYK** (sustractivo: el modelo de la imprenta y las pinturas, conversión directa sin perfil ICC) · en la paleta, la leyenda (SVG/PNG/PDF), el CSV y el JSON |
| **Piezas / Pieces** | zonas orgánicas (polígonos irregulares), celdas Voronoi, triángulos low-poly, cuadrados, ladrillos, triángulos equiláteros, hexágonos, rombos, octógonos + cuadrados, círculos en cuadrícula o en panal · unir piezas del mismo color · casilla para **dividir las zonas grandes** de un color en trozos medianos y que la plantilla no dé pistas de la imagen · recortar al borde o solo piezas enteras |
| **Lápices / Pencils** | alternativa a las pinturas: casilla «Usar solo lápices Prismacolor Junior x 24». El diseño usa solo los colores de la caja, sin mezclarlos: un lápiz por número, el más parecido, suave, medio o fuerte (también en el PDF, la guía impresa y el CSV). El resultado se ve con trazos de lápiz y muestra la caja de 24, con los que usa cada diseño. El número de la plantilla es el del lápiz en la caja, de izquierda a derecha (1–24): solo = fuerte, M = presión media, S = suave. Incluye cuatro imágenes de prueba con pocos colores a 18 × 24 cm. Nombres y colores tomados del reverso de la caja y corregibles · proyecto sin relación con la marca |
| **App** | instalable desde el navegador en Windows, Mac, Linux, Chromebook y Android (funciona sin conexión) · **APK de Android** sin permisos, con la ventana «Guardar» y la impresión de Android · iPhone/iPad: «Añadir a pantalla de inicio» |
| **Exportar / Export** | **PDF a tamaño real** (la página mide lo que indicaste antes de generar; plantilla o en color, con páginas A4 opcionales de leyenda y de **mezclas de témpera**: qué pinturas, ml y utensilio para cada número): «💾 Guardar PDF…» abre la ventana «Guardar como» del sistema y «🖨 Imprimir…» abre las opciones de impresión del navegador · SVG plantilla, en color, por capas (Inkscape), de corte/plóter · PNG con ppp · leyenda SVG/PNG · CSV · paleta `.gpl` · JSON |
| **Mezclas / Mixing** | pestaña «🎨 Cómo hago las mezclas de pintura»: receta de cada número con tus pinturas base (juego básico, solo primarios o las tuyas, con su color ajustable), hasta 4 pinturas y 300 partes de blanco para los tonos muy claros, **prueba de fuerza** para ajustar cuánto tiñe cada pintura tuya (1 parte + 10 de blanco y eliges la muestra más parecida), en partes y en ml (comprobando que las cantidades medidas den el color) para la superficie del cuadro, con el utensilio para medir cada cantidad (jeringas de 1–60 ml, vaso medidor, jarra o cubo) · parecido estimado (ΔE2000) · guía de método (jeringa, cantidades grandes, probar y ajustar, seguridad) · imprimir / PDF y CSV |
| **Extras** | estimación de pintura (ml por color) · póster por hojas A4/A3/A2/Carta con solape y marcas de corte (imprimir o PDF; la vista previa muestra el diseño tenue bajo las hojas) · editar o unir colores con deshacer · guardar/abrir proyecto · español / inglés |

Los SVG usan `width="400mm" height="500mm" viewBox="0 0 400 500"`: **1 unidad = 1 mm**, así que se abren a tamaño real.

## Privacidad y seguridad / Privacy and security

Sin APIs (ni públicas ni privadas), sin analíticas, sin CDN ni fuentes externas. Una CSP estricta (`connect-src 'none'`,
scripts permitidos solo por hash) bloquea cualquier conexión. Los metadatos EXIF/GPS se eliminan.
Detalles en [SECURITY.md](SECURITY.md).

## Créditos / Credits

El algoritmo de zonas orgánicas es un port a JavaScript de
**[Paint by numbers generator](https://github.com/drakarah/paintbynumbersgenerator)** de **drake7707 / drakarah**
(MIT), el repositorio de GitHub con más estrellas sobre este tema (434★ en noviembre de 2026). Sus cambios están
documentados (M1–M5) en `src/js/pbn/pbn-core.js`, y `tools/` contiene los scripts que generan el port.
También se usan **polylabel** (Mapbox, ISC), **rgb-lab** (Kevin Kwok, MIT), una respuesta de Stack Overflow
(CC BY-SA), el relleno de Adam Milazzo y **d3-delaunay** (Observable/Mapbox, ISC, con Delaunator y robust-predicates).
La idea del cuentagotas viene de **PBNify** (Daniel Munro, MIT). Las mezclas de pintura usan la teoría de
**Kubelka y Munk** (1931) y la diferencia de color **CIEDE2000** (CIE; notas de Sharma, Wu y Dalal, 2005,
[doi:10.1002/col.20070](https://doi.org/10.1002/col.20070)): fórmulas publicadas, código propio. Licencias completas en
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

*The organic-regions algorithm is a JavaScript port of drakarah's Paint by numbers generator (MIT). All reused
work and licences are listed in THIRD-PARTY-NOTICES.md.*

## Qué ofrecen otras aplicaciones / What similar apps offer

| Aplicación | Tipo | Opciones principales (según su web o tienda, 2026) |
|---|---|---|
| [Paint by numbers generator](https://github.com/drakarah/paintbynumbersgenerator) | Web, MIT | nº de colores, espacio de color, paleta restringida, tamaño mínimo y máximo de zonas, suavizado, SVG/PNG, % por color |
| [PBNify](https://github.com/daniel-munro/pbnify) | Web, MIT | elegir colores en la foto, quitar colores, oscuridad del contorno, guardar relleno/contorno/paleta |
| [Madegood Designs](https://madegooddesigns.com/tools/paint-by-numbers/) | Web | 2–48 colores, detalle, zona mínima, suavizar, tamaño de números y contorno, PDF Carta/A4/A3, SVG, PNG, CSV |
| [Paint by Numbers Creator](https://apps.apple.com/us/app/id1044268277) | iPad | nº de colores, tamaño de números, PDF/SVG/PNG/JPG |
| [Mystic Man PaintByNumbers](https://mysticmanproductions.pages.dev/en/paintbynumbers/) | macOS | tintas, área mínima, paleta objetivo, paletas de marcas (de pago), PDF con leyenda |
| [PaintByNumbers Studio](https://alternativeto.net/software/paintbynumbers-studio/about/) | App | ajustar la paleta a tus pinturas |
| [Low-poly](https://madegooddesigns.com/tools/low-poly-generator/) / [TriMeshImager](https://apps.apple.com/us/app/id961385818) | Web / app | nº de puntos, foco en bordes, triángulos/Voronoi/otras formas, SVG |

## Desarrollo / Development

```
src/            código fuente (HTML, CSS, JS por módulos) · source
build.py        crea pintar-por-numeros.html, index.html (instalable) y sw.js (un solo archivo, CSP por hash) · builds the single file
manifest.webmanifest, icons/   app instalable (PWA) · installable web app
android/        app de Android: WebView sin permisos + build.sh (solo herramientas del SDK, sin Gradle) · Android app
tools/          port del original y make-icons.py (iconos) · upstream port and icon generator
```

El APK lo compila y publica GitHub Actions (`.github/workflows/android.yml`) en cada cambio de `main`. Para que las
versiones nuevas se instalen encima de la anterior, el repositorio necesita su clave de firma en los secretos
`ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD` y `ANDROID_KEY_ALIAS` (sin ellos se firma con una clave de un solo
uso). *GitHub Actions builds and publishes the APK; add the signing-key secrets so updates install over the old version.*

```
python build.py
```

Para regenerar el port: descarga `src/` del repositorio original (commit `8c717508`) y ejecuta
`node tools/port-upstream.mjs <carpeta-src> src/js/pbn/pbn-core.js 8c717508` y luego
`node tools/patch-upstream.mjs src/js/pbn/pbn-core.js` (Node ≥ 22.13, sin dependencias).

Licencia / License: [MIT](LICENSE).
