"""One-off: recompose the artist's About collage (projects/about/about.png, 2360x1640, flat
on white) into a tall version for phones, where the wide one would be unreadable.

    python tools/about_phone.py   ->   projects/about/about-phone.png

Uses only her pieces (two taped photos, the embroidered linen) and redraws the red outline
around the new shape. The coordinates belong to THIS artwork: if about.png changes, redo them,
or simply put another about-phone.png in the folder. Then run tools/build_media.py."""

from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

DIR = Path(__file__).resolve().parent.parent / "projects" / "about"
SRC = Image.open(DIR / "about.png").convert("RGB")
W, H = SRC.size
RED = (150, 26, 32)
SS = 4


def poly(points, size=(W, H)):
    """Antialiased polygon mask."""
    x0, y0 = int(min(p[0] for p in points)) - 2, int(min(p[1] for p in points)) - 2
    x1, y1 = int(max(p[0] for p in points)) + 3, int(max(p[1] for p in points)) + 3
    big = Image.new("L", ((x1 - x0) * SS, (y1 - y0) * SS), 0)
    ImageDraw.Draw(big).polygon([((x - x0) * SS, (y - y0) * SS) for x, y in points], fill=255)
    m = Image.new("L", size, 0)
    m.paste(big.resize((x1 - x0, y1 - y0), Image.LANCZOS), (x0, y0))
    return m


r, g, b = SRC.split()
# not white = something is there (soft, so frayed threads keep their edges)
KEY = ImageChops.invert(ImageChops.darker(ImageChops.darker(r, g), b)).point(lambda v: max(0, min(255, (v - 3) * 14)))
# the drawn outline (the embroidery is red too, but lies inside TEXT)
LINE = ImageChops.subtract(r, g).point(lambda v: 255 if v > 45 else 0).filter(ImageFilter.MaxFilter(9))


def cut(mask, scale):
    box = mask.getbbox()
    piece = SRC.crop(box).convert("RGBA")
    piece.putalpha(mask.crop(box))
    return piece.resize((round(piece.width * scale), round(piece.height * scale)), Image.LANCZOS), box


def taped_photo(corners, tape, scale):
    t = ImageChops.multiply(KEY, poly([(x * 1.0274, y * 1.0274) for x, y in tape]))
    return cut(ImageChops.lighter(poly(corners), t), scale)


# photo 1: its right side is hidden by the linen, so only the clean 59% is kept
F = 0.59
photo1, _ = taped_photo([(318, 184), (318 + 440 * F, 184 + 48 * F), (259 + 440 * F, 720 + 48 * F), (259, 720)],
                        [(454, 141), (551, 141), (562, 182), (553, 202), (513, 251), (474, 249), (460, 200), (461, 165)], 1.9)
photo2, _ = taped_photo([(1871, 922), (2236, 901), (2262, 1372), (1897, 1393)], [(1927, 844), (2022, 821), (2043, 857), (2033, 882), (2006, 941), (1964, 941), (1946, 895)], 1.4)

# linen: everything between the photos, without the outline
area = Image.new("L", (W, H), 0)
d = ImageDraw.Draw(area)
d.rectangle((560, 330, 2015, 1300), fill=255)
d.rectangle((0, 0, 623, 768), fill=0)                  # photo 1
d.rectangle((0, 0, 762, 416), fill=0)
d.rectangle((1866, 896, W, H), fill=0)                 # photo 2
d.rectangle((1976, 838, W, H), fill=0)                 # and its tape
line = LINE.copy()
ImageDraw.Draw(line).rectangle((700, 440, 1862, 1225), fill=0)      # TEXT: keep the embroidery
mask = ImageChops.multiply(ImageChops.multiply(KEY, area), ImageChops.invert(line))
linen = SRC.convert("RGBA")
linen.putalpha(mask)
# the corner photo 2 covered: the right edge just above it, repeated lower down
DY = 240
patch = linen.crop((1836, 640, 2015, 894))
fade = Image.new("L", patch.size, 255)
for x in range(30):
    ImageDraw.Draw(fade).line((x, 0, x, patch.height), fill=round(255 * x / 30))
for y in range(26):
    row = Image.new("L", (patch.width, 1), round(255 * y / 26))
    fade.paste(ImageChops.darker(fade.crop((0, y, patch.width, y + 1)), row), (0, y))
under = linen.copy()
soft = patch.copy()
soft.putalpha(ImageChops.multiply(patch.getchannel("A"), fade))
under.alpha_composite(soft, (1836, 640 + DY))
linen = under

# compose
X, Y = 490, -640                                       # canvas origin in artwork coordinates
out = Image.new("RGBA", (1600, 2560), (255, 255, 255, 255))
at = lambda x, y: (x - X, y - Y)


def outline(points, width=6, radius=16):
    """Closed hand-drawn-looking line: straight strokes, softened corners."""
    path, n = [], len(points)
    for i, p in enumerate(points):
        a, c = points[i - 1], points[(i + 1) % n]

        def toward(q):
            L = ((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2) ** 0.5
            k = min(radius / L, 0.5)
            return p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k
        s, e = toward(a), toward(c)
        for t in range(9):
            t /= 8
            path.append(tuple((1 - t) ** 2 * s[k] + 2 * t * (1 - t) * p[k] + t * t * e[k] for k in (0, 1)))
    big = Image.new("L", (out.width * 2, out.height * 2), 0)
    q = [((x - X) * 2, (y - Y) * 2) for x, y in path]
    dr = ImageDraw.Draw(big)
    dr.line(q + q[:2], fill=255, width=width * 2, joint="curve")
    for x, y in q:
        dr.ellipse((x - width, y - width, x + width, y + width), fill=255)
    out.paste(RED, (0, 0), big.resize(out.size, Image.LANCZOS))


outline([(632, -540), (946, -508), (962, -604), (1256, -590), (1268, -300), (1246, 20), (1232, 322),
         (1600, 312), (1985, 296), (1992, 372), (2062, 410), (2044, 700), (2020, 960), (2064, 1010),
         (2078, 1500), (2070, 1858), (1760, 1884), (1470, 1880), (1452, 1560), (1436, 1300),
         (1050, 1282), (540, 1306), (566, 1150), (506, 990), (584, 800), (560, 560), (522, 420), (560, 40), (596, -300)])
out.alpha_composite(photo1, at(600, -545))
out.alpha_composite(linen.crop((X, 0, W, H)), (0, -Y))
out.alpha_composite(photo2, at(1500, 1034))
out.convert("RGB").save(DIR / "about-phone.png")
print("about-phone.png", out.size, "photo1", photo1.size, "photo2", photo2.size)
