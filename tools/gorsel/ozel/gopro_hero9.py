# GoPro HERO9: ön yüz ve mercek camı gerçek fotoğraftan düzeltilir, logo ve hoparlör delikleri fotoğraftan alınır. Çalıştır: python ozel/gopro_hero9.py
import sys; sys.path.insert(0, __file__.replace('\\', '/').rsplit('/', 2)[0])
import cv2, numpy as np
from ortak import IS, ham_yolu
from etiket import oku
K = IS / 'gopro-hero9'; K.mkdir(parents=True, exist_ok=True); a = oku(ham_yolu('gopro-hero9', 'ham.img')); k = 30


def w(q, W, H): return cv2.warpPerspective(a, cv2.getPerspectiveTransform(np.float32(q), np.float32([[0, 0], [W * k, 0], [W * k, H * k], [0, H * k]])), (int(W * k), int(H * k)), flags=cv2.INTER_AREA).astype('float32')


g = w([(1350, 925), (4460, 890), (4905, 2690), (1405, 2760)], 71, 51.2); L = cv2.GaussianBlur(g.mean(2), (0, 0), 1.5); d = np.full(g.shape, (52, 52, 54), 'float32')
def bolge(x0, y0, x1, y1): m = np.zeros_like(L); m[int(y0 * k):int(y1 * k), int(x0 * k):int(x1 * k)] = 1; return cv2.GaussianBlur(m, (0, 0), 6)
logo = np.clip((L - 78) / 45, 0, 1) * bolge(12.4, 37.4, 32.2, 44.8); delik = np.clip((38 - L) / 14, 0, 1) * bolge(53, 34, 59.2, 41)
d = d * (1 - logo[..., None]) + np.array((186, 188, 191)) * logo[..., None]; d = d * (1 - delik[..., None]) + 4 * delik[..., None]
cv2.imwrite(str(K / 'on.png'), d[..., ::-1].astype('uint8'))
l = w([(3150, 680), (4530, 655), (4770, 1740), (3350, 1775)], 30, 30)
c = l[int(1.6 * k):int(28 * k), int(1.7 * k):int(28.6 * k)]; c = cv2.bilateralFilter(c, 0, 14, 7); y = c.mean(2, keepdims=True); c = y + (c * np.array([.86, 1.0, 1.2]) - y) * .15
parlak = cv2.dilate((l[int(1.6 * k):int(28 * k), int(1.7 * k):int(28.6 * k)].max(2) > 118).astype('uint8'), np.ones((25, 25), 'uint8')); parlak[:120] = 0; parlak[:, :60] = 0; parlak[:, -60:] = 0; parlak[-70:] = 0
c = cv2.inpaint(c.clip(0, 255).astype('uint8'), parlak, 15, cv2.INPAINT_TELEA).astype('float32'); c = ((c - 34) * 2.1).clip(0, 255); c = (c + (c - cv2.GaussianBlur(c, (0, 0), 5)) * .8).clip(0, 255)
cv2.imwrite(str(K / 'mercek.png'), c[..., ::-1].astype('uint8')); print('on.png, mercek.png', d.shape, c.shape)
