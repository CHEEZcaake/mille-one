# GoPro HERO9 arka ekran: logo ve gösterge ışığı fotoğraftan alınır, camdaki parmak izi alınmaz. Çalıştır: python ozel/gopro_arka.py
import sys; sys.path.insert(0, __file__.replace('\\', '/').rsplit('/', 2)[0])
import cv2, numpy as np
from ortak import IS, ham_yolu
from etiket import oku
K = IS / 'gopro-hero9'; K.mkdir(parents=True, exist_ok=True); a = oku(ham_yolu('gopro-hero9', 'ham--2.img')); x0, y0, x1, y1 = 701, 538, 3099, 2139
c = a[y0:y1, x0:x1].astype('float32'); L = cv2.GaussianBlur(c.mean(2), (0, 0), 1.6); zemin = cv2.medianBlur(cv2.resize(L, None, fx=.25, fy=.25).clip(0, 255).astype('uint8'), 111); zemin = cv2.resize(zemin.astype('float32'), L.shape[::-1])
def bolge(u0, v0, u1, v1): m = np.zeros_like(L); m[v0 - y0:v1 - y0, u0 - x0:u1 - x0] = 1; return cv2.GaussianBlur(m, (0, 0), 4)
logo = np.clip((L - zemin - 14) / 26, 0, 1) * bolge(796, 1470, 984, 1945) + np.clip((L - 90) / 60, 0, 1) * bolge(800, 725, 860, 790)
d = np.full(c.shape, (7, 8, 10), 'float32'); d = d * (1 - logo[..., None]) + np.array((150, 155, 162)) * logo[..., None]
cv2.imwrite(str(K / 'arka.png'), d[..., ::-1].astype('uint8')); print('arka.png', d.shape)
