# Security and privacy · Seguridad y privacidad

## Privacy model / Modelo de privacidad

- **Everything runs locally.** The photo is read with `FileReader`/`createImageBitmap` and processed in the browser.
  It is never uploaded. / *Todo se procesa en el navegador; la foto nunca se sube.*
- **No APIs at all.** No public or private API, AI service, analytics, telemetry, web fonts or CDN.
  / *Ninguna API, ni pública ni privada.*
- **Network blocked by policy.** The built page carries a strict Content-Security-Policy:
  `default-src 'none'; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-src 'none'`.
  Scripts and styles are allowed only by their exact **sha256 hash** (computed by `build.py`). The browser therefore
  refuses any `fetch`, XHR, WebSocket or beacon, even when the page is opened from GitHub Pages.
- **Offline.** `pintar-por-numeros.html` is a single file with everything inlined; it works with no connection.
- **No server-side storage.** Exports and projects are created as local Blobs and downloaded; object URLs are revoked.
  «Guardar PDF…» uses the browser's own *Save as* dialog (File System Access API, local only) when available;
  the PDF is written in memory by the app itself, with no library or service.
  No cookies. `localStorage` keeps only the interface language and mode (automatic/custom), and the Privacy panel
  can erase them.
- **Metadata stripped.** The photo is redrawn on a canvas, so EXIF/GPS metadata never reaches exports or saved projects.

## Input hardening / Validación de entradas

- Image files: size limit 50 MB, max 20 000 px per side and 120 megapixels; only image MIME types.
- Project files (`.json`): size limit, strict whitelist schema (types, ranges, enums; a hand-drawn frame outline must be
  3–400 numeric points between 0 and 1); unknown keys are ignored;
  embedded image accepted only as `data:image/(png|jpeg|webp);base64`. Nothing is evaluated.
- Palette files (`.gpl`, `.csv`, `.json`, text): size limit, max 150 colours, names sanitised.
- User text is only inserted with `textContent`. Generated SVG contains only numbers, colours and our own labels,
  no scripts, external references or `foreignObject`.
- No inline event handlers or inline style attributes (required by the CSP).

## Reporting a vulnerability / Informar de un problema

Please open a private security advisory in this repository
(GitHub → *Security* → *Report a vulnerability*) instead of a public issue.
