"""Saydam kesimi site biçimine getirir: ortalar, kadrajın %88'ini doldurur, public/img/p/{id}.webp (1000) ve {id}-s.webp (400) yazar.

  python bitir.py de-aroma-rood [gopro-hero9--2 ...]      girdi: IS/{id}/kesim.png  (ikinci açı: IS/{id}/kesim--2.png)
  python bitir.py --deneme de-aroma-rood                  siteye yazmaz, IS/{id}/onizleme.jpg üretir"""
import json, sys
import numpy as np
from PIL import Image, ImageFilter
from ortak import IS, URUN, ZEMIN

DOLULUK = .88


def kutu(im, esik=12):
    return im.getchannel('A').point(lambda v: 255 * (v > esik)).getbbox()


def olc(im, r):
    """Önceden çarpılmış alfa ile ölçekler, kenarda koyu veya açık çizgi oluşmaz."""
    a = np.asarray(im).astype(np.float32) / 255; al = a[..., 3:]; w, h = max(1, round(im.width * r)), max(1, round(im.height * r))
    k = [np.asarray(Image.fromarray(x).resize((w, h), Image.LANCZOS)) for x in np.moveaxis(np.concatenate([a[..., :3] * al, al], 2), 2, 0)]
    A = np.clip(k[3], 0, 1); c = np.stack([np.where(A > 1e-3, x / np.maximum(A, 1e-3), 0) for x in k[:3]], 2)
    return Image.fromarray((np.dstack([np.clip(c, 0, 1), A]) * 255 + .5).astype('uint8'))


def kare(im, boy, keskin=0):
    im = im.crop(kutu(im)); r = boy * DOLULUK / max(im.size); t = olc(im, r)
    if keskin:
        a = t.getchannel('A'); t = t.convert('RGB').filter(ImageFilter.UnsharpMask(.8, keskin, 2)).convert('RGBA'); t.putalpha(a)
    c = Image.new('RGBA', (boy, boy), (0, 0, 0, 0)); c.paste(t, ((boy - t.width) // 2, (boy - t.height) // 2)); return c, r


def yaz(ad, deneme=False, keskin=35):
    id, _, no = ad.partition('--'); im = Image.open(IS / id / f"kesim{'--' + no if no else ''}.png").convert('RGBA')
    b, r = kare(im, 1000, keskin); k, _ = kare(im, 400, keskin + 15)
    z = Image.new('RGBA', (1420, 1000), ZEMIN + (255,)); z.alpha_composite(b); z.alpha_composite(k, (1010, 300)); z.convert('RGB').save(IS / id / f"onizleme{'--' + no if no else ''}.jpg", quality=92)
    if not deneme:
        b.save(URUN / f'{ad}.webp', quality=88, method=6); k.save(URUN / f'{ad}-s.webp', quality=86, method=6)
    print(ad, 'kaynak', im.crop(kutu(im)).size, f'ölçek x{r:.2f}' + ('  UYARI: 1,3 katından fazla büyütüldü' if r > 1.3 else ''), '' if deneme else 'yazıldı')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8'); a = [x for x in sys.argv[1:] if not x.startswith('--') or x[2:3].isdigit()]
    for x in a: yaz(x, '--deneme' in sys.argv)
