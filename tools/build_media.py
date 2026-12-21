"""Scan intro_pic/, flow_pic/ and projects/<name>/, write web-sized images to media/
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

from PIL import Image, ImageChops, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
INTRO_DIR = ROOT / "intro_pic"
FLOW_DIR = ROOT / "flow_pic"          # pictures that flow down the left of the home page
PROJECTS_DIR = ROOT / "projects"
MEDIA_DIR = ROOT / "media"
OUT_JS = ROOT / "projects-data.js"
ROTATIONS_JSON = ROOT / "tools" / "rotations.json"   # manual fixes for sideways pixels


def load_rotations():
    """{path inside projects/ or intro_pic/: clockwise degrees}."""
    if not ROTATIONS_JSON.exists():
        return {}
    raw = json.loads(ROTATIONS_JSON.read_text(encoding="utf-8"))
    return {k: int(v) % 360 for k, v in raw.items() if not k.startswith("_")}


ROTATIONS = load_rotations()

# optional page order per project folder: {"FOLDER": ["first.jpg", "second.jpg", ...]};
# files not listed follow in the usual order (used for the magazine projects)
ORDER_JSON = ROOT / "tools" / "order.json"
ORDER = json.loads(ORDER_JSON.read_text(encoding="utf-8")) if ORDER_JSON.exists() else {}
# exact quarter turns, no resampling (PIL's ROTATE_90 is counter-clockwise)
TURN = {90: Image.ROTATE_270, 180: Image.ROTATE_180, 270: Image.ROTATE_90}


def rotation_for(src: Path) -> int:
    for base in (PROJECTS_DIR, INTRO_DIR):
        try:
            return ROTATIONS.get(src.relative_to(base).as_posix(), 0)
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
    listed = {n: i for i, n in enumerate(ORDER.get(folder.name, []))}
    order = lambda p: (listed.get(p.name, len(listed)), p.stem.lower() != "cover", natural_key(p.name))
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


def export(src: Path, dest_dir: Path, stem: str, written: set):
    """Write the sm/lg WebP versions of src; return the image record or None."""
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


def main():
    written = set()
    data = {"intro": None, "flow": [], "projects": []}

    if INTRO_DIR.is_dir():
        imgs = list_images(INTRO_DIR)
        if imgs:
            data["intro"] = export(imgs[0], MEDIA_DIR / "intro", slugify(imgs[0].stem), written)

    if FLOW_DIR.is_dir():
        for i, f in enumerate(list_images(FLOW_DIR), 1):
            rec = export(f, MEDIA_DIR / "flow", f"{i:03d}-{slugify(f.stem)}", written)
            if rec:
                data["flow"].append(rec)

    if PROJECTS_DIR.is_dir():
        folders = sorted((d for d in PROJECTS_DIR.iterdir() if d.is_dir()), key=lambda d: natural_key(d.name))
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
            data["projects"].append({"id": slug, "title": pretty_name(folder.name), "cover": cover, "images": images})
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
    print(f"\nWrote {OUT_JS.name}: {len(data['projects'])} projects, intro {'yes' if data['intro'] else 'no'}, {len(data['flow'])} flow pictures")


if __name__ == "__main__":
    sys.exit(main())
