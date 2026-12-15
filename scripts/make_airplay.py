# Draws the AirPlay glyph (screen outline with a gap + upward triangle) as an
# antialiased RGBA PNG, without third-party libraries.
import struct, zlib, sys
S, SS = 48, 6          # output px, supersamples per axis
R, G, B = 0x8E, 0x8E, 0x93   # Apple systemGray: readable on light and dark
def inside(x, y):      # coordinates in a 24-unit box
    # screen: rounded rect outline, stroke 1.8, open at the bottom middle
    x0, y0, x1, y1, r, t = 2.5, 3.5, 21.5, 16.5, 2.5, 1.8
    def in_rr(x, y, x0, y0, x1, y1, r):
        if not (x0 <= x <= x1 and y0 <= y <= y1): return False
        cx = min(max(x, x0 + r), x1 - r); cy = min(max(y, y0 + r), y1 - r)
        return (x - cx) ** 2 + (y - cy) ** 2 <= r * r
    ring = in_rr(x, y, x0, y0, x1, y1, r) and not in_rr(x, y, x0 + t, y0 + t, x1 - t, y1 - t, max(r - t, 0.1))
    if ring and y > y1 - t - 0.01 and 7.0 <= x <= 17.0: ring = False
    # triangle: apex (12, 13.5), base y=21 from x=6 to 18
    tri = False
    if 13.5 <= y <= 21.0:
        half = (y - 13.5) / 7.5 * 6.0
        tri = 12 - half <= x <= 12 + half
    return ring or tri
rows = []
for py in range(S):
    row = bytearray([0])
    for px in range(S):
        hits = 0
        for sy in range(SS):
            for sx in range(SS):
                x = (px + (sx + .5) / SS) * 24 / S; y = (py + (sy + .5) / SS) * 24 / S
                hits += inside(x, y)
        row += bytes([R, G, B, round(255 * hits / SS / SS)])
    rows.append(bytes(row))
def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", S, S, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(b"".join(rows), 9)) + chunk(b"IEND", b"")
open(sys.argv[1], "wb").write(png)
