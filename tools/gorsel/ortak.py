# Ortak yollar ve yardımcılar. Büyük ham dosyalar projeye girmez, çalışma klasöründe durur.
import json, os, re, tempfile, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

BURASI = Path(__file__).resolve().parent
SITE = BURASI.parent.parent
URUN = SITE / 'public/img/p'
VITRIN = SITE / 'public/img/s'
KAYIT = SITE / 'src/data/photos.mjs'
GELEN = BURASI / 'gelen'
ETIKET = BURASI / 'etiketler'  # mockup dokularının küçük kopyası, çalışma klasörü silinse de sahneler yeniden çizilebilsin
IS = Path(os.environ.get('MILLE_GORSEL') or Path(tempfile.gettempdir()) / 'mille-gorsel')
ZEMIN = (242, 242, 244)
UA = {'User-Agent': 'ProductPhotoFinder/1.0 (python-urllib)'}


def etiket_sakla(id, dosyalar):
    """Mockup dokularını (yuz.png vb.) projede webp olarak saklar."""
    from PIL import Image
    for f in dosyalar:
        if (IS / id / f).exists():
            (ETIKET / id).mkdir(parents=True, exist_ok=True); im = Image.open(IS / id / f); im.thumbnail((2400, 2400)); im.save(ETIKET / id / (Path(f).stem + '.webp'), quality=90, method=6)


def etiket_getir(id):
    """Çalışma klasöründe olmayan dokuları projedeki kopyadan geri açar."""
    from PIL import Image
    for f in sorted((ETIKET / id).glob('*.webp')):
        if not (p := IS / id / f'{f.stem}.png').exists(): p.parent.mkdir(parents=True, exist_ok=True); Image.open(f).save(p)


def ham_yolu(id, ad, site_adi=None):
    """Ham fotoğrafın yolu: önce çalışma klasörü, sonra kaynak/{id}/. Eski kesim (eski.webp) silinmişse sitedeki görsel kullanılır, ham fotoğraf yoksa ne yapılacağını söyler."""
    f = IS / id / ad
    if f.exists(): return f
    if (k := BURASI / 'kaynak' / id / ad).exists(): return k
    if ad.startswith('eski'): return URUN / f'{site_adi or id}.webp'
    raise SystemExit(f'{id}: {f} yok. Çalışma klasörü boşalmış. Kaynağı src/data/photos.mjs içindeki sourceUrl adresinden "python aday.py al {id} ..." ile yeniden indir; ölçüler farklıysa tarifteki koordinatları da ölç.')


def olculer():
    return {k: v for k, v in json.loads((BURASI / 'olculer.json').read_text('utf-8')).items() if not k.startswith('_')}


def adlar():
    """copy.mjs içindeki id -> Hollandaca ad."""
    s = (SITE / 'src/data/copy.mjs').read_text('utf-8')
    return {m[1]: m[2].replace("\\'", "'") for m in re.finditer(r"\n  '?([\w-]+)'?: P\('((?:[^'\\]|\\.)*)'", s)}


def getir(url, deneme=4, bekle=3):
    """Nazik indirme: 429 ve 5xx gelirse bekleyip yeniden dener."""
    for i in range(deneme):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()
        except urllib.error.HTTPError as e:
            if e.code in (404, 403, 400): raise
            b = int(e.headers.get('retry-after') or bekle * (i + 1) * 2)
            if b > 180: raise RuntimeError(f'sınır doldu, {b} sn sonra yeniden dene: {url[:80]}')  # sınırı dolanma, başka kaynağa geç
            time.sleep(b)
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            time.sleep(bekle * (i + 1))
    raise RuntimeError('indirilemedi: ' + url)


def getir_json(url, **q):
    for i in range(6):
        r = json.loads(getir(url + ('?' + urllib.parse.urlencode(q) if q else '')))
        if 'busy' not in str((r.get('error') or {}) if isinstance(r, dict) else ''): return r
        time.sleep(8 * (i + 1))
    return r
