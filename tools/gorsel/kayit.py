"""src/data/photos.mjs kaydını günceller. Görsel değişen her ürün için zorunlu.

  python kayit.py de-aroma-rood gopro-hero9--2     tarifteki "kayit" bölümünü yazar; tarifte olmayan alanlar eski kayıttan kalır
  python kayit.py --goster de-aroma-rood           yazmadan gösterir

"kayit": {"sourceUrl", "author", "license", "licenseUrl", "alt": {nl, en}, "changes": {nl, en} veya "yontem": "mockup|kesim|cihaz|kadraj", "ek": {nl, en} hazır metnin sonuna eklenir}"""
import json, re, sys
from ortak import BURASI, KAYIT

OFF = {'author': 'Open Food Facts', 'license': 'CC BY-SA 3.0', 'licenseUrl': 'https://creativecommons.org/licenses/by-sa/3.0/'}
METIN = {
    'mockup': ('Mock-up: het echte etiket uit de foto is rechtgetrokken, opgefrist en op een 3D-model van de verpakking in het juiste formaat geplaatst. Zijkanten die niet op de foto staan, zijn zonder tekst ingekleurd.',
               'Mock-up: the real label from the photo was straightened, cleaned up and placed on a 3D model of the pack at the right size. Sides not shown in the photo are filled with plain colour.'),
    'cihaz': ('Mock-up: voorkant, logo en onderdelen komen uit de foto en zijn op een 3D-model in het juiste formaat geplaatst.',
              'Mock-up: the front, logo and parts come from the photo and were placed on a 3D model at the right size.'),
    'kesim': ('Achtergrond verwijderd, rechtgezet, licht en kleur aangepast.', 'Background removed, straightened, light and colour adjusted.'),
    'kadraj': ('Achtergrond verwijderd, bijgesneden, licht aangepast.', 'Background removed, cropped, light adjusted.')}


def oku():
    s = KAYIT.read_text('utf-8'); return s, {m[2]: (m[1], json.loads(m[1])) for m in re.finditer(r'^    (\{"file":"([^"]+)\.webp".*?\})(?=,?$)', s, re.M)}


def yaz(ad, goster=False):
    s, K = oku(); t = json.loads((BURASI / 'tarifler' / f'{ad}.json').read_text('utf-8')); k = dict(t.get('kayit') or {})
    if ad not in K: raise SystemExit(f"{ad}: photos.mjs içinde satır yok. Önce ürünün altına {{\"file\":\"{ad}.webp\", ...}} satırını ekle.")
    y = k.pop('yontem', {'foto': 'kesim', 'cihaz': 'cihaz'}.get(t['tip'], 'mockup')); eski_ham, eski = K[ad]
    if 'openfoodfacts.org' in k.get('sourceUrl', ''): k = {**OFF, **k}
    if 'sourceUrl' in k and k['sourceUrl'] != eski['sourceUrl'] and not {'author', 'license', 'licenseUrl'} <= set(k): raise SystemExit(f'{ad}: kaynak değişti, author/license/licenseUrl da yazılmalı')
    if re.search(r'\bN[CD]\b', k.get('license', '')): raise SystemExit(f'{ad}: NC veya ND lisans kullanılamaz')
    k.setdefault('changes', dict(zip(('nl', 'en'), METIN[y]))); ek = k.pop('ek', None)
    if ek: k['changes'] = {d: k['changes'][d] + ' ' + ek[d] for d in ('nl', 'en')}
    yeni = json.dumps({**eski, **k}, ensure_ascii=False, separators=(',', ':'))
    if not goster and yeni != eski_ham: KAYIT.write_text(s.replace(eski_ham, yeni, 1), 'utf-8', newline='\n')
    print(ad, '| kayıt', 'aynı' if yeni == eski_ham else 'gösterildi' if goster else 'yazıldı', '|', yeni if goster else json.loads(yeni)['sourceUrl'])


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    for a in sys.argv[1:]:
        if not a.startswith('--'): yaz(a, '--goster' in sys.argv)
