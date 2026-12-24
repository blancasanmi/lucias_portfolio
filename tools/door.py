"""One-off: turn the artist's door animation into the close button's strip of frames.

    python tools/door.py

assets/door-original.webp holds the 7 drawings of the artist's video (4 per second) side by side:
closed, opening (3 frames, the last is the widest), closing (2), closed.
At button size the hairlines would vanish, so the red strokes are thickened first.
The coordinates belong to THIS drawing."""

from pathlib import Path

from PIL import Image, ImageChops, ImageFilter

DIR = Path(__file__).resolve().parent.parent / "assets"
RED, TEAL = (166, 0, 22), (28, 154, 148)
FRAMES = 7
BOX = (176, 90, 1000, 1620)                     # the drawing, without its margins
PAPER = (194, 110, 980, 1620)                   # white inside the door frame, so it reads over photos
THICKEN = 15                                    # px added to each stroke (odd)
SIZE = (117, 216)                               # one frame of the strip

src = Image.open(DIR / "door-original.webp").convert("RGB")
w = src.width // FRAMES
strip = Image.new("RGBA", (SIZE[0] * FRAMES, SIZE[1]))
levels = [max(0, min(255, round((v - 30) * 255 / 170))) for v in range(256)]    # drops video noise

for k in range(FRAMES):
    r, g, _ = src.crop((k * w, 0, (k + 1) * w, src.height)).split()
    teal = ImageChops.subtract(g, r).point([min(255, v * 2) for v in range(256)])
    red = ImageChops.subtract(ImageChops.invert(g), teal).point(levels).filter(ImageFilter.MaxFilter(THICKEN))
    im = Image.new("RGBA", r.size, (255, 255, 255, 0))
    im.paste((255, 255, 255, 255), PAPER)
    im.alpha_composite(Image.merge("RGBA", [Image.new("L", r.size, c) for c in TEAL] + [teal]))
    im.alpha_composite(Image.merge("RGBA", [Image.new("L", r.size, c) for c in RED] + [red]))
    strip.paste(im.crop(BOX).resize(SIZE, Image.LANCZOS), (k * SIZE[0], 0))

strip.save(DIR / "door.webp", quality=88, method=6)
