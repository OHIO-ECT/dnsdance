"""Cut the favicon set out of the brand mark.

Run this when the ducky changes, not on every build. The output is committed,
so nothing at run time depends on Pillow and it stays out of requirements.txt.

  .venv/bin/pip install Pillow
  .venv/bin/python tools/icons.py
"""

import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
STATIC = os.path.join(ROOT, "static")
IMAGES = os.path.join(STATIC, "images")

SOURCE = os.path.join(IMAGES, "ducky-small-clear-network-dnsdance.png")

# 16 and 32 are the browser tab, 48 is Windows, 180 is the iOS home screen.
PNGS = [("favicon-16.png", 16), ("favicon-32.png", 32),
        ("apple-touch-icon.png", 180)]
ICO = [16, 32, 48]


def square(img):
    """Trim the transparent border, then pad back out to a square.

    The brand mark is 1376x1143 with a lot of empty space around the duck. A
    favicon is 16 pixels across, so every one of them has to be duck: trimming
    first and padding second keeps it centred without squashing it.
    """
    img = img.convert("RGBA")
    box = img.getbbox()
    if box:
        img = img.crop(box)
    side = max(img.size)
    out = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    out.paste(img, ((side - img.width) // 2, (side - img.height) // 2))
    return out


def main():
    if not os.path.exists(SOURCE):
        print("missing %s" % SOURCE)
        return 1
    src = square(Image.open(SOURCE))
    print("trimmed and squared to %dx%d" % src.size)

    for name, size in PNGS:
        path = os.path.join(IMAGES, name)
        src.resize((size, size), Image.LANCZOS).save(path, optimize=True)
        print("  %-22s %d bytes" % (name, os.path.getsize(path)))

    ico = os.path.join(STATIC, "favicon.ico")
    src.save(ico, format="ICO", sizes=[(s, s) for s in ICO])
    print("  %-22s %d bytes" % ("favicon.ico", os.path.getsize(ico)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
