# Maldon yan yüzü: ön yüzdeki baklava deseninin temiz çeyrek hücresi aynalanıp düşey tekrarlanır (yazı aynalanmasın diye). Çalıştır: python ozel/maldon_yan.py
import sys; sys.path.insert(0, __file__.replace('\\', '/').rsplit('/', 2)[0])
import numpy as np
from PIL import Image
from ortak import IS, ham_yolu
from etiket import oku, isle
K = IS / 'maldon'; K.mkdir(parents=True, exist_ok=True); a = oku(ham_yolu('maldon', 'ham0.img')); c = a[165:296, 10:112]; c = np.concatenate([c, c[:, ::-1]], 1); h = np.concatenate([c[::-1], c]); y = np.concatenate([h] * 3)[42:42 + 674]
Image.fromarray(isle(y, {'duzey': [4, 236], 'keskin': 60})).resize((720, 2000), Image.LANCZOS).save(K / 'yan.png')
