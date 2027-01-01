"""Göz ve ölçü kontrolü.

  python kontrol.py izgara gotan-mie [--kaynak ham0.img] [--alan x0,y0,x1,y1]   ham fotoğrafa koordinat ızgarası çizer (tarifteki noktaları okumak için)
  python kontrol.py cizim switch-lite                                         tarifteki çokgeni veya etiket köşelerini fotoğrafın üstünde gösterir
  python kontrol.py bak nutella tonys ...                                      sitedeki görselleri #f2f2f4 zeminde 1000 ve 400 pikselde, bir de mor zeminde gösterir
                                                                              (mor zemin, açık zeminde görünmeyen delik ve hâleyi ele verir)
  python kontrol.py site                                                       bütün görsellerin ölçü, kadraj, saydamlık, kayıt denetimi

Resimler IS/kontrol/ altına yazılır, açıp bak."""
import argparse, json, sys
import numpy as np
from PIL import Image, ImageDraw, ImageOps
from kayit import oku as kayitlar
from ortak import BURASI, IS, URUN, VITRIN, ZEMIN, ham_yolu

CIK = IS / 'kontrol'; TAM = {'week-': (1200, 1200), 'deals': (1100, 800), 'gaming': (1100, 800)}


def izgara(id, kaynak, alan, sekil=()):
    im = ImageOps.exif_transpose(Image.open(ham_yolu(id.split('--')[0], kaynak, id))).convert('RGB'); x0, y0, x1, y1 = alan or (0, 0, *im.size); im = im.crop((x0, y0, x1, y1)); r = 1500 / max(im.size); im = im.resize((round(im.width * r), round(im.height * r)), Image.LANCZOS); d = ImageDraw.Draw(im)
    adim = next(a for a in (5, 10, 20, 50, 100, 200, 500, 1000) if a * r >= 48)
    for v in range(-(-x0 // adim) * adim, x1, adim): x = (v - x0) * r; d.line((x, 0, x, im.height), fill=(0, 220, 220)); d.text((x + 2, 1), str(v), fill='white', stroke_width=2, stroke_fill='black')
    for v in range(-(-y0 // adim) * adim, y1, adim): y = (v - y0) * r; d.line((0, y, im.width, y), fill=(230, 230, 0)); d.text((1, y + 1), str(v), fill='white', stroke_width=2, stroke_fill='black')
    for s in sekil:
        q = [((x - x0) * r, (y - y0) * r) for x, y in s]; d.line(q + q[:1], fill=(255, 0, 255), width=2)
        for n, (x, y) in enumerate(q): d.ellipse((x - 4, y - 4, x + 4, y + 4), outline='yellow', width=2); d.text((x + 6, y - 6), str(n), fill='yellow', stroke_width=2, stroke_fill='black')
    f = CIK / f'izgara-{id}.jpg'; im.save(f, quality=90); print(f, 'fotoğraf', (x1 - x0, y1 - y0), 'ızgara', adim, 'piksel')


def cizim(ad):
    t = json.loads((BURASI / 'tarifler' / f'{ad}.json').read_text('utf-8')); k = t.get('kesim') or t.get('etiket') or {}; k = k[0] if isinstance(k, list) else k; s = [k[a] for a in ('cokgen', 'koseler') if k.get(a)]; s = s[0] if s and isinstance(s[0][0][0], list) else s
    for h in k.get('halkalar', []):
        v, a, b, y, e = h; c, R = (a + b) / 2, (b - a) / 2; s.append([(c + R * np.sin(g), y + e * np.cos(g)) for g in np.radians(np.linspace(-90, 90, 13))])
    izgara(ad, k.get('kaynak', 'ham.img'), None, s)


def bak(L):
    c = Image.new('RGB', (2030, 1010 * len(L)), 'gray')
    for i, a in enumerate(L):
        z = Image.new('RGBA', (1420, 1000), ZEMIN + (255,)); z.alpha_composite(Image.open(URUN / f'{a}.webp').convert('RGBA')); z.alpha_composite(Image.open(URUN / f'{a}-s.webp').convert('RGBA'), (1010, 300)); c.paste(z.convert('RGB'), (0, 1010 * i)); m = Image.new('RGBA', (1000, 1000), '#ff00ff'); m.alpha_composite(Image.open(URUN / f'{a}.webp').convert('RGBA')); c.paste(m.convert('RGB').resize((600, 600), Image.LANCZOS), (1430, 1010 * i + 200))
    f = CIK / 'bak.jpg'; c.save(f, quality=92); print(f)


def site():
    s, K = kayitlar(); hata = 0
    for a, (_, k) in K.items():
        h = []
        for e, boy in (('', 1000), ('-s', 400)):
            f = URUN / f'{a}{e}.webp'
            if not f.exists(): h.append(f'{f.name} yok'); continue
            im = Image.open(f); al = np.asarray(im.convert('RGBA'))[..., 3]; b = Image.fromarray(al).point(lambda v: 255 * (v > 12)).getbbox()
            if im.size != (boy, boy): h.append(f'{f.name} {im.size}')
            if max(al[0].max(), al[-1].max(), al[:, 0].max(), al[:, -1].max()) > 12: h.append(f'{f.name} kenara değiyor veya zemini saydam değil')
            if b and not .86 <= max(b[2] - b[0], b[3] - b[1]) / boy <= .90: h.append(f'{f.name} kadraj %{100 * max(b[2] - b[0], b[3] - b[1]) / boy:.0f}')
        if not all(k.get(x) for x in ('sourceUrl', 'author', 'license', 'licenseUrl')) or not all(k[x].get(d) for x in ('changes', 'alt') for d in ('nl', 'en')): h.append('kayıt eksik')
        if h: hata += 1; print('HATA', a, '; '.join(h))
    for f in sorted(VITRIN.glob('*.webp')):
        im = Image.open(f); b = next((v for k, v in TAM.items() if f.name.startswith(k)), (640, 440))
        if im.size != b: hata += 1; print('HATA', f.name, im.size, 'olmalı', b)
        if f.name.startswith('week-') == (im.mode == 'RGBA'): hata += 1; print('HATA', f.name, 'saydamlık yanlış')
    print(f'{len(K)} ürün görseli, {len(list(VITRIN.glob("*.webp")))} vitrin ve sahne: {hata} hata'); return hata


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8'); CIK.mkdir(parents=True, exist_ok=True); p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument('is_', choices=['izgara', 'cizim', 'bak', 'site']); p.add_argument('ad', nargs='*'); p.add_argument('--kaynak', default='ham.img'); p.add_argument('--alan'); a = p.parse_args()
    if a.is_ == 'izgara': izgara(a.ad[0], a.kaynak, a.alan and [int(v) for v in a.alan.split(',')])
    elif a.is_ == 'cizim': [cizim(x) for x in a.ad]
    elif a.is_ == 'bak': bak(a.ad)
    else: sys.exit(1 if site() else 0)
