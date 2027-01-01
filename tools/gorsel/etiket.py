"""Etiketi fotoğraftan düz dokuya çevirir. Mockup'tan önceki adım. Ölçüler ham fotoğrafın pikselidir.

  python etiket.py de-aroma-rood      tarifler/{id}.json içindeki "etiket" bölümünü uygular, IS/{id}/yuz.png yazar

etiket: {"tur": "duz", "koseler": [[x,y] sol üst, sağ üst, sağ alt, sol alt], "boy_oran": boy/en}            düz yüz (perspektif düzeltme)
        {"tur": "silindir", "halkalar": [[v, xsol, xsag, y, sehim], ...], "aci": 170}                         silindir açma (en az üst ve alt halka)
          y: kenar noktalarının ortalama yüksekliği, sehim: orta noktanın kenardan ne kadar aşağıda olduğu
ortak ayarlar: "kaynak": "ham.img", "renkler": ["#d50f1b", "#141214"] (iki renkli etikette parlamayı siler, zemin ve baskı rengi),
        "duzey": [siyah, beyaz] 0-255, "beyaz": [r,g,b] beyaz dengesi noktası, "keskin": 60, "gurultu": 0-12 (loş fotoğraftaki kumlanmayı siler), "duzlestir": 0-1 (yavaş ışık değişimini siler),
        "kenar_boya": [[x0, x1, "#renk"]] silindir yanında kararan bandı zemin rengine çeker, "ek": [sol, üst, sağ, alt] + "ek_renk": baskısız kaynak payı,
        "damga_sil": [[u0, v0, u1, v1]] düz zemindeki tarih damgasını siler"""
import json, math, sys
import cv2
import numpy as np
from PIL import Image, ImageOps
from ortak import BURASI, IS, ham_yolu


def oku(f):
    im = ImageOps.exif_transpose(Image.open(f))
    if im.mode in ('RGBA', 'LA', 'P'): t = im.convert('RGBA'); z = Image.new('RGBA', t.size, 'white'); z.alpha_composite(t); im = z
    return np.asarray(im.convert('RGB'))


def duz(a, t, boy):
    k = np.float32(t['koseler']); en = round(boy / t['boy_oran'])
    M = cv2.getPerspectiveTransform(k, np.float32([[0, 0], [en, 0], [en, boy], [0, boy]]))
    return cv2.warpPerspective(a, M, (en, boy), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)


def silindir(a, t, boy):
    """halkalar: her biri [v, xsol, xsag, y, sehim]; v = etiketin düşey konumu (0 üst, 1 alt). Aralar doğrusal doldurulur, omuz ve taban daralması da böyle verilir."""
    H = np.array(t.get('halkalar') or [[0, *t['ust']], [1, *t['alt']]], float); aci = math.radians(t.get('aci', 170)); vv = np.linspace(0, 1, boy)
    L, R, Y, S = (np.interp(vv, H[:, 0], H[:, i])[:, None] for i in (1, 2, 3, 4))
    govde = H[np.argmax(H[:, 2] - H[:, 1])]; q = (H[-1, 1] + H[-1, 2] - H[0, 1] - H[0, 2]) / 2; dy = H[-1, 3] - H[0, 3]
    en = round(boy * aci * t.get('yaricap_oran', (govde[2] - govde[1]) / 2 / dy)); th = np.linspace(-aci / 2, aci / 2, en)[None]
    c = (L + R) / 2; dx = (R - L) / 2 * np.sin(th); x = c + dx; y = Y + S * np.cos(th) - dx * q / dy
    return cv2.remap(a, x.astype('float32'), y.astype('float32'), cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)


def iki_renk(a, renkler, zayif=(), sil=(), doldur=()):
    """Zemin + baskı renginden oluşan etiketi temizler: yerel zemin ve baskı parlaklığına göre oran çıkarır, parlama ve yansıma silinir.
    zayif: [u0, v0, u1, v1, aralık] soluk küçük yazı bölgeleri, fotoğraftaki ton korunur.
    sil / doldur: fotoğraf arka planı veya parlama yüzünden yanlış okunan çokgenler ([[u, v], ...]) zemin / baskı rengine döner. Yalnız ham fotoğrafta öyle olduğunu gördüğün yerde kullan."""
    z, b = (np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float) for h in renkler); kan = int(np.argmax(np.abs(z - b))); g = cv2.GaussianBlur(a[..., kan], (0, 0), 1.2).astype('float32')
    if z[kan] < b[kan]: g = 255 - g
    p = max(31, a.shape[1] // 7) | 1; k = np.ones((p, p), 'uint8'); h, w = g.shape; k5 = np.ones((5, 5), 'uint8')
    yz = cv2.GaussianBlur(cv2.dilate(cv2.erode(g, k5), k), (0, 0), p / 3); yb = cv2.GaussianBlur(cv2.erode(cv2.dilate(g, k5), k), (0, 0), p / 3)
    o = np.clip((yz - g) / (yz - np.minimum(yb, yz - 90)), 0, 1); o = np.clip((o - .30) / .42, 0, 1)
    for cok, deger in ((sil, 0.), (doldur, 1.)):
        for c in cok: cv2.fillPoly(o, [np.int32([[u * w, v * h] for u, v in c])], deger)
    o = np.clip((cv2.GaussianBlur(o, (0, 0), w / 1000) - .5) * 3 + .5, 0, 1); o = cv2.GaussianBlur(o * o * (3 - 2 * o), (0, 0), .9)  # kenar pürüzünü yumuşatıp yeniden keskinleştir
    for u0, v0, u1, v1, aralik in zayif:
        d = np.s_[int(v0 * h):int(v1 * h), int(u0 * w):int(u1 * w)]; q = max(9, w // 40) | 1; y = cv2.GaussianBlur(g[d], (0, 0), 1.5)
        yer = cv2.GaussianBlur(cv2.dilate(y, np.ones((q, q), 'uint8')), (0, 0), q / 2); n = np.clip((yer - y - 5) / aralik, 0, .85); m = np.zeros_like(n); r = q // 2; m[r:-r, r:-r] = 1; o[d] = n * cv2.GaussianBlur(m, (0, 0), r / 2)
    return (z + (b - z) * o[..., None]).astype('uint8')


def isle(a, t):
    if t.get('gurultu'): a = cv2.fastNlMeansDenoisingColored(a, None, t['gurultu'], t['gurultu'] * 1.6, 7, 21)
    a = a.astype('float32')
    if t.get('beyaz'): w = np.array(t['beyaz'], 'float32'); a *= w.max() / w
    if t.get('duzlestir'):
        L = a.mean(2); g = cv2.GaussianBlur(L, (0, 0), a.shape[1] / 5); a *= ((L.mean() / np.maximum(g, 8)) ** t['duzlestir'])[..., None]
    if t.get('duzey'): s, b = t['duzey']; a = (a - s) * 255 / (b - s)
    for x0, x1, renk in t.get('kenar_boya', []):  # silindir yanında kararan bant: x0'da tam renk, x1'de fotoğraf (0-1). Sağ kenar için x0 > x1
        u = np.linspace(0, 1, a.shape[1]); k = np.clip((u - x1) / (x0 - x1), 0, 1); k = (k * k * (3 - 2 * k))[None, :, None]; a = a * (1 - k) + np.float32([int(renk[i:i + 2], 16) for i in (1, 3, 5)]) * k
    a = a.clip(0, 255)
    if t.get('keskin'): a = (a + (a - cv2.GaussianBlur(a, (0, 0), 2.2)) * t['keskin'] / 100).clip(0, 255)
    return a.astype('uint8')


def damga_sil(a, L):
    """Düz zemine basılmış tarih ve parti damgasını siler: [[u0, v0, u1, v1], ...]. Etiketin kendi yazısında kullanma."""
    h, w = a.shape[:2]; m = np.zeros((h, w), 'uint8')
    for u0, v0, u1, v1 in L: m[int(v0 * h):int(v1 * h), int(u0 * w):int(u1 * w)] = 255
    k = 10; s = cv2.resize(a, (w // k, h // k), interpolation=cv2.INTER_AREA); ms = cv2.dilate(cv2.resize(m, s.shape[1::-1], interpolation=cv2.INTER_NEAREST), np.ones((3, 3), 'uint8')); s = cv2.inpaint(s, ms, 6, cv2.INPAINT_NS)
    d = cv2.GaussianBlur(cv2.resize(s, (w, h), interpolation=cv2.INTER_CUBIC), (0, 0), k); d = d + np.random.default_rng(1).normal(0, 1.5, d.shape); g = cv2.GaussianBlur(m, (0, 0), 5)[..., None] / 255.; return (a * (1 - g) + d * g).clip(0, 255).astype('uint8')


def etiket(id):
    T = json.loads((BURASI / 'tarifler' / f'{id}.json').read_text('utf-8'))['etiket']
    for t in T if isinstance(T, list) else [T]:
        a = oku(ham_yolu(id, t.get('kaynak', 'ham.img'))); boy = t.get('boy', 2200); d = {'duz': duz, 'silindir': silindir}[t['tur']](a, t, boy)
        d = iki_renk(d, t['renkler'], t.get('zayif', ()), t.get('sil', ()), t.get('doldur', ())) if t.get('renkler') else isle(d, t)
        if t.get('damga_sil'): d = damga_sil(d, t['damga_sil'])
        f = IS / id / t.get('cikti', 'yuz.png'); f.parent.mkdir(parents=True, exist_ok=True)
        if t.get('ek'):  # baskısız kenar payı (poşet kaynağı): [sol, üst, sağ, alt] oranı
            h, w = d.shape[:2]; l, u, r, b = (round(x * y) for x, y in zip(t['ek'], (w, h, w, h))); d = cv2.copyMakeBorder(d, u, b, l, r, cv2.BORDER_CONSTANT, value=[int(t['ek_renk'][i:i + 2], 16) for i in (1, 3, 5)])
        Image.fromarray(d).save(f); print(f, d.shape[1::-1])


if __name__ == '__main__':
    for id in sys.argv[1:]: etiket(id)
