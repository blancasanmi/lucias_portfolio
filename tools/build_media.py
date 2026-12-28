"""Scan intro_pic/ (and its random portfolio/) and projects/<name>/, write web-sized images to media/
and the data file projects-data.js that script.js reads.

Run from anywhere:  python tools/build_media.py
Re-run whenever images are added, removed or renamed. Unchanged images are skipped.
Requires Pillow (python -m pip install pillow).
"""

import hashlib
import json
import re
import shutil
import sys
import unicodedata
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
INTRO_DIR = ROOT / "intro_pic"
SLIDES_DIR = INTRO_DIR / "random portfolio"   # the left half of the home page, one per second
PROJECTS_DIR = ROOT / "projects"
ABOUT_DIR = PROJECTS_DIR / "about"    # the pieces of the About page (placed by tools/about.json)
MEDIA_DIR = ROOT / "media"
OUT_JS = ROOT / "projects-data.js"
ROTATIONS_JSON = ROOT / "tools" / "rotations.json"   # manual fixes for sideways pixels
PAGES_JSON = ROOT / "tools" / "pages.json"           # projects with their own page: composition + catalogue
ABOUT_JSON = ROOT / "tools" / "about.json"           # About page: which piece goes where
ABOUT_LINE_JSON = ROOT / "tools" / "about-line.json" # About page: the red line (tools/about_line.py)
INK = (167, 0, 24)                                   # the red of her drawings
PROJECTS_JSON = ROOT / "tools" / "projects.json"     # order of the projects in the index


def key(name: str) -> str:
    """Names in the json files match folders/files whatever their case or accent encoding."""
    return unicodedata.normalize("NFC", name).casefold()


def load_rotations():
    """{path inside projects/ or intro_pic/: clockwise degrees}."""
    if not ROTATIONS_JSON.exists():
        return {}
    raw = json.loads(ROTATIONS_JSON.read_text(encoding="utf-8"))
    return {key(k): int(v) % 360 for k, v in raw.items() if not k.startswith("_")}


ROTATIONS = load_rotations()

# optional page order per project folder: {"FOLDER": ["first.jpg", "second.jpg", ...]};
# files not listed follow in the usual order (used for the magazine projects)
ORDER_JSON = ROOT / "tools" / "order.json"
ORDER = {key(k): v for k, v in json.loads(ORDER_JSON.read_text(encoding="utf-8")).items()} if ORDER_JSON.exists() else {}
# order of the projects in the index: a list of folder names; folders not listed follow
PROJECT_ORDER = [key(n) for n in json.loads(PROJECTS_JSON.read_text(encoding="utf-8")).get("order", [])] if PROJECTS_JSON.exists() else []
PAGES = {key(k): v for k, v in json.loads(PAGES_JSON.read_text(encoding="utf-8")).items() if not k.startswith("_")} if PAGES_JSON.exists() else {}
# exact quarter turns, no resampling (PIL's ROTATE_90 is counter-clockwise)
TURN = {90: Image.ROTATE_270, 180: Image.ROTATE_180, 270: Image.ROTATE_90}


def rotation_for(src: Path) -> int:
    for base in (PROJECTS_DIR, INTRO_DIR):
        try:
            return ROTATIONS.get(key(src.relative_to(base).as_posix()), 0)
        except ValueError:
            continue
    return 0

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".tif", ".tiff", ".bmp"}
SIZES = {"sm": 640, "lg": 1600}   # longest edge in px
QUALITY = 82


def natural_key(name: str):
    """IMG_2 sorts before IMG_10; case-insensitive."""
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", name)]


def slugify(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-") or "img"


def pretty_name(folder: str) -> str:
    """'SOME_FRIENDS-clouds' -> 'Some Friends Clouds'."""
    words = re.sub(r"[_\-]+", " ", folder).split()
    return " ".join(w[:1].upper() + w[1:].lower() for w in words)


def list_images(folder: Path):
    """Image files sorted naturally, skipping empty files and exact duplicates.
    A file named COVER (any case, any extension) always comes first: it is the card cover."""
    seen, out = set(), []
    listed = {key(n): i for i, n in enumerate(ORDER.get(key(folder.name), []))}
    order = lambda p: (listed.get(key(p.name), len(listed)), p.stem.lower() != "cover", natural_key(p.name))
    for f in sorted(folder.iterdir(), key=order):
        if not f.is_file() or f.suffix.lower() not in IMAGE_EXT:
            continue
        if f.stat().st_size == 0:
            print(f"  skip (empty file): {f.relative_to(ROOT)}")
            continue
        digest = hashlib.sha1(f.read_bytes()).hexdigest()
        if digest in seen:
            print(f"  skip (duplicate):  {f.relative_to(ROOT)}")
            continue
        seen.add(digest)
        out.append(f)
    return out


def focus_point(path: Path):
    """Where the detail is (a person, an object...) as fractions [x, y]: the centre of
    mass of the picture's edges, pulled a little towards the middle. The home slideshow
    crops each picture to fill its half of the screen around this point."""
    with Image.open(path) as im:
        g = im.convert("L")
        g.thumbnail((160, 160))
        e = g.filter(ImageFilter.FIND_EDGES).filter(ImageFilter.GaussianBlur(3))
        w, h = e.size
        px = e.load()
        tot = sx = sy = 0.0
        for y in range(1, h - 1):            # skip the border row/column (FIND_EDGES artefacts)
            for x in range(1, w - 1):
                v = px[x, y] ** 2            # squared: strong detail counts much more than noise
                tot += v
                sx += v * x
                sy += v * y
    if not tot:
        return [0.5, 0.5]
    pull = lambda c: round(0.5 + (c - 0.5) * 0.8, 3)
    return [pull(sx / tot / (w - 1)), pull(sy / tot / (h - 1))]


def content_box(path: Path):
    """Where the object sits in a product shot: bounding box of everything that
    differs from the background (the border colour), as fractions [x0, y0, x1, y1]
    with a small margin. The magazine view zooms to it."""
    with Image.open(path) as im:
        im = im.convert("RGB")
        w, h = im.size
        bg = im.resize((1, 1), box=(0, 0, w, max(1, h // 40))).getpixel((0, 0))   # top strip colour
        diff = ImageChops.difference(im, Image.new("RGB", im.size, bg)).convert("L")
        mask = diff.point(lambda v: 255 if v > 22 else 0).filter(ImageFilter.MedianFilter(5))
        box = mask.getbbox()
    if not box:
        return [0, 0, 1, 1]
    m = 0.015
    x0, y0, x1, y1 = box[0] / w - m, box[1] / h - m, box[2] / w + m, box[3] / h + m
    return [round(max(0, x0), 4), round(max(0, y0), 4), round(min(1, x1), 4), round(min(1, y1), 4)]


def trim_dark_border(im):
    """Cut off a black frame printed around a photo (film-scan look). Per side, the
    frame ends at the last line, within the outer 5%, darker than half the line at 6%
    in; a few px more go too, for the soft edge."""
    g = im.convert("L")
    w, h = g.size
    rows = [v / w for v in (sum(g.crop((0, y, w, y + 1)).getdata()) for y in range(h))]
    cols = [v / h for v in (sum(g.crop((x, 0, x + 1, h)).getdata()) for x in range(w))]

    def edge(lines):
        n = len(lines)
        ref = lines[int(n * 0.06)]
        last = -1
        for i in range(int(n * 0.05)):
            if lines[i] < ref * 0.5:
                last = i
        return last + 1 + 4 if last >= 0 else 0

    top, bottom = edge(rows), edge(rows[::-1])
    left, right = edge(cols), edge(cols[::-1])
    return im.crop((left, top, w - right, h - bottom))


def export(src: Path, dest_dir: Path, stem: str, written: set, trim=False):
    """Write the sm/lg WebP versions of src; return the image record or None.
    trim: cut off a black frame around the photo (intro pictures)."""
    outs = {k: dest_dir / f"{stem}-{k}.webp" for k in SIZES}
    for p in outs.values():
        written.add(p)

    turn = rotation_for(src)
    try:
        # rebuild when the source changed, or when its entry in rotations.json may have
        newest_input = src.stat().st_mtime
        if ROTATIONS_JSON.exists():
            newest_input = max(newest_input, ROTATIONS_JSON.stat().st_mtime)
        fresh = all(p.exists() and p.stat().st_mtime >= newest_input for p in outs.values())
        if fresh:
            with Image.open(outs["lg"]) as im:
                lg_size = im.size
            with Image.open(outs["sm"]) as im:
                sm_size = im.size
        else:
            with Image.open(src) as im:
                im = ImageOps.exif_transpose(im)   # phone photos: apply the EXIF rotation flag
                if turn in TURN:
                    im = im.transpose(TURN[turn])  # pixels stored sideways: manual fix
                if trim:
                    im = trim_dark_border(im)
                im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
                dest_dir.mkdir(parents=True, exist_ok=True)
                sizes = {}
                for key, edge in SIZES.items():
                    copy = im.copy()
                    copy.thumbnail((edge, edge), Image.LANCZOS)
                    copy.save(outs[key], "WEBP", quality=QUALITY, method=6)
                    sizes[key] = copy.size
                sm_size, lg_size = sizes["sm"], sizes["lg"]
    except Exception as exc:   # unreadable / unsupported image
        print(f"  skip (cannot read): {src.relative_to(ROOT)} ({exc})")
        return None

    rel = lambda p: p.relative_to(ROOT).as_posix()
    return {
        "sm": rel(outs["sm"]), "smW": sm_size[0],
        "lg": rel(outs["lg"]), "lgW": lg_size[0],
        "w": lg_size[0], "h": lg_size[1],      # aspect ratio
        "box": content_box(outs["sm"]),        # where the object sits (magazine zoom)
        "source": rel(src),
    }


def export_about(written: set):
    """The About page (tools/about.json): its pieces as web images, plus the red line as vector
    paths (tools/about-line.json). A piece whose file is missing keeps its place, without images."""
    if not (ABOUT_JSON.exists() and ABOUT_LINE_JSON.exists()):
        return None
    conf = json.loads(ABOUT_JSON.read_text(encoding="utf-8"))
    line = json.loads(ABOUT_LINE_JSON.read_text(encoding="utf-8"))
    files = [f for f in ABOUT_DIR.iterdir() if f.suffix.lower() in IMAGE_EXT] if ABOUT_DIR.is_dir() else []
    sheet_w, sheet_h = conf["sheet"]
    rel = lambda p: p.relative_to(ROOT).as_posix()
    pieces = []
    for piece in conf["pieces"]:
        x, y, w, h = piece["box"]
        rec = {"id": piece["id"], "layer": piece["layer"], "ink": bool(piece.get("ink")),
               "x": x + piece["sheet"] * sheet_w, "y": y, "w": w, "h": h}
        pieces.append(rec)
        src = next((f for f in files if key(piece["file"]) in (key(f.name), key(f.stem))), None)
        if not src:
            print(f"  about: no file for '{piece['id']}' yet ({piece['file']}), left as an empty box")
            continue
        outs = {k: MEDIA_DIR / "about" / f"{piece['id']}-{k}.webp" for k in ("sm", "lg")}
        written.update(outs.values())
        newest = max(p.stat().st_mtime for p in (src, ABOUT_JSON, ABOUT_LINE_JSON))
        if not all(p.exists() and p.stat().st_mtime >= newest for p in outs.values()):
            with Image.open(src) as im:
                im = ImageOps.exif_transpose(im).convert("RGBA")
            if "crop" in piece:
                im = im.crop(piece["crop"])
            if piece.get("without_line"):      # the page draws the long line itself
                cx, cy = piece["crop"][:2]
                ImageDraw.Draw(im).line([(px - cx, py - cy) for px, py in line["cathedral"]],
                                        fill="white", width=10, joint="curve")
            if piece.get("ink"):               # red on white -> red on transparent
                alpha = im.getchannel("A")
                shade = ImageChops.invert(im.getchannel("G"))
                im = Image.new("RGBA", im.size, INK)
                im.putalpha(ImageChops.multiply(shade, alpha))
            elif im.getchannel("A").getextrema()[0] == 255:
                im = im.convert("RGB")
            outs["lg"].parent.mkdir(parents=True, exist_ok=True)
            for k, width in {"sm": w // 2, "lg": w}.items():   # the box at 1240 px tall sheets, x1 and x2
                width = min(width, im.width)
                im.resize((width, round(im.height * width / im.width)), Image.LANCZOS).save(
                    outs[k], "WEBP", quality=86, method=6)
        for k, p in outs.items():
            with Image.open(p) as im:
                rec[k], rec[k + "W"] = rel(p), im.width
    return {"w": sheet_w * 3, "h": sheet_h, "pieces": pieces, "line": {"width": line["width"], "paths": line["paths"]}}


def layout_page(conf, images):
    """A project with its own page (tools/pages.json). Returns its images in page order
    (composition, then catalogue: the order of the lightbox) and the layout, which points at
    them by number: board = pictures and texts with their boxes, tiles = the catalogue (frames: more than one = a burst)."""
    by_name = {key(Path(im["source"]).stem): im for im in images}
    ordered, items = [], []

    def take(name):
        im = by_name.pop(key(name), None)
        if im is None:
            print(f"  page: no picture called '{name}', left out")
            return None
        ordered.append(im)
        return len(ordered) - 1

    for it in conf["board"]["items"]:
        if "text" in it:
            items.append(it)
            continue
        i = take(it["file"])
        if i is not None:
            items.append({"i": i, **{k: it[k] for k in ("box", "crop") if k in it}})
    burst_of = {key(n): b for b in conf.get("bursts", []) for n in b}
    width, tiles, bottom = conf["board"]["size"][0], [], 0

    def add(name, box):
        nonlocal bottom
        frames = [i for i in (take(n) for n in burst_of.get(key(name), [name])) if i is not None]
        if frames:
            first = ordered[frames[0]]
            tiles.append({"frames": frames, "box": box})
            bottom = max(bottom, box[1] + round(box[2] * first["h"] / first["w"]))

    for it in conf.get("catalogue", []):
        add(it["file"], it["box"])
    row_y, n = bottom + 40, 0
    for name in list(by_name):                # pictures without a place yet: three per row at the end
        if name in by_name:                   # not used by an earlier burst
            if n and n % 3 == 0:
                row_y = bottom + 24
            add(name, [48 + n % 3 * 317, row_y, 293])
            n += 1
    return ordered, {"size": conf["board"]["size"], "items": items, "tiles": tiles, "tilesH": bottom}


def main():
    written = set()
    data = {"about": None, "introPics": [], "slides": [], "projects": []}

    # projects/about/ is not a project: the pieces of the (00) page
    data["about"] = export_about(written)

    if INTRO_DIR.is_dir():
        # the home picture loops through all of them (black frame trimmed off)
        for f in list_images(INTRO_DIR):
            rec = export(f, MEDIA_DIR / "intro", slugify(f.stem), written, trim=True)
            if rec:
                data["introPics"].append(rec)

    if SLIDES_DIR.is_dir():
        for f in list_images(SLIDES_DIR):
            rec = export(f, MEDIA_DIR / "home-slides", slugify(f.stem), written)
            if rec:
                rec["focus"] = focus_point(ROOT / rec["sm"])   # crop centre on the home
                data["slides"].append(rec)

    if PROJECTS_DIR.is_dir():
        rank = {n: i for i, n in enumerate(PROJECT_ORDER)}
        folders = sorted((d for d in PROJECTS_DIR.iterdir() if d.is_dir() and d != ABOUT_DIR),
                         key=lambda d: (rank.get(key(d.name), len(rank)), natural_key(d.name)))
        for folder in folders:
            slug = slugify(folder.name)
            print(f"{folder.name}")
            images = []
            for i, f in enumerate(list_images(folder), 1):
                rec = export(f, MEDIA_DIR / slug, f"{i:03d}-{slugify(f.stem)}", written)
                if rec:
                    images.append(rec)
            if not images:
                print("  no usable images, project left out")
                continue
            # card cover: the COVER file, wherever order.json puts it
            cover = next((i for i, im in enumerate(images) if Path(im["source"]).stem.lower() == "cover"), 0)
            project = {"id": slug, "title": pretty_name(folder.name), "cover": cover, "images": images}
            conf = PAGES.get(key(folder.name))
            if conf:
                cover_im = images[cover]
                project["images"], project["page"] = layout_page(conf, images)
                project["cover"] = project["images"].index(cover_im)
                project["heading"] = conf.get("heading")
            # optional explanatory text (text + pictures projects), UTF-8, a blank line starts a
            # new paragraph: text.es.txt / text.en.txt / text.ca.txt, and text.txt (or texto.txt)
            # for the languages without their own
            text = {}
            for lang, names in {"any": ("text.txt", "texto.txt"), "es": ("text.es.txt",),
                                "en": ("text.en.txt",), "ca": ("text.ca.txt",)}.items():
                f = next((folder / n for n in names if (folder / n).is_file()), None)
                paras = re.split(r"\n\s*\n", f.read_text(encoding="utf-8-sig")) if f else []
                paras = [" ".join(p.split()) for p in paras if p.strip()]
                if paras:
                    text[lang] = paras
            if text:
                project["text"] = text
            data["projects"].append(project)
            print(f"  {len(images)} images")

    # remove media files that no longer have a source
    if MEDIA_DIR.is_dir():
        for p in MEDIA_DIR.rglob("*.webp"):
            if p not in written:
                p.unlink()
        for d in sorted(MEDIA_DIR.rglob("*"), reverse=True):
            if d.is_dir() and not any(d.iterdir()):
                shutil.rmtree(d)

    OUT_JS.write_text(
        "/* Generated by tools/build_media.py — do not edit by hand. */\n"
        "window.PORTFOLIO = " + json.dumps(data, ensure_ascii=False, indent=1) + ";\n",
        encoding="utf-8",
    )
    print(f"\nWrote {OUT_JS.name}: {len(data['projects'])} projects, {len(data['introPics'])} intro pictures, {len(data['slides'])} home slides")


if __name__ == "__main__":
    sys.exit(main())
