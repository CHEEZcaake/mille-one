"""Fotoğraftan temiz kesim. Mockup gerekmeyen (veya cihaz, ayakkabı gibi kutuya benzemeyen) ürünler için.

  python kesim.py dualsense ps5 ...        tarifler/{id}.json içindeki "kesim" bölümünü uygular, IS/{id}/kesim.png yazar
  python kesim.py dualsense--2             ikinci açı: tarifler/{id}--2.json, çıktı IS/{id}/kesim--2.png

kesim: {"kaynak": "ham.img", "kirp": [x0,y0,x1,y1], "yontem": "beyaz|model|cokgen|saydam", ...}. Bütün koordinatlar ham fotoğrafın pikselidir.
  beyaz   beyaz zeminli paket fotoğrafı. "esik": 246 (zeminin en koyu tonu), "delik": [[x,y], ...] zemin görünen iç boşluklar
  model   rembg isnet-general-use. "inceltme": true ise sınır GrabCut ile fotoğrafın gerçek kenarına çekilir
  cokgen  "cokgen": [[x,y], ...] elle çizilen sınır (kutu, düz kenarlı ürün). "inceltme" burada da geçerli
  saydam  kaynak zaten saydam (eski kesim, üreticinin PNG dosyası)
ortak:  "dolgu": true ürünün içindeki yanlış delikleri kapatır (ekran, cam). Kulaklık gibi gerçekten delikli üründe kullanma
        "yuvarla": 6 çokgenin köşelerini bu yarıçapla yumuşatır (yuvarlak hatlı ürünü az noktayla çizmek için)
        "ekle" / "sil": [çokgen, ...] maskeye katılan / maskeden çıkan alanlar (kablo, el, etiket)
        "kenar": 1.2 sınırı kaç piksel içeri çek, "yumusat": 0.8, "don": derece (saat yönünün tersi +), "koseler": [4 köşe] + "oran": boy/en ile yüzü tam karşıya çevir
        "beyaz": [r,g,b] beyaz dengesi noktası, "duzey": [siyah, beyaz], "gama": 1.0 (büyük = açar), "doygun": 1.0, "keskin": 0, "notr": 0-1 beyaz/gri üründe yansıyan rengi alır,
        "karart": [[uç satırı, başlangıç satırı, güç], ...] kadraja sığmayan saat kayışının ucunu arkaya dönüyormuş gibi koyultur, "ayna": false (yazılı üründe kullanma)"""
import json, sys
import cv2
import numpy as np
from PIL import Image, ImageOps
from ortak import BURASI, IS, ham_yolu


def en_buyuk(m, oran=.02):
    n, e, s, _ = cv2.connectedComponentsWithStats((m > .5).astype('uint8')); b = s[1:, 4].max() if n > 1 else 0
    kal = np.isin(e, [i for i in range(1, n) if s[i, 4] >= b * oran]); return m * cv2.dilate(kal.astype('uint8'), np.ones((5, 5), 'uint8'))


def cok(m, L, v):
    for c in L or []: cv2.fillPoly(m, [np.int32(np.round(np.float32(c) * 16))], v, cv2.LINE_AA, 4)
    return m


def grabcut(a, m, bant):
    """Maskenin sınır bandını fotoğrafın kenarına göre yeniden karara bağlar. Büyük fotoğrafta 1600 pikselde çalışır."""
    r = min(1, 1600 / max(m.shape)); k = cv2.resize(a, None, fx=r, fy=r, interpolation=cv2.INTER_AREA); q = cv2.resize(m, k.shape[1::-1], interpolation=cv2.INTER_AREA)
    b = max(3, round(bant * r)); K = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * b + 1,) * 2); ic = cv2.erode((q > .5).astype('uint8'), K); dis = cv2.dilate((q > .5).astype('uint8'), K)
    g = np.where(ic > 0, 1, np.where(dis == 0, 0, np.where(q > .5, 3, 2))).astype('uint8'); cv2.grabCut(k, g, None, np.zeros((1, 65)), np.zeros((1, 65)), 4, cv2.GC_INIT_WITH_MASK)
    s = cv2.GaussianBlur(np.isin(g, (1, 3)).astype('float32'), (0, 0), 1.6); s = np.clip((s - .5) * 2.4 + .5, 0, 1); return cv2.resize(s, m.shape[::-1], interpolation=cv2.INTER_CUBIC).clip(0, 1)


_oturum = None
def model(a):
    global _oturum
    from rembg import new_session, remove
    _oturum = _oturum or new_session('isnet-general-use'); return np.asarray(remove(Image.fromarray(a), session=_oturum, only_mask=True)).astype('float32') / 255


def kenar_rengi(a, m, ic=2.5):
    """Yarı saydam kenarda kalan arka plan rengini, en yakın dolu ürün rengiyle değiştirir (hale kalmaz). Yalnız ince kenarda çalışır, cam gibi geniş yarı saydam alanlara dokunmaz."""
    from scipy.ndimage import distance_transform_edt
    dolu = distance_transform_edt(m > .97) > ic; uz, (y, x) = distance_transform_edt(~dolu, return_indices=True); dolu |= uz > 9; d = cv2.GaussianBlur(a[y, x].astype('float32'), (0, 0), 1.2)
    w = np.where(dolu | (distance_transform_edt(m > .5) > 7), 0, 1).astype('float32'); w = cv2.GaussianBlur(w, (0, 0), .8)[..., None]; return a * (1 - w) + d * w


def kes(ad):
    id, _, no = ad.partition('--'); t = json.loads((BURASI / 'tarifler' / f'{ad}.json').read_text('utf-8'))['kesim']; f = ham_yolu(id, t.get('kaynak', 'ham.img'), ad); (IS / id).mkdir(parents=True, exist_ok=True)
    im = ImageOps.exif_transpose(Image.open(f)); y = t.get('yontem', 'model'); x0, y0, x1, y1 = t.get('kirp') or (0, 0, *im.size); im = im.crop((x0, y0, x1, y1))
    alfa = np.asarray(im.convert('RGBA').getchannel('A')).astype('float32') / 255; a = np.asarray(im.convert('RGB')); h, w = a.shape[:2]; kay = lambda L: [[[x - x0, v - y0] for x, v in c] for c in L or []]
    if y == 'saydam': m = alfa.copy()
    elif y == 'cokgen': m = cok(np.zeros((h, w), 'float32'), kay([t['cokgen']] if not isinstance(t['cokgen'][0][0], list) else t['cokgen']), 1.)
    elif y == 'beyaz':
        g = a.min(2).astype('uint8'); z = (cv2.GaussianBlur(g, (0, 0), .7) >= t.get('esik', 246)).astype('uint8'); p = np.pad(z, 1, constant_values=1); dol = p.copy(); mm = np.zeros((h + 4, w + 4), 'uint8')
        cv2.floodFill(dol, mm, (0, 0), 2)
        for q in kay([t.get('delik', [])])[0]: cv2.floodFill(dol, mm, (int(q[0]) + 1, int(q[1]) + 1), 2)
        m = (dol[1:-1, 1:-1] != 2).astype('float32'); m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), 'uint8')); m = np.clip((cv2.GaussianBlur(m, (0, 0), 1.2) - .5) * 2 + .5, 0, 1)
    else: m = model(a)
    if t.get('dolgu'):  # ürünün içinde delik yoksa ekran, cam gibi yanlış açılan yerleri kapatır
        from scipy.ndimage import binary_fill_holes
        m = np.maximum(m, cv2.erode(binary_fill_holes(m > .5).astype('float32'), np.ones((5, 5), 'uint8')))
    if t.get('yuvarla'): g = t['yuvarla']; m = np.clip((cv2.GaussianBlur(m, (0, 0), g) - .5) * g * 1.6 + .5, 0, 1)
    if t.get('inceltme'): m = grabcut(a, m, t['inceltme'] if t['inceltme'] is not True else max(h, w) / 90)
    m = cok(cok(m, kay(t.get('ekle')), 1.), kay(t.get('sil')), 0.); m = en_buyuk(m, t.get('parca', .02))
    if t.get('kenar', 1.2) and y != 'saydam' or t.get('kenar'):
        k = t.get('kenar', 1.2); m = np.clip(cv2.GaussianBlur(m, (0, 0), k) * 2 - 1, 0, 1) if k else m
    if t.get('yumusat', .8): m = cv2.GaussianBlur(m, (0, 0), t.get('yumusat', .8))
    b = a.astype('float32')
    if t.get('beyaz'): q = np.array(t['beyaz'], 'float32'); b = b * (q.max() / q)
    if t.get('duzey'): s, u = t['duzey']; b = (b - s) * 255 / (u - s)
    b = b.clip(0, 255)
    if t.get('gama'): b = 255 * (b / 255) ** (1 / t['gama'])
    if t.get('notr'):  # beyaz ve gri plastikte çevreden yansıyan rengi alır, gerçek renkli parçalara dokunmaz
        mx, mn = b.max(2), b.min(2); st = (mx - mn) / np.maximum(mx, 1); k = np.clip((.34 - st) / .16, 0, 1)[..., None] * t['notr']; b = b * (1 - k) + (b @ np.float32([.299, .587, .114]))[..., None] * k
    for uc, bas, guc in t.get('karart', []):  # arkaya dönen kayış ucu: uc satırında guc kadar koyu, bas satırında değişmez
        k = np.clip((np.arange(h) + y0 - bas) / (uc - bas), 0, 1)[:, None, None]; b = b * (1 - guc * k * k)
    if t.get('doygun'): L = b @ np.float32([.299, .587, .114]); b = (L[..., None] + (b - L[..., None]) * t['doygun']).clip(0, 255)
    if t.get('keskin'): b = (b + (b - cv2.GaussianBlur(b, (0, 0), 1.6)) * t['keskin'] / 100).clip(0, 255)
    b = kenar_rengi(b, m) if t.get('kenar_temizle', True) else b; o = np.dstack([b, m * 255]).clip(0, 255).astype('uint8')
    if t.get('koseler'):
        q = np.float32(t['koseler']) - np.float32([x0, y0]); en = np.linalg.norm(q[1] - q[0]) * .5 + np.linalg.norm(q[2] - q[3]) * .5; by = en * t['oran']; c = q.mean(0)
        M = cv2.getPerspectiveTransform(q, np.float32([[0, 0], [en, 0], [en, by], [0, by]])); kk = cv2.perspectiveTransform(np.float32([[[0, 0], [w, 0], [w, h], [0, h]]]), M)[0]; n = np.maximum(kk.min(0), [-en, -by]); u = np.minimum(kk.max(0), [2 * en, 2 * by])
        M = np.float32([[1, 0, -n[0]], [0, 1, -n[1]], [0, 0, 1]]) @ M; pm = o.astype('float32'); pm[..., :3] *= pm[..., 3:] / 255; pm = cv2.warpPerspective(pm, M, tuple(int(v) for v in u - n), flags=cv2.INTER_CUBIC); al = pm[..., 3:]; pm[..., :3] = np.where(al > .5, pm[..., :3] * 255 / np.maximum(al, .5), 0); o = pm.clip(0, 255).astype('uint8')
    r = Image.fromarray(o)
    if t.get('ayna'): r = ImageOps.mirror(r)
    if t.get('don'):
        p = np.asarray(r).astype('float32'); p[..., :3] *= p[..., 3:] / 255; H, W = p.shape[:2]; M = cv2.getRotationMatrix2D((W / 2, H / 2), t['don'], 1); c, s = abs(M[0, 0]), abs(M[0, 1]); nw, nh = int(H * s + W * c) + 2, int(H * c + W * s) + 2
        M[:, 2] += (nw - W) / 2, (nh - H) / 2; p = cv2.warpAffine(p, M, (nw, nh), flags=cv2.INTER_CUBIC); al = p[..., 3:]; p[..., :3] = np.where(al > .5, p[..., :3] * 255 / np.maximum(al, .5), 0); r = Image.fromarray(p.clip(0, 255).astype('uint8'))
    r = r.crop(r.getchannel('A').point(lambda v: 255 * (v > 12)).getbbox()); r.save(IS / id / f"kesim{'--' + no if no else ''}.png"); return ad, r.size


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    for x in sys.argv[1:]: print(*kes(x))
