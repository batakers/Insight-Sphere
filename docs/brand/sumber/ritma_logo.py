"""Sumber geometri logo Ritma ("Ayunan").

Menjalankan:  python docs/brand/sumber/ritma_logo.py docs/brand/logo
Butuh: skia-pathops dan fontTools.

Konstruksi (satuan: tinggi-x = 100, garis dasar y = 0, sumbu y ke bawah seperti SVG):
- Semua huruf dibuat dari garis tengah berujung bulat setebal S, lalu digabung menjadi satu bentuk.
- r tidak punya lengan biasa: batangnya naik sampai tinggi-x, lalu melengkung (seperempat elips)
  ke kanan atas dan berakhir pada bola. Bola itu sekaligus titik huruf i.
- t lurus dengan palang 22 (lebih tipis dari batang, koreksi optis untuk garis mendatar).
- m tiga batang, lengkung setengah lingkaran; a satu tingkat (cincin + batang), cincin melewati
  garis dasar dan tinggi-x sebesar 1,5 (overshoot).
"""
import math
import os
import sys

import pathops
from fontTools.qu2cu import quadratic_to_curves

ARANG = "#2E2D33"
LIME = "#D8FD68"
KREM = "#F2F2F4"
HITAM = "#000000"
PUTIH = "#FFFFFF"


# ---------------------------------------------------------------- konstruksi dasar
class Line:
    def __init__(self, x, y):
        self.p = pathops.Path()
        self.p.moveTo(x, y)

    def to(self, x, y):
        self.p.lineTo(x, y)
        return self

    def earc(self, cx, cy, rx, ry, a0, a1):
        t0, t1 = math.radians(a0), math.radians(a1)
        n = max(1, math.ceil(abs(t1 - t0) / (math.pi / 2) - 1e-9))
        dt = (t1 - t0) / n
        k = 4 / 3 * math.tan(dt / 4)
        for i in range(n):
            s, e = t0 + i * dt, t0 + (i + 1) * dt
            p0 = (cx + rx * math.cos(s), cy + ry * math.sin(s))
            p3 = (cx + rx * math.cos(e), cy + ry * math.sin(e))
            c1 = (p0[0] - k * rx * math.sin(s), p0[1] + k * ry * math.cos(s))
            c2 = (p3[0] + k * rx * math.sin(e), p3[1] - k * ry * math.cos(e))
            self.p.cubicTo(*c1, *c2, *p3)
        return self

    def arc(self, cx, cy, r, a0, a1):
        return self.earc(cx, cy, r, r, a0, a1)

    def outline(self, w):
        q = pathops.Path()
        q.addPath(self.p)
        q.stroke(w, pathops.LineCap.ROUND_CAP, pathops.LineJoin.ROUND_JOIN, 4)
        q.convertConicsToQuads(0.02)
        return q


def circle(cx, cy, r):
    c = Line(cx + r, cy).arc(cx, cy, r, 0, 360)
    c.p.close()
    return c.p


def rrect(x, y, w, h, r):
    b = Line(x + r, y).to(x + w - r, y).arc(x + w - r, y + r, r, 270, 360).to(x + w, y + h - r)
    b.arc(x + w - r, y + h - r, r, 0, 90).to(x + r, y + h).arc(x + r, y + h - r, r, 90, 180)
    b.to(x, y + r).arc(x + r, y + r, r, 180, 270)
    b.p.close()
    return b.p


def union(paths):
    out = pathops.Path()
    for p in paths:
        out = pathops.op(out, p, pathops.PathOp.UNION)
    out.simplify()
    return out


def diff(a, b):
    out = pathops.op(a, b, pathops.PathOp.DIFFERENCE)
    out.simplify()
    return out


def moved(path, s=1.0, dx=0.0, dy=0.0):
    q = pathops.Path()
    q.addPath(path)
    return q.transform(s, 0, 0, s, dx, dy)


# ---------------------------------------------------------------- huruf
class Glyphs:
    def __init__(self, stem=30.0, ball=20.0, gap=21.0, u=64.0, ri=76.0):
        self.S, self.C = stem, stem / 2
        self.TOP, self.BOT = -100 + self.C, -self.C
        self.ball, self.gap, self.U, self.RI = ball, gap, u, ri

    def stem(self, x, top=None):
        return Line(x, self.BOT).to(x, self.TOP if top is None else top).outline(self.S)

    def ri(self, x=0.0):
        """r dan i: batang r naik ke tinggi-x, melengkung ke kanan atas, bolanya menjadi titik i."""
        xi = x + self.RI
        by = -100 - self.gap - self.ball
        arm = Line(x, self.BOT).to(x, self.TOP).earc(xi, self.TOP, xi - x, self.TOP - by, 180, 270).outline(self.S)
        return union([arm, circle(xi, by, self.ball), self.stem(xi)]), xi + self.C, (xi, by)

    def t(self, x):
        bar = 22
        return union([Line(x, self.BOT).to(x, -119).outline(self.S),
                      Line(x - 22, -100 + bar / 2).to(x + 28, -100 + bar / 2).outline(bar)])

    def m(self, x):
        r = self.U / 2
        y = self.TOP + r
        a1 = Line(x, self.BOT).to(x, y).arc(x + r, y, r, 180, 360).to(x + self.U, self.BOT).outline(self.S)
        x2 = x + self.U
        a2 = Line(x2, y).arc(x2 + r, y, r, 180, 360).to(x2 + self.U, self.BOT).outline(self.S)
        return union([self.stem(x), a1, a2])

    def a(self, x):
        rb = 51.5 - self.C                     # cincin luar 51,5: overshoot 1,5 di atas dan bawah
        ring = diff(circle(x - rb, -50, rb + self.C), circle(x - rb, -50, rb - self.C))
        return union([ring, self.stem(x)]), rb

    def word(self):
        ri, right, ball = self.ri(0)
        xt = right + 14 + 33
        t = self.t(xt)
        xm = xt + 39 + 18 + self.C
        m = self.m(xm)
        rb = 51.5 - self.C
        xa = xm + 2 * self.U + self.C + 16 + 2 * rb + self.C
        a, _ = self.a(xa)
        return union([ri, t, m, a]), ball


# ---------------------------------------------------------------- keluaran SVG
def fmt(v):
    s = ("%.2f" % v).rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def d_of(path, max_err=0.06):
    """Tulis path sebagai d SVG; segmen kuadrat berurutan dipasang ulang menjadi kurva kubik."""
    out, quads, cur = [], [], None

    def pts_str(points):
        return " ".join(f"{fmt(p[0])} {fmt(p[1])}" for p in points)

    def flush():
        nonlocal quads
        if quads:
            for c in quadratic_to_curves(quads, max_err, all_cubic=True):
                out.append("C" + pts_str(c[1:]))
            quads = []

    for verb, pts in path.segments:
        if verb == "qCurveTo":
            quads.append([cur, *pts])
            cur = pts[-1]
            continue
        flush()
        if verb == "moveTo":
            cur = pts[0]
            out.append("M" + pts_str([cur]))
        elif verb == "lineTo":
            cur = pts[0]
            out.append("L" + pts_str([cur]))
        elif verb == "curveTo":
            cur = pts[-1]
            out.append("C" + pts_str(pts))
        elif verb == "closePath":
            out.append("Z")
    flush()
    return "".join(out)


def svg(w, h, layers, title, bg=None, rx=0):
    body = []
    if bg:
        corner = f' rx="{fmt(rx)}"' if rx else ""
        body.append(f'<rect width="{fmt(w)}" height="{fmt(h)}"{corner} fill="{bg}"/>')
    for path, fill in layers:
        body.append(f'<path fill="{fill}" d="{d_of(path)}"/>')
    size = f'viewBox="0 0 {fmt(w)} {fmt(h)}" width="{fmt(w)}" height="{fmt(h)}"'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" {size} role="img" aria-labelledby="title">'
            f'<title id="title">{title}</title>' + "".join(body) + "</svg>\n")


# ---------------------------------------------------------------- semua versi
def build(out):
    os.makedirs(out, exist_ok=True)
    g = Glyphs()                                   # versi utama (gelap di atas terang)
    gr = Glyphs(stem=28, ball=19, gap=22)          # versi terang di atas gelap, ~7 % lebih tipis
    gs = Glyphs(stem=36, ball=24, gap=26, ri=80)   # potongan kecil untuk 16–24 px

    pad = 40                                       # = diameter bola: ruang kosong minimum
    def word_file(name, gl, ink, ball_ink, title, bg=None):
        w, (bx, by) = gl.word()
        x0, y0, x1, y1 = w.bounds
        W, H = math.ceil(x1 - x0 + 2 * pad), math.ceil(y1 - y0 + 2 * pad)
        dx, dy = (W - (x1 - x0)) / 2 - x0, (H - (y1 - y0)) / 2 - y0
        if ball_ink != ink:                       # bola dipotong dari kata supaya tepinya tidak berbayang
            dot = circle(bx, by, gl.ball)
            layers = [(moved(diff(w, dot), 1, dx, dy), ink), (moved(dot, 1, dx, dy), ball_ink)]
        else:
            layers = [(moved(w, 1, dx, dy), ink)]
        open(os.path.join(out, name), "w").write(svg(W, H, layers, title, bg))
        return W, H

    def symbol_layers(gl, ink, ball_ink, size, cx, cy):
        p, _, (bx, by) = gl.ri(0)
        x0, y0, x1, y1 = p.bounds
        s = size / (y1 - y0)
        dx, dy = cx - (x0 + x1) / 2 * s, cy - (y0 + y1) / 2 * s
        if ball_ink != ink:
            dot = circle(bx, by, gl.ball)
            return [(moved(diff(p, dot), s, dx, dy), ink), (moved(dot, s, dx, dy), ball_ink)]
        return [(moved(p, s, dx, dy), ink)]

    # kata (logo utama, mendatar)
    word_file("ritma-logo.svg", g, ARANG, ARANG, "Logo Ritma")
    word_file("ritma-logo-gelap.svg", gr, KREM, LIME, "Logo Ritma untuk latar gelap")
    word_file("ritma-logo-hitam.svg", g, HITAM, HITAM, "Logo Ritma satu warna hitam")
    word_file("ritma-logo-putih.svg", gr, PUTIH, PUTIH, "Logo Ritma satu warna putih")

    # simbol "ri" (kanvas 256, tinggi tanda 200, pusat optis sedikit di atas tengah)
    for name, gl, ink, ball_ink, title in [
        ("ritma-simbol.svg", g, ARANG, ARANG, "Simbol Ritma"),
        ("ritma-simbol-gelap.svg", gr, KREM, LIME, "Simbol Ritma untuk latar gelap"),
        ("ritma-simbol-hitam.svg", g, HITAM, HITAM, "Simbol Ritma satu warna hitam"),
        ("ritma-simbol-putih.svg", gr, PUTIH, PUTIH, "Simbol Ritma satu warna putih"),
        ("ritma-simbol-kecil.svg", gs, ARANG, ARANG, "Simbol Ritma untuk 16-24 px"),
    ]:
        open(os.path.join(out, name), "w").write(svg(256, 256, symbol_layers(gl, ink, ball_ink, 200, 128, 126), title))

    # ikon aplikasi: ubin arang, simbol krem, bola lime; tinggi tanda 60 % ubin
    for name, gl, size in [("ritma-ikon-aplikasi.svg", gr, 150), ("ritma-ikon-kecil.svg", gs, 168)]:
        open(os.path.join(out, name), "w").write(
            svg(256, 256, symbol_layers(gl, KREM, LIME, size, 128, 125), "Ikon aplikasi Ritma", bg=ARANG, rx=58))
    # ikon penuh (apple-touch-icon; iOS membulatkan sudutnya sendiri)
    open(os.path.join(out, "ritma-ikon-penuh.svg"), "w").write(
        svg(256, 256, symbol_layers(gr, KREM, LIME, 150, 128, 125), "Ikon aplikasi Ritma (penuh)", bg=ARANG))
    # ikon maskable: latar penuh, tanda di dalam zona aman 80 %
    open(os.path.join(out, "ritma-ikon-maskable.svg"), "w").write(
        svg(256, 256, symbol_layers(gr, KREM, LIME, 128, 128, 126), "Ikon aplikasi Ritma (maskable)", bg=ARANG))

    # bertumpuk: ubin ikon di atas kata (layar Masuk, splash, media sosial)
    w, (bx, by) = g.word()
    wr, (bxr, byr) = gr.word()
    x0, y0, x1, y1 = w.bounds
    ww, wh = x1 - x0, y1 - y0
    tile = 176
    W = math.ceil(max(ww, tile) + 2 * pad)
    gap = 40
    H = math.ceil(pad + tile + gap + wh + pad)
    tx = (W - tile) / 2
    for name, ink, word_g, wpath, ball, tile_bg, tile_ink, tile_ball, title in [
        ("ritma-bertumpuk.svg", ARANG, g, w, (bx, by), ARANG, KREM, LIME, "Logo Ritma bertumpuk"),
        ("ritma-bertumpuk-gelap.svg", KREM, gr, wr, (bxr, byr), LIME, ARANG, ARANG,
         "Logo Ritma bertumpuk untuk latar gelap"),
    ]:
        tl = moved(rrect(0, 0, tile, tile, 40), 1, tx, pad)
        tile_g = gr if tile_bg == ARANG else g
        sym = symbol_layers(tile_g, tile_ink, tile_ball, tile * 0.6, tx + tile / 2, pad + tile / 2 - 1)
        dx, dy = (W - ww) / 2 - x0, pad + tile + gap - y0
        layers = [(tl, tile_bg)] + sym
        if ink == KREM:
            dot = circle(ball[0], ball[1], word_g.ball)
            layers += [(moved(diff(wpath, dot), 1, dx, dy), ink), (moved(dot, 1, dx, dy), LIME)]
        else:
            layers.append((moved(wpath, 1, dx, dy), ink))
        open(os.path.join(out, name), "w").write(svg(W, H, layers, title))
    print("logo ->", out)


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "logo"))
