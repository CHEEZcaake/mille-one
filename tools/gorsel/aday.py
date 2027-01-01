"""Açık lisanslı fotoğraf adaylarını bulur, puanlar ve seçileni kaynağıyla indirir.

  python aday.py ara de-aroma-rood --metin "douwe egberts aroma rood" --kelime "aroma.*rood" --commons "Douwe Egberts Aroma Rood"
  python aday.py al de-aroma-rood 7            (7 numaralı aday ana fotoğraf olur)
  python aday.py al gopro-hero9 3 --no 2       (ikinci açı: gopro-hero9--2)
  python aday.py al casio-f91w "File:Casio F-91W watch (2023) (front view).jpg"   (dosya adı biliniyorsa aramasız)

ara: IS/{id}/aday.json ve IS/{id}/aday.jpg (numaralı küçük resimler, en iyi puan önde) yazar.
Kaynaklar: --metin (Open Food/Beauty/Products Facts metin araması, | ile ayrılır), --marka (marka etiketi), --kod (barkodlar), --commons, --openverse.
Puan: beyaz zemin, çözünürlük, netlik. Puan yalnız sıralar, son kararı göz verir."""
import argparse, hashlib, io, json, re, sys, time
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageDraw, ImageOps
from ortak import IS, getir, getir_json

SERBEST = re.compile(r'^(cc0|pdm|by|by-sa|cc[ -]by([ -]sa)?([ -].*)?|public domain.*|attribution.*)$', re.I)
FACTS = {'food': 'openfoodfacts', 'beauty': 'openbeautyfacts', 'products': 'openproductsfacts'}


def yol(kod):
    k = kod.zfill(13)
    return f'{k[:3]}/{k[3:6]}/{k[6:9]}/{k[9:]}'


def facts(tur, metin, marka, kelime, kodlar, hepsi):
    site, alan, urunler = FACTS[tur], 'code,product_name,product_name_nl,generic_name,quantity,images,countries_tags', []
    for k in kodlar:
        try: urunler.append(getir_json(f'https://world.{site}.org/api/v2/product/{k}', fields=alan)['product'])
        except Exception as e: print('  barkod', k, e)
        time.sleep(1)
    for t in metin:
        try: r = getir_json(f'https://world.{site}.org/cgi/search.pl', search_terms=t, search_simple=1, action='process', json=1, page_size=100, fields=alan)
        except RuntimeError as e: print('  arama', t, e); r = {'products': []}
        urunler += r['products']; time.sleep(6.5)
    for m in marka:
        for sayfa in range(1, 12):
            r = getir_json(f'https://world.{site}.org/api/v2/search', brands_tags=m, fields=alan, page_size=100, page=sayfa)
            urunler += r['products']; time.sleep(6.5)
            if sayfa * 100 >= r['count']: break
    for u in urunler:
        ad = ' '.join(str(u.get(k) or '') for k in ('product_name', 'product_name_nl', 'generic_name', 'quantity'))
        if kelime and not re.search(kelime, ad, re.I) and u.get('code') not in kodlar: continue
        gor = u.get('images') or {}
        # yeni biçim: images.selected.front.nl / images.uploaded.1, eski biçim: front_nl / 1
        if 'selected' in gor or 'uploaded' in gor:
            gor = {**{f'front_{d}': v for d, v in (gor.get('selected', {}).get('front') or {}).items()}, **(gor.get('uploaded') or {})}
        onler = {str(v.get('imgid')) for k, v in gor.items() if k.startswith('front')}
        gorulen = set()
        for k, v in gor.items():
            on = k.startswith('front_')
            if not on and not (k.isdigit() and (hepsi or u.get('code') in kodlar) and k not in onler): continue
            b = (v.get('sizes') or {}).get('full') or {}; im = (v.get('imgid') or k, b.get('w'), b.get('h'))
            if im in gorulen: continue  # aynı foto birçok dilde ön yüz seçilmiş
            gorulen.add(im)
            kok = f"https://images.{site}.org/images/products/{yol(u['code'])}/{k}" + (f".{v.get('rev')}" if on else '')
            yield dict(kaynak=site, ad=f"{u.get('product_name')} {u.get('quantity') or ''}".strip(), anahtar=k, w=b.get('w', 0), h=b.get('h', 0),
                       kucuk=kok + '.400.jpg', buyuk=kok + '.full.jpg', sayfa=f"https://world.{site}.org/product/{u['code']}",
                       yazar={'openfoodfacts': 'Open Food Facts', 'openbeautyfacts': 'Open Beauty Facts'}.get(site, 'Open Products Facts'),
                       yukleyen=v.get('uploader'), lisans='CC BY-SA 3.0', lisansUrl='https://creativecommons.org/licenses/by-sa/3.0/')


class CommonsHatasi(RuntimeError):
    pass


def commons(sorgu, n=40):
    """sorgu: arama metni, 'Category:...' veya 'File:...'."""
    if sorgu.startswith('File:'): ne = dict(titles=sorgu)
    elif sorgu.startswith('Category:'): ne = dict(generator='categorymembers', gcmtitle=sorgu, gcmtype='file', gcmlimit=60)
    else: ne = dict(generator='search', gsrnamespace=6, gsrlimit=n, gsrsearch=sorgu + ' filetype:bitmap')
    r = getir_json('https://commons.wikimedia.org/w/api.php', action='query', format='json', **ne, prop='imageinfo', iiprop='url|size|extmetadata', iiurlwidth=500)
    if r.get('error'):
        hata = r['error']
        neden = 'meşgul' if 'busy' in str(hata).lower() else 'API hatası'
        raise CommonsHatasi(f'UYARI: Commons {neden}. "{sorgu}" sorgusu tamamlanamadı. Daha sonra tekrar deneyin. {hata}')
    duz = lambda s: re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', s or '')).strip()
    for p in sorted((r.get('query') or {}).get('pages', {}).values(), key=lambda p: p.get('index', 0)):
        if 'imageinfo' not in p: continue
        i = p['imageinfo'][0]; m = i.get('extmetadata', {}); g = lambda k: duz(m.get(k, {}).get('value', ''))
        lis = g('LicenseShortName')
        if not SERBEST.match(lis): continue
        yield dict(kaynak='commons', ad=p['title'][5:], anahtar='', w=i['width'], h=i['height'], kucuk=i['thumburl'], buyuk=i['url'], sayfa=i['descriptionurl'],
                   yazar=g('Artist')[:80] or 'Onbekend', lisans=lis, lisansUrl=(g('LicenseUrl') or 'https://creativecommons.org/publicdomain/mark/1.0/').replace('http://', 'https://'))
    time.sleep(1)


def openverse(sorgu, sayfa=3):
    for s in range(1, sayfa + 1):
        try: r = getir_json('https://api.openverse.org/v1/images/', q=sorgu, license='by,by-sa,cc0,pdm', page_size=20, page=s, mature='false')
        except Exception as e: print('  openverse', e); break
        for i in r['results']:
            if i['source'] == 'wikimedia': continue
            flickr = re.search(r'staticflickr\.com/.*_b\.jpg$', i['url'])
            yield dict(kaynak=i['source'], ad=i.get('title') or '', anahtar='', w=i.get('width') or 0, h=i.get('height') or 0, kucuk=i['url'].replace('_b.jpg', '_n.jpg') if flickr else i['thumbnail'], buyuk=i['url'],
                       sayfa=i['foreign_landing_url'], yazar=(i.get('creator') or 'Onbekend')[:80],
                       lisans={'cc0': 'CC0', 'pdm': 'Public domain'}.get(i['license'], f"CC {i['license'].upper()} {i['license_version']}"), lisansUrl=i['license_url'].split('?')[0])
        if s >= r['page_count']: break
        time.sleep(3.2)


def puanla(b, d):
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(b)))
    if im.mode in ('RGBA', 'LA', 'P'):
        t = im.convert('RGBA'); z = Image.new('RGBA', t.size, 'white'); z.alpha_composite(t); im = z
    im = im.convert('RGB'); a = np.asarray(im).astype(float); n = max(2, min(a.shape[:2]) // 40)
    k = np.concatenate([a[:n].reshape(-1, 3), a[-n:].reshape(-1, 3), a[:, :n].reshape(-1, 3), a[:, -n:].reshape(-1, 3)])
    beyaz = float((k.min(1) >= 236).mean()); duz_ = 1 - min(1, float(k.std(0).mean()) / 60)
    g = a.mean(2); net = float(np.var(4 * g[1:-1, 1:-1] - g[:-2, 1:-1] - g[2:, 1:-1] - g[1:-1, :-2] - g[1:-1, 2:]))
    coz = min(max(d['w'], d['h']), 2000) / 2000
    d.update(beyaz=round(beyaz, 2), net=round(net), puan=round(50 * beyaz + 15 * duz_ + 25 * coz + min(10, net / 150), 1))
    im.thumbnail((250, 250)); return im


def ara(a):
    kl = IS / a.id; kl.mkdir(parents=True, exist_ok=True); D = []
    kodlar = [k for k in (a.kod or '').split(',') if k]
    if a.metin or a.marka or kodlar: D += facts(a.tur, [t for t in (a.metin or '').split('|') if t], [m for m in (a.marka or '').split(',') if m], a.kelime, kodlar, a.hepsi)
    eksik = False
    for s in filter(None, (a.commons or '').split('|')):
        try: D += commons(s)
        except CommonsHatasi as e:
            print(e, file=sys.stderr)
            eksik = True
    for s in filter(None, (a.openverse or '').split('|')): D += openverse(s)
    D = [d for d in {d['buyuk']: d for d in D}.values() if max(d['w'], d['h']) >= a.enaz or not d['w']]
    if eksik and not D: return
    print(a.id, len(D), 'aday (kısmi sonuç)' if eksik else 'aday')
    onb = IS / 'onbellek'; onb.mkdir(exist_ok=True); R = {}

    def bir(d):
        f = onb / hashlib.sha1(d['kucuk'].encode()).hexdigest()
        try:
            if not f.exists(): f.write_bytes(getir(d['kucuk'], 2)); time.sleep(1.5 if d['kaynak'] == 'commons' else .3)
            R[d['buyuk']] = puanla(f.read_bytes(), d)
        except Exception as e: d['puan'] = -1; print('  atlandı', d['kucuk'][-60:], str(e)[:80])
    # Commons istekleri tek sıra ve aralıklı gider, sınır uyarısı (429) gelirse getir() bekler
    with ThreadPoolExecutor(5) as p: list(p.map(bir, [d for d in D if d['kaynak'] != 'commons']))
    for d in D:
        if d['kaynak'] == 'commons': bir(d)
    D = sorted((d for d in D if d['puan'] >= 0), key=lambda d: -d['puan'])[:a.cok]
    (kl / 'aday.json').write_text(json.dumps(D, ensure_ascii=False, indent=1), 'utf-8')
    if not D: return
    s = Image.new('RGB', (6 * 264, ((len(D) + 5) // 6) * 300), (205, 205, 205)); c = ImageDraw.Draw(s)
    for i, d in enumerate(D):
        x, y = i % 6 * 264, i // 6 * 300; t = R[d['buyuk']]; s.paste(t, (x + 7, y + 6))
        c.text((x + 7, y + 260), f"{i}  p{d['puan']:.0f} b{d['beyaz']:.1f} {d['w']}x{d['h']} {d['anahtar']}", fill=(170, 0, 0))
        c.text((x + 7, y + 274), d['ad'][:40].encode('latin-1', 'replace').decode('latin-1'), fill=(0, 0, 0)); c.text((x + 7, y + 286), (d['kaynak'] + ' ' + d['sayfa'].rsplit('/', 1)[-1])[:40].encode('latin-1', 'replace').decode('latin-1'), fill=(90, 90, 90))
    s.save(kl / 'aday.jpg', quality=85); print(kl / 'aday.jpg')


def al(a):
    if str(a.sira).startswith('File:'): d = next(iter(commons(a.sira)))
    else: d = json.loads((IS / a.id / 'aday.json').read_text('utf-8'))[int(a.sira)]
    (IS / a.id).mkdir(parents=True, exist_ok=True); ek = f'--{a.no}' if a.no > 1 else ''
    u = d['buyuk']
    if d['kaynak'] == 'commons' and max(d['w'], d['h']) > 4000 and not a.tam: u = d['kucuk'].replace('/500px-', '/3840px-')
    b = getir(u); f = IS / a.id / f'ham{ek}.img'; f.write_bytes(b)
    (IS / a.id / f'kaynak{ek}.json').write_text(json.dumps(d, ensure_ascii=False, indent=1), 'utf-8')
    print(f, Image.open(io.BytesIO(b)).size, d['ad'], '|', d['yazar'], '|', d['lisans'])


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8', line_buffering=True)
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); q = p.add_subparsers(required=True)
    r = q.add_parser('ara'); r.set_defaults(f=ara); r.add_argument('id'); r.add_argument('--metin'); r.add_argument('--marka'); r.add_argument('--kelime'); r.add_argument('--kod'); r.add_argument('--commons'); r.add_argument('--openverse')
    r.add_argument('--tur', default='food', choices=FACTS); r.add_argument('--hepsi', action='store_true', help='yalnız ön yüz değil, tüm yüklemeler'); r.add_argument('--enaz', type=int, default=500); r.add_argument('--cok', type=int, default=48)
    r = q.add_parser('al'); r.set_defaults(f=al); r.add_argument('id'); r.add_argument('sira', help='aday numarası veya "File:Commons adı.jpg"'); r.add_argument('--no', type=int, default=1); r.add_argument('--tam', action='store_true', help='4000 px üstünde de özgün boyut')
    a = p.parse_args()
    try: a.f(a)
    except CommonsHatasi as e: sys.exit(str(e))
