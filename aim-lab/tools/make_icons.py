#!/usr/bin/env python3
"""Generate RK Aim Lab PWA icons (PNG) with pure stdlib — no Pillow required."""
import math
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent


def blend(dst, src, a):
    return tuple(int(round(d * (1 - a) + s * a)) for d, s in zip(dst, src))


def make_icon(size, maskable=False):
    bg = (8, 13, 22, 255)
    mint = (0, 229, 160)
    cyan = (56, 189, 248)
    pad = 0.66 if maskable else 0.86  # keep essential content inside safe zone
    cx = cy = (size - 1) / 2
    r_unit = size * 0.5 * pad
    aa = 1.6 / size

    rows = []
    for y in range(size):
        row = bytearray([0])  # PNG filter type 0
        dy = (y - cy) / r_unit
        for x in range(size):
            dx = (x - cx) / r_unit
            d = math.hypot(dx, dy)
            col = bg
            # subtle radial glow
            glow = max(0.0, 1.0 - d / 1.25) ** 3 * 0.22
            col = blend(col, (10, 46, 58), glow)

            def ring(radius, width, color, alpha=1.0):
                nonlocal col
                cov = max(0.0, min(1.0, (width / 2 + aa - abs(d - radius)) / (2 * aa))) * alpha
                if cov > 0:
                    col = blend(col, color, cov)

            def bar(along, across, half_len, half_w, color, alpha=1.0):
                nonlocal col
                da = max(0.0, abs(across) - half_w)
                db = max(0.0, abs(along) - half_len)
                dist = math.hypot(da, db)
                cov = max(0.0, min(1.0, (aa - dist) / (2 * aa))) * alpha
                if cov > 0:
                    col = blend(col, color, cov)

            ring(0.92, 0.055, mint, 0.45)
            ring(0.56, 0.065, mint, 0.95)
            bar(dy, dx, 0.92, 0.032, mint, 0.95)  # vertical crosshair
            bar(dx, dy, 0.92, 0.032, mint, 0.95)  # horizontal crosshair
            # center dot
            dot = max(0.0, min(1.0, (0.14 + aa - d) / (2 * aa)))
            if dot > 0:
                col = blend(col, cyan, dot)
            row.extend(col[:3])
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


ANDROID_RES = OUT.parent / "android" / "app" / "src" / "main" / "res"

if __name__ == "__main__":
    for name, size, maskable in [
        ("icon-192.png", 192, False),
        ("icon-512.png", 512, False),
        ("icon-maskable.png", 512, True),
    ]:
        (OUT / name).write_bytes(make_icon(size, maskable))
        print("wrote", name, size)

    # Android launcher icons (density buckets)
    for density, size in [("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)]:
        folder = ANDROID_RES / f"mipmap-{density}"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "ic_launcher.png").write_bytes(make_icon(size, False))
        print("wrote", density, size)
