#!/usr/bin/env python3
"""
make-icons.py — draws the app icons (web app / PWA and Android launcher) from the logo, with the Python standard
library only (a small anti-aliased polygon rasteriser and a PNG writer). Run it again only if the logo changes.

Usage:  python tools/make-icons.py
Writes: icons/*.png (web app) and android/res/mipmap-*/*.png (Android launcher).
"""
import math
import pathlib
import struct
import zlib

ROOT = pathlib.Path(__file__).resolve().parent.parent

# logo (same drawing as the page header, 32 x 32 units): artist's palette, three paint dots and a number
PALETTE = "M16 3C8.8 3 3 8.4 3 15c0 5.5 4.4 9 9 9 1.7 0 2.4.9 2.4 2.2 0 1.8 1.2 2.8 3 2.8C24 29 29 23 29 15.5 29 8.6 23.2 3 16 3z"
ORANGE = (0xC2, 0x41, 0x0C, 255)
CREAM = (0xF5, 0xF1, 0xEA, 255)
WHITE = (0xFF, 0xFD, 0xF9, 255)
DOTS = [((10, 13), (0xF6, 0xB5, 0x00, 255)), ((15.5, 9), (0x23, 0x5B, 0xB8, 255)), ((21.5, 11.5), (0x1F, 0x8A, 0x5B, 255))]
SEVEN = [(13.4, 16.3), (18.0, 16.3), (15.0, 22.1)]  # the "7", drawn as a thick stroke


def parse_path(d):
    """Minimal SVG path parser (M, C, c, z) -> list of closed polygons (cubic curves flattened)."""
    import re
    toks = re.findall(r"[MCcz]|-?\d*\.?\d+", d)
    polys, cur, i, cmd, x, y = [], [], 0, None, 0.0, 0.0
    while i < len(toks):
        t = toks[i]
        if t in "MCcz":
            cmd = t
            i += 1
            if t == "z":
                polys.append(cur)
                cur = []
            continue
        nums = lambda k: [float(v) for v in toks[i:i + k]]
        if cmd == "M":
            x, y = nums(2)
            cur = [(x, y)]
            i += 2
            cmd = "L"
        elif cmd in "Cc":
            a = nums(6)
            if cmd == "c":
                a = [a[0] + x, a[1] + y, a[2] + x, a[3] + y, a[4] + x, a[5] + y]
            p0, p1, p2, p3 = (x, y), (a[0], a[1]), (a[2], a[3]), (a[4], a[5])
            for s in range(1, 25):
                u = s / 24
                cx = (1 - u) ** 3 * p0[0] + 3 * (1 - u) ** 2 * u * p1[0] + 3 * (1 - u) * u * u * p2[0] + u ** 3 * p3[0]
                cy = (1 - u) ** 3 * p0[1] + 3 * (1 - u) ** 2 * u * p1[1] + 3 * (1 - u) * u * u * p2[1] + u ** 3 * p3[1]
                cur.append((cx, cy))
            x, y = p3
            i += 6
        else:
            raise ValueError("unsupported path data")
    return polys


def circle(cx, cy, r, n=72):
    return [[(cx + r * math.cos(2 * math.pi * k / n), cy + r * math.sin(2 * math.pi * k / n)) for k in range(n)]]


def rounded_rect(x0, y0, x1, y1, r, n=18):
    pts = []
    for cx, cy, a0 in ((x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return [pts]


def stroke(points, w):
    """Thick polyline with round joins and caps, as a list of polygons (drawn with the same colour)."""
    out = []
    for (ax, ay), (bx, by) in zip(points, points[1:]):
        dx, dy = bx - ax, by - ay
        ln = math.hypot(dx, dy)
        nx, ny = -dy / ln * w / 2, dx / ln * w / 2
        out.append([(ax + nx, ay + ny), (bx + nx, by + ny), (bx - nx, by - ny), (ax - nx, ay - ny)])
    for px, py in points:
        out += circle(px, py, w / 2, 36)
    return out


def coverage(polys, size, sub=5):
    """Anti-aliased coverage (0..1) of the union of polygons, non-zero winding per polygon, exact along x."""
    cov = [0.0] * (size * size)
    for poly in polys:
        edges = list(zip(poly, poly[1:] + poly[:1]))
        ys = [p[1] for p in poly]
        y0, y1 = max(0, int(min(ys))), min(size - 1, int(max(ys)) + 1)
        layer = {}
        for py in range(y0, y1 + 1):
            for s in range(sub):
                y = py + (s + 0.5) / sub
                xs = []
                for (ax, ay), (bx, by) in edges:
                    if (ay <= y < by) or (by <= y < ay):
                        xs.append(ax + (y - ay) * (bx - ax) / (by - ay))
                xs.sort()
                for k in range(0, len(xs) - 1, 2):
                    xa, xb = max(0.0, xs[k]), min(float(size), xs[k + 1])
                    if xb <= xa:
                        continue
                    ia, ib = int(xa), int(xb)
                    row = py * size
                    if ia == ib:
                        layer[row + ia] = layer.get(row + ia, 0.0) + (xb - xa) / sub
                        continue
                    layer[row + ia] = layer.get(row + ia, 0.0) + (ia + 1 - xa) / sub
                    for px in range(ia + 1, min(ib, size)):
                        layer[row + px] = layer.get(row + px, 0.0) + 1.0 / sub
                    if ib < size:
                        layer[row + ib] = layer.get(row + ib, 0.0) + (xb - ib) / sub
        for idx, v in layer.items():
            cov[idx] = max(cov[idx], min(1.0, v))
    return cov


def render(size, layers):
    """layers: [(polygons in pixel units, (r,g,b,a))] painted in order over a transparent canvas (premultiplied)."""
    px = [[0.0, 0.0, 0.0, 0.0] for _ in range(size * size)]
    for polys, (r, g, b, a) in layers:
        cov = coverage(polys, size)
        al = a / 255
        for i, c in enumerate(cov):
            if c <= 0:
                continue
            k = c * al
            p = px[i]
            p[0] = r / 255 * k + p[0] * (1 - k)
            p[1] = g / 255 * k + p[1] * (1 - k)
            p[2] = b / 255 * k + p[2] * (1 - k)
            p[3] = k + p[3] * (1 - k)
    raw = bytearray()
    for y in range(size):
        raw.append(0)
        for x in range(size):
            r, g, b, a = px[y * size + x]
            if a > 0:
                raw += bytes((round(r / a * 255), round(g / a * 255), round(b / a * 255), round(a * 255)))
            else:
                raw += b"\0\0\0\0"
    return png(size, size, bytes(raw))


def png(w, h, raw):
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def logo_layers(size, scale, ox, oy):
    """The logo mapped from its 32-unit box: x' = ox + x * scale."""
    tf = lambda polys: [[(ox + x * scale, oy + y * scale) for x, y in p] for p in polys]
    layers = [(tf(parse_path(PALETTE)), ORANGE)]
    for (cx, cy), col in DOTS:
        layers.append((tf(circle(cx, cy, 2.5)), WHITE))
        layers.append((tf(circle(cx, cy, 1.85)), col))
    layers.append((tf(stroke(SEVEN, 1.7)), WHITE))
    return layers


def icon(size, kind):
    """kind: 'any' (rounded square), 'full' (full-bleed square: maskable / iOS), 'fg' (Android adaptive foreground)."""
    if kind == "any":
        bg = [(rounded_rect(size * 0.04, size * 0.04, size * 0.96, size * 0.96, size * 0.2), CREAM)]
        s = size * 0.78 / 26
    elif kind == "full":
        bg = [(rounded_rect(0, 0, size, size, 0.001), CREAM)]
        s = size * 0.62 / 26
    else:
        bg = []
        s = size * 0.58 / 26  # inside the 66/108 safe zone
    ox, oy = size / 2 - 16 * s, size / 2 - 16 * s
    return render(size, bg + logo_layers(size, s, ox, oy))


def main():
    out = []
    web = ROOT / "icons"
    web.mkdir(exist_ok=True)
    for name, size, kind in (("icon-192.png", 192, "any"), ("icon-512.png", 512, "any"),
                             ("icon-maskable-512.png", 512, "full"), ("icon-180.png", 180, "full")):
        (web / name).write_bytes(icon(size, kind))
        out.append(web / name)
    res = ROOT / "android" / "res"
    for dpi, legacy, fg in (("mdpi", 48, 108), ("hdpi", 72, 162), ("xhdpi", 96, 216), ("xxhdpi", 144, 324), ("xxxhdpi", 192, 432)):
        d = res / f"mipmap-{dpi}"
        d.mkdir(parents=True, exist_ok=True)
        (d / "ic_launcher.png").write_bytes(icon(legacy, "any"))
        (d / "ic_launcher_foreground.png").write_bytes(icon(fg, "fg"))
        out += [d / "ic_launcher.png", d / "ic_launcher_foreground.png"]
    for p in out:
        print(p.relative_to(ROOT), p.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
