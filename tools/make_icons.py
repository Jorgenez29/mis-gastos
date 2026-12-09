"""Genera los iconos PNG de la app sin dependencias externas.
Uso: python tools/make_icons.py
"""
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "icons"

def hex2rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))

def in_rrect(x, y, x0, y0, x1, y1, r):
    if x < x0 or x > x1 or y < y0 or y > y1:
        return False
    dx = max(x0 + r - x, 0, x - (x1 - r))
    dy = max(y0 + r - y, 0, y - (y1 - r))
    return dx * dx + dy * dy <= r * r

def in_circle(x, y, cx, cy, r):
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r

TOP, BOTTOM = hex2rgb("#17b890"), hex2rgb("#06684f")
# Capas (de abajo a arriba), en coordenadas normalizadas 0..1
SHAPES = [
    (lambda x, y: in_rrect(x, y, .30, .22, .66, .42, .035), hex2rgb("#fbbf24")),  # billete/tarjeta
    (lambda x, y: in_rrect(x, y, .34, .26, .72, .44, .035), hex2rgb("#fde68a")),
    (lambda x, y: in_rrect(x, y, .20, .34, .80, .76, .07), hex2rgb("#ffffff")),   # cartera
    (lambda x, y: in_rrect(x, y, .58, .47, .84, .63, .07), hex2rgb("#0b7a5d")),   # cierre
    (lambda x, y: in_circle(x, y, .665, .55, .028), hex2rgb("#ffffff")),
]

def pixel(px, py, size, ss=3):
    acc = [0, 0, 0]
    for sy in range(ss):
        for sx in range(ss):
            x = (px + (sx + .5) / ss) / size
            y = (py + (sy + .5) / ss) / size
            t = (x + y) / 2
            col = tuple(TOP[i] + (BOTTOM[i] - TOP[i]) * t for i in range(3))
            for test, c in SHAPES:
                if test(x, y):
                    col = c
            for i in range(3):
                acc[i] += col[i]
    n = ss * ss
    return bytes(int(round(a / n)) for a in acc)

def write_png(path, size):
    rows = b"".join(b"\x00" + b"".join(pixel(x, y, size) for x in range(size)) for y in range(size))
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    png = (b"\x89PNG\r\n\x1a\n"
           + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
           + chunk(b"IDAT", zlib.compress(rows, 9))
           + chunk(b"IEND", b""))
    path.write_bytes(png)
    print("creado", path)

if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for s in (180, 192, 512):
        write_png(OUT / f"icon-{s}.png", s)
