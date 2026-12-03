#!/usr/bin/env python3
"""Fabrique les icônes de l'application bureau à partir de build/logo-06-source.png.

- Mac (build/icon.icns) : gabarit Apple, toile 1024 px transparente, plaque arrondie
  (« squircle », superellipse) de 824 px centrée, ombre portée légère.
- Windows (build/icon.ico), Linux (build/icon-linux.png) et fenêtre (electron/icon.png) :
  même plaque arrondie, avec une marge plus fine.
- electron/icon-mac.png : Dock en mode développement (le paquet utilise icon.icns).

Lancer : python3 scripts/make-icons.py  (Pillow requis)
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'build' / 'logo-06-source.png'
SS = 4  # suréchantillonnage pour des bords lisses


def squircle_mask(size: int, n: float = 5.0) -> Image.Image:
    """Masque superellipse |x|^n + |y|^n <= 1, proche des coins continus d'Apple."""
    big = size * SS
    m = Image.new('L', (big, big), 0)
    px = m.load()
    r = big / 2
    for y in range(big):
        dy = abs((y + 0.5 - r) / r) ** n
        if dy >= 1:
            continue
        dx = (1 - dy) ** (1 / n) * r
        x0, x1 = int(round(r - dx)), int(round(r + dx))
        for x in range(max(0, x0), min(big, x1)):
            px[x, y] = 255
    return m.resize((size, size), Image.LANCZOS)


def plate(size: int) -> Image.Image:
    src = Image.open(SRC).convert('RGBA').resize((size, size), Image.LANCZOS)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.paste(src, (0, 0), squircle_mask(size))
    return out


def compose(canvas: int, inner: int, shadow: bool) -> Image.Image:
    img = Image.new('RGBA', (canvas, canvas), (0, 0, 0, 0))
    off = (canvas - inner) // 2
    p = plate(inner)
    if shadow:
        a = p.getchannel('A').point(lambda v: v * 0.45)
        sh = Image.new('RGBA', (canvas, canvas), (0, 0, 0, 0))
        sh.paste(Image.new('RGBA', p.size, (0, 0, 0, 255)), (off, off + canvas // 80), a)
        sh = sh.filter(ImageFilter.GaussianBlur(canvas / 70))
        img = Image.alpha_composite(img, sh)
    img.alpha_composite(p, (off, off))
    return img


def main() -> None:
    mac = compose(1024, 824, shadow=True)
    mac.save(ROOT / 'build' / 'icon.icns')
    # utilisée par le Dock quand l'application tourne hors paquet (npm run desktop)
    mac.resize((512, 512), Image.LANCZOS).save(ROOT / 'electron' / 'icon-mac.png')
    other = compose(1024, 960, shadow=False)
    small = other.resize((512, 512), Image.LANCZOS)
    small.save(ROOT / 'build' / 'icon-linux.png')
    small.save(ROOT / 'electron' / 'icon.png')  # icône de fenêtre Windows et Linux
    other.save(ROOT / 'build' / 'icon.ico',
               sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])


if __name__ == '__main__':
    main()
