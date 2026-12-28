"""One-off: turn the red line of the About drawings into vector paths, so the page can draw it
like a pen. Writes tools/about-line.json, which build_media.py copies into projects-data.js.

    python tools/about_line.py        (needs pillow and numpy)

The coordinates belong to this artwork: re-run only if her drawings change.
All of it is traced from her files in projects/about/. The cathedral line crosses the arches, so it is
followed as the best path through the ink, near GUIDE (rough points along it).
"""

import heapq
import json
import unicodedata
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "projects" / "about"
OUT = ROOT / "tools" / "about-line.json"
SW, SH = 3508, 2480
STEP = 26          # px between the points kept along the line
JOIN = 750         # the ends of neighbouring sheets are eased together over this width

GUIDE = [
    (0, 355), (42, 314), (88, 264), (145, 201), (200, 139), (268, 85), (337, 43), (433, 29), (496, 22),
    (549, 27), (582, 42), (605, 68), (671, 127), (756, 174), (839, 228), (888, 253), (928, 284), (970, 336),
    (1016, 399), (1081, 482), (1150, 565), (1191, 651), (1233, 721), (1301, 812), (1370, 902), (1454, 993),
    (1528, 1091), (1679, 1213), (1869, 1315), (2075, 1404), (2140, 1438), (2203, 1472), (2297, 1486),
    (2376, 1479), (2454, 1466), (2571, 1452), (2691, 1438), (2771, 1453), (2835, 1474), (2938, 1511),
    (3043, 1548), (3117, 1585), (3187, 1626), (3256, 1665), (3328, 1696), (3407, 1705), (3454, 1698), (3508, 1694)]


def ink(name):
    want = unicodedata.normalize("NFC", name)
    path = next(p for p in SRC.iterdir() if unicodedata.normalize("NFC", p.name) == want)
    return np.array(Image.open(path).convert("RGB"))[..., 1] < 170


def trace(mask, start):
    """Centre line of the stroke that begins nearest to start (x, y): flood it from there, and
    average the pixels that are equally far along."""
    ys, xs = np.nonzero(mask)
    i = np.argmin((xs - start[0]) ** 2 + (ys - start[1]) ** 2)
    first = (int(ys[i]), int(xs[i]))
    dist = {first: 0}
    q = deque([first])
    while q:
        y, x = q.popleft()
        for a in (-1, 0, 1):
            for b in (-1, 0, 1):
                p = (y + a, x + b)
                if p not in dist and 0 <= p[0] < mask.shape[0] and 0 <= p[1] < mask.shape[1] and mask[p]:
                    dist[p] = dist[(y, x)] + 1
                    q.append(p)
    bins = {}
    for (y, x), d in dist.items():
        bins.setdefault(d // STEP, []).append((x, y))
    pts = [np.mean(bins[k], axis=0) for k in sorted(bins)]
    end = max(dist, key=dist.get)
    return np.array([(first[1], first[0]), *pts[1:-1], (end[1], end[0])], float)


def follow(mask, guide, reach=45):
    """Centre line of a stroke that touches others: the cheapest way through the ink from one end
    of the guide to the other, never further than reach from it; the middle of the stroke is cheapest."""
    near = Image.new("1", mask.shape[::-1])
    ImageDraw.Draw(near).line([tuple(p) for p in guide], fill=1, width=reach * 2, joint="curve")
    mask = mask & np.array(near)
    depth = np.zeros(mask.shape, int)           # how deep inside the stroke each pixel is
    core = mask
    while core.any():
        depth += core
        p = np.pad(core, 1)
        core = core & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
    ys, xs = np.nonzero(mask)
    ends = []
    for x, y in (guide[0], guide[-1]):
        i = np.argmin((xs - x) ** 2 + (ys - y) ** 2)
        ends.append((int(ys[i]), int(xs[i])))
    cost, back, heap = {ends[0]: 0}, {}, [(0, ends[0])]
    while heap:
        c, at = heapq.heappop(heap)
        if at == ends[1]:
            break
        if c > cost[at]:
            continue
        for a in (-1, 0, 1):
            for b in (-1, 0, 1):
                p = (at[0] + a, at[1] + b)
                if (a or b) and 0 <= p[0] < mask.shape[0] and 0 <= p[1] < mask.shape[1] and mask[p]:
                    n = c + (a * a + b * b) ** 0.5 / min(depth[p], 5) ** 2
                    if n < cost.get(p, np.inf):
                        cost[p], back[p] = n, at
                        heapq.heappush(heap, (n, p))
    way = [ends[1]]
    while way[-1] != ends[0]:
        way.append(back[way[-1]])
    way = np.array(way[::-1], float)[:, ::-1]
    mids = [way[k:k + STEP].mean(axis=0) for k in range(STEP // 2, len(way) - STEP, STEP)]
    return np.array([way[0], *mids, way[-1]])


def path(p):
    """Smooth SVG path through the points (Catmull-Rom as cubic Béziers)."""
    q = np.vstack([p[0], p, p[-1]])
    out = [f"M{p[0][0]:.0f} {p[0][1]:.0f}"]
    for i in range(1, len(q) - 2):
        a, b = q[i] + (q[i + 1] - q[i - 1]) / 6, q[i + 1] - (q[i + 2] - q[i]) / 6
        out.append("C" + " ".join(f"{v:.0f}" for v in (*a, *b, *q[i + 1])))
    return "".join(out)


def join(left, right):
    """Two sheets whose lines meet at different heights: ease both to the middle."""
    x, gap = left[-1][0], right[0][1] - left[-1][1]
    ease = lambda t: (lambda c: c * c * (3 - 2 * c))(np.clip(t, 0, 1))
    left[:, 1] += gap / 2 * ease((left[:, 0] - x + JOIN) / JOIN)
    right[:, 1] -= gap / 2 * ease((x + JOIN - right[:, 0]) / JOIN)
    right[0] = left[-1]


def main():
    girl = trace(ink("Ilustración_sin_título (6).png"), (0, 440))
    land = ink("Ilustración_sin_título (7).png")
    out_ = trace(land, (0, 1640))             # leaves through the bottom of the sheet...
    in_ = trace(land, (2222, 0))              # ...and comes back in from the top
    cath = follow(ink("Ilustración_sin_título (4).png"), GUIDE)
    cath[0][0], cath[-1][0] = 0, SW
    raw = [[round(float(v), 1) for v in p] for p in cath]     # on its own sheet: wiped from the arches
    girl[-1][0] = SW
    in_[-1][0] = SW
    out_[-1][1], in_[0][1] = SH + 10, -10     # cut by the edge, no round end showing
    out_[:, 0] += SW
    in_[:, 0] += SW
    cath[:, 0] += 2 * SW
    girl[0][0] = -10
    cath[-1][0] += 10
    join(girl, out_)
    join(in_, cath)
    lines = [("over", girl), ("under", out_), ("over", in_), ("under", cath)]   # under / over the photos
    OUT.write_text(json.dumps({"_help": "Made by tools/about_line.py", "width": 9, "cathedral": raw,
                               "paths": [{"layer": l, "d": path(p)} for l, p in lines]}, indent=None), encoding="utf-8")
    print("\n".join(f"{l}: {len(p)} points, {p[0].round()} -> {p[-1].round()}" for l, p in lines))


if __name__ == "__main__":
    main()
