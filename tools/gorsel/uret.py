"""Tek komut: tariften siteye. etiket + mockup (veya kesim), bitir, kayit adımlarını sırayla çalıştırır.

  python uret.py --deneme maldon tonys       siteye yazmaz; sonuç IS/{id}/onizleme.jpg
  python uret.py maldon tonys                public/img/p ve src/data/photos.mjs güncellenir
  python uret.py --gelen nutella             gelen/nutella.png|jpg|webp dosyasından her şeyi üretir: kesim, iki boy, ürünün geçtiği sahneler, kayıt taslağı
  python uret.py --gelen nutella --kaydet    taslaktaki kaynak ve izin alanları doldurulduktan sonra photos.mjs'e yazar"""
import json, shutil, subprocess, sys
from ortak import BURASI, GELEN, IS, adlar, etiket_sakla


def calistir(*a):
    r = subprocess.run([sys.executable, str(BURASI / a[0]), *a[1:]], cwd=BURASI, capture_output=True, text=True, encoding='utf-8', errors='replace')
    if r.returncode: raise SystemExit(f"{' '.join(a)} durdu:\n{(r.stdout + r.stderr)[-1500:]}")
    print('\n'.join(x for x in r.stdout.splitlines() if x.strip() and not x[:2].isdigit() and 'Saved' not in x))


def uret(L, deneme):
    T = {x: json.loads((BURASI / 'tarifler' / f'{x}.json').read_text('utf-8')) for x in L}; foto = [x for x in L if T[x]['tip'] == 'foto']; mock = [x for x in L if x not in foto]
    if foto: calistir('kesim.py', *foto)
    for x in mock:
        for o in T[x].get('once', []): calistir('ozel/' + o)
    e = [x for x in mock if T[x].get('etiket')]
    if e: calistir('etiket.py', *e)
    if mock: calistir('mockup.py', *mock)
    calistir('bitir.py', *(['--deneme'] if deneme else []), *L)
    if deneme: return
    for x in mock:
        t = T[x]; etiket_sakla(x.split('--')[0], {v for v in [t.get('yuz'), t.get('ust'), t.get('sol'), t.get('sag'), *(p.get('yuz') for p in t.get('parcalar', []))] if v and v.endswith('.png')})
    calistir('kayit.py', *L)


def gelen(id, kaydet):
    f = next((p for u in ('png', 'webp', 'jpg', 'jpeg') if (p := GELEN / f'{id}.{u}').exists()), None); T = GELEN / f'{id}.kayit.json'
    if not f: raise SystemExit(f'gelen/{id}.png veya .jpg bulunamadı')
    if id not in adlar(): raise SystemExit(f'{id} sitede yok (src/data/copy.mjs)')
    if kaydet:
        k = json.loads(T.read_text('utf-8'))
        if any('DOLDUR' in str(v) for v in k.values()): raise SystemExit(f'{T}: DOLDUR yazan alanları tamamla')
        y = BURASI / 'tarifler' / f'{id}.json'; t = json.loads(y.read_text('utf-8')); t['kayit'] = k; y.write_text(json.dumps(t, ensure_ascii=False, indent=1), 'utf-8', newline='\n'); return calistir('kayit.py', id)
    import numpy as np
    from PIL import Image
    (IS / id).mkdir(parents=True, exist_ok=True); shutil.copy(f, IS / id / ('gelen' + f.suffix)); im = Image.open(f); a = np.asarray(im.convert('RGBA')); kn = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    y = 'saydam' if (kn[:, 3] < 10).mean() > .5 else 'beyaz' if (kn[:, :3].min(1) > 244).mean() > .9 else 'model'
    k = {'kaynak': 'gelen' + f.suffix, 'yontem': y, **({'esik': 250} if y == 'beyaz' else {'kenar': 0} if y == 'saydam' else {})}; t = BURASI / 'tarifler' / f'{id}.json'
    if t.exists(): shutil.copy(t, IS / id / 'onceki_tarif.json')
    t.write_text(json.dumps({'tip': 'foto', 'kesim': k}, ensure_ascii=False, indent=1), 'utf-8', newline='\n'); print(f'{f.name} {im.size}, yöntem: {y}' + ('  UYARI: uzun kenar 1000 pikselden küçük, tedarikçiden büyüğünü iste' if max(im.size) < 1000 else ''))
    calistir('kesim.py', id); calistir('bitir.py', id)
    T.write_text(json.dumps({'sourceUrl': 'DOLDUR: tedarikçinin sayfası (https)', 'author': 'DOLDUR: tedarikçi adı', 'license': 'DOLDUR: yazılı izin, tarih', 'licenseUrl': 'DOLDUR: izin veya koşul sayfası (https)', 'yontem': 'kadraj'}, ensure_ascii=False, indent=1), 'utf-8', newline='\n')
    s = [p.stem for p in sorted((BURASI / 'sahneler').glob('*.json')) if f'"{id}"' in p.read_text('utf-8')]
    if s: calistir('sahne.py', *s)
    print(f'Bitti. Bak: {IS / id / "onizleme.jpg"}\nSahneler: {", ".join(s) or "yok"}\nŞimdi {T} dosyasını doldur, sonra: python uret.py --gelen {id} --kaydet')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8'); L = [x for x in sys.argv[1:] if not x.startswith('--')]
    if '--gelen' in sys.argv:
        for x in L: gelen(x, '--kaydet' in sys.argv)
    else: uret(L, '--deneme' in sys.argv)
