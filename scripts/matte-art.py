"""Compose Cadenza's painted emblems: render + BiRefNet mask -> clean RGBA webp.

The renders are painted on pure white, so semi-transparent edge pixels carry white. Each edge pixel is
un-premultiplied against white (F = (C - (1 - a) * W) / a) so the emblems sit on black lacquer without a halo.

  python -I scripts/matte-art.py <raw dir> <out dir> [--pick name=seed ...] [--sheet sheet.png]

Writes <out>/<name>.webp (512 px) and <out>/manifest.json. Without --pick, the first seed found for each name
is used. --sheet writes a contact sheet of every seed on lacquer, for choosing.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

SIZE = 512
PAD = 0.06


def compose(render: Path, mask: Path) -> Image.Image:
    c = np.asarray(Image.open(render).convert('RGB'), dtype=np.float32) / 255.0
    m = Image.open(mask).convert('L')
    # Tighten the matte a touch and soften the very edge.
    m = m.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    a = np.asarray(m, dtype=np.float32) / 255.0
    a = np.clip((a - 0.04) / 0.92, 0.0, 1.0)
    a3 = a[..., None]
    f = np.where(a3 > 0.02, (c - (1.0 - a3)) / np.maximum(a3, 0.02), 0.0)
    f = np.clip(f, 0.0, 1.0)
    rgba = np.concatenate([f, a3], axis=2)
    img = Image.fromarray((rgba * 255.0 + 0.5).astype(np.uint8), 'RGBA')
    bbox = img.getchannel('A').point(lambda v: 255 if v > 10 else 0).getbbox()
    if bbox:
        img = img.crop(bbox)
    w, h = img.size
    side = int(max(w, h) * (1 + PAD * 2))
    canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    canvas.paste(img, ((side - w) // 2, (side - h) // 2))
    return canvas.resize((SIZE, SIZE), Image.LANCZOS)


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        print(__doc__)
        return 2
    raw, out = Path(argv[0]), Path(argv[1])
    picks: dict[str, str] = {}
    sheet: Path | None = None
    rest = argv[2:]
    i = 0
    while i < len(rest):
        if rest[i] == '--pick':
            i += 1
            while i < len(rest) and not rest[i].startswith('--'):
                k, v = rest[i].split('=')
                picks[k] = v
                i += 1
        elif rest[i] == '--sheet':
            sheet = Path(rest[i + 1])
            i += 2
        else:
            i += 1

    found: dict[str, list[str]] = {}
    for p in sorted(raw.glob('*.png')):
        mm = re.match(r'^(.*)-(\d+)\.png$', p.name)
        if mm and not p.name.endswith('-mask.png'):
            found.setdefault(mm.group(1), []).append(mm.group(2))

    out.mkdir(parents=True, exist_ok=True)
    composed: dict[tuple[str, str], Image.Image] = {}
    for name, seeds in found.items():
        for seed in seeds:
            composed[(name, seed)] = compose(raw / f'{name}-{seed}.png', raw / f'{name}-{seed}-mask.png')

    manifest = {}
    for name, seeds in found.items():
        seed = picks.get(name, seeds[0])
        img = composed[(name, seed)]
        img.save(out / f'{name}.webp', 'WEBP', quality=88, method=6)
        manifest[name] = {'src': f'{name}.webp', 'w': SIZE, 'h': SIZE, 'seed': int(seed)}
    (out / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    print(f'wrote {len(manifest)} emblems to {out}')

    if sheet:
        names = sorted(found)
        cols = max(len(s) for s in found.values())
        cell = 300
        W, H = cols * cell + 260, len(names) * cell
        bg = Image.new('RGB', (W, H), (11, 10, 10))
        d = ImageDraw.Draw(bg)
        try:
            font = ImageFont.truetype('DejaVuSans.ttf', 18)
        except OSError:
            font = ImageFont.load_default()
        for r, name in enumerate(names):
            d.text((14, r * cell + cell // 2 - 10), name, fill=(210, 166, 90), font=font)
            for c, seed in enumerate(found[name]):
                im = composed[(name, seed)].resize((cell - 30, cell - 30), Image.LANCZOS)
                x, y = 260 + c * cell + 15, r * cell + 15
                bg.paste(im, (x, y), im)
                d.text((x, y), seed, fill=(239, 230, 210), font=font)
        bg.save(sheet)
        print(f'sheet {sheet}')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
