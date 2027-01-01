# Görsel rehberi

Bu rehber, Millé One sitesinin ürün fotoğraflarını ve koleksiyon sahnelerini aynı kalitede üretmek içindir. Projeyi hiç bilmeyen bir dil modeli de yalnız bu dosyayla çalışabilir. Araçlar `site/tools/gorsel/` içindedir. Yalnız şunları değiştir: `public/img/p/`, `public/img/s/`, `src/data/photos.mjs`, `tools/gorsel/`. Ürün adı, fiyat, metin ve yerleşim bu işin konusu değildir.

## 1. Ne üretiyoruz

| Dosya | Boy | Biçim |
|---|---|---|
| `public/img/p/{id}.webp` | 1000x1000 | saydam, sitede `#f2f2f4` üstünde durur |
| `public/img/p/{id}-s.webp` | 400x400 | aynısının küçüğü |
| `public/img/p/{id}--2.webp`, `--2-s.webp` | aynı | ikinci açı |
| `public/img/s/{ad}.webp` | 640x440 (`deals`, `gaming` 1100x800) | saydam, renkli karonun üstünde durur |
| `public/img/s/week-{ad}.webp` | 1200x1200 | dolu zemin, yazısız sahne |

`{id}` ürün kimliğidir, `src/data/copy.mjs` içinde yazar.

## 2. Görünüm kuralları

- **Açı:** Paket dik durur, önü bize bakar, en çok 20 derece döner. Eğik, yukarıdan, yamuk çekilmiş fotoğraf kullanılmaz.
- **Işık:** Yumuşak ana ışık sol üstten gelir, gölge sağa düşer. Yazının üstüne parlama binmez.
- **Kadraj:** Ürünün uzun kenarı karenin %88'ini doldurur, ürün ortadadır. `bitir.py` bunu kendisi yapar.
- **Yazı:** Etiket okunur. Pakette yazan ad ve miktar sitedekiyle aynıdır.
- **Kenar:** Hale, zemin kalıntısı, kesik kenar, el, raf, fiyat etiketi yoktur.
- **Sahne:** Tek renk ailesi, soldan pencere ışığı, yere değme gölgesi, gerçek boy oranı, en çok iki tür doğal aksesuar. Alt üçte bir sakin kalır, çünkü oraya beyaz yazı gelir. Görsele yazı gömülmez.

Sahne renkleri: ontbijt `#fcc338`, koffie `#d9a06c`, gaming `#7f63f4`, schoon `#9ed8c2`, muziek `#ff9d86`, kinderkamer `#8cc8ee`.

## 3. Kaynak ve lisans

- Yalnız açık lisans: CC0, CC BY, CC BY-SA, kamu malı. NC ve ND yasaktır.
- Kaynak siteler: Open Food Facts, Open Beauty Facts, Open Products Facts, Wikimedia Commons, Openverse. Mağaza ve üretici sitesinden izinsiz görsel alınmaz.
- Tedarikçi görseli yazılı izinle kullanılır.
- Üzerinde başkasının filigranı olan fotoğraf kullanılmaz, filigran silinmez.
- Yapay zekâyla ürün, etiket veya etiket yazısı üretilmez. Fotoğrafta olmayan yan yüz düz renkle kapatılır.
- Site 429 verirse bekle, sınırı dolanma. Commons isteklerini tek tek ve aralıklı yap.
- Her görselin `photos.mjs` satırı doğru olmalıdır: kaynak adresi, yazar, lisans, yapılan değişiklik, nl ve en açıklama. Mockup ise kayıtta açıkça "Mock-up" yazar. `kayit.py` bunu yapar.

## 4. Hangi yolu seçmeli

1. **Tedarikçi dosyası var mı?** Varsa bölüm 6.
2. **Temiz fotoğraf var mı?** Dik, net, doğru miktar, uzun kenar 800 piksel üstü. Varsa kesim yap (bölüm 7, `"tip": "foto"`).
3. **Fotoğraf kötü ama etiket düz ve okunur mu?** Buruşuk, eğik veya parlayan paket. Mockup yap (bölüm 7, `kutu`, `teneke`, `sise` ...).
4. **Doğru miktar yalnız başka boyda mı var?** Görseli değiştirme, günlüğe ve rapora yaz.
5. **Hiçbiri yoksa** eski görseli bırak, tedarikçiden iste.

Cihaz, ayakkabı ve oyuncakta mockup'a gitme, iyi fotoğraf ara. Dikdörtgen gövdeli basit cihazda `cihaz` tipi işe yarar (örnek `gopro-hero9`).

## 5. Kurulum

Python 3.13 gerekir. Blender ayrıca kurulmaz, `bpy` paketi yeter. Ekran kartı varsa kendiliğinden kullanılır; ürün yaklaşık 10 saniye, son kalite sahne 10-30 saniye sürer. Ekran kartı yoksa dakikalar sürer.

```bash
python -m venv C:/gorsel-venv
C:/gorsel-venv/Scripts/python -m pip install -r site/tools/gorsel/gereksinim.txt
export MILLE_GORSEL=C:/gorsel-is      # çalışma klasörü (IS). Yazmazsan sistemin geçici klasörü kullanılır
export PYTHONUTF8=1
cd site/tools/gorsel
```

Aşağıda `python` bu sanal ortamın Python'udur ve komutlar `site/tools/gorsel` içinden çalışır. Kullanılan ham fotoğraflar `kaynak/{id}/` klasöründedir (yayına girmez); IS boşken araçlar oradan okur. Yeni bir ürünü bitirince tarifteki `kaynak` dosyasını IS/{id}/ içinden `kaynak/{id}/` içine kopyala. İlk `model` kesiminde rembg, `isnet-general-use` modelini indirir (yaklaşık 170 MB).

## 6. Tedarikçi görseli geldi (tek komut)

1. Dosyayı `tools/gorsel/gelen/{id}.png` veya `.jpg` olarak koy.
2. `python uret.py --gelen {id}`
   Zemini siler, iki boyu yazar, ürünün geçtiği bütün sahneleri yeniden çizer, `gelen/{id}.kayit.json` taslağını bırakır.
3. Çıktıya bak: `python kontrol.py bak {id}`
4. Taslaktaki `DOLDUR` alanlarını izne göre doldur, sonra `python uret.py --gelen {id} --kaydet`

Bu yol eski mockup tarifinin yerine geçer. Eski tarif IS/{id}/onceki_tarif.json içinde durur.

## 7. Yeni veya kötü bir ürün görseli

**a. Aday bul.**
`python aday.py ara gotan-mie --kod 8710605091984` (barkod biliniyorsa en kesin yol)
`python aday.py ara gotan-mie --metin "go-tan mie 250g|go tan noodles" --kelime "mie|nood"`
IS/{id}/aday.jpg dosyasını aç, adayları gözle seç: önce doğru ürün ve miktar, sonra açı, sonra netlik. Puan yalnız sıralar.

**b. İndir.** `python aday.py al gotan-mie 2` (ikinci açı için sonuna `--no 2`). Dosya IS/{id}/ham.img olur. Komut kaynağı ve lisansı da yazar.

**c. Koordinat oku.** `python kontrol.py izgara gotan-mie` ızgaralı resmi verir. Yakın plan için `--alan x0,y0,x1,y1`. Tarifteki bütün noktalar ham fotoğrafın pikselidir.

**d. Tarif yaz:** `tarifler/{id}.json`

Fotoğraf kesimi:
```json
{"tip": "foto", "kesim": {"kaynak": "ham.img", "yontem": "beyaz", "esik": 250},
 "kayit": {"sourceUrl": "https://world.openfoodfacts.org/product/8002270506802"}}
```
`yontem`: `beyaz` (beyaz zemin), `model` (karışık zemin), `cokgen` (düz kenarlı ürün, en temiz sonuç), `saydam`. Diğer ayarlar `kesim.py` başında yazar.

Mockup:
```json
{"tip": "poset", "cm": [10, 4.6, 24], "yuz": "yuz.png", "don": 14, "egim": 6,
 "etiket": {"kaynak": "ham.img", "tur": "duz", "koseler": [[165,110],[1590,110],[1525,3900],[115,3900]], "boy_oran": 2.4, "boy": 2400, "keskin": 40, "duzey": [18, 232], "damga_sil": [[0.615, 0.27, 0.925, 0.358]]},
 "kayit": {"sourceUrl": "https://world.openfoodfacts.org/product/8710605091984", "ek": {"nl": "Datumstempel verwijderd.", "en": "Date stamp removed."}}}
```

| `tip` | Ne için | `cm` |
|---|---|---|
| `kutu`, `karton` | karton kutu, kapaklı içecek kartonu (`kapak`) | en, derinlik, boy |
| `vakum` | vakumlu kahve paketi | en, derinlik, boy |
| `poset` | cips, noodle poşeti (`yatay`: bantlar yanda) | en, kalınlık, boy |
| `teneke` | içecek kutusu (`ince`: slim) | çap, çap, boy |
| `tup` | karton boru | çap, çap, boy |
| `sise` | PET şişe (`profil`, `bel`, `sivi`) | çap, çap, boy |
| `cihaz` | dikdörtgen gövdeli aygıt (`parcalar`) | en, derinlik, boy |

`etiket.tur`: `duz` dört köşe ister (sol üst, sağ üst, sağ alt, sol alt). `silindir` en az iki halka ister: `[v, xsol, xsag, y, sehim]`. Kendine en yakın örnek tarifi kopyala: kutu `tonys`, vakum `de-aroma-rood`, poşet `gotan-mie`, teneke `cola-zero`, şişe `fanta-orange`, karton `gotan-kokosmelk`.

Köşeleri `python kontrol.py cizim {id}` ile fotoğrafın üstünde gör. Kaynak Commons ise `kayit` içine `author`, `license`, `licenseUrl` da yaz. Yeni ürünse `olculer.json` dosyasına gerçek boyunu (cm) ekle; `photos.mjs` içinde satırı yoksa önce satırı aç.

**e. Dene, bak, yaz.**
```bash
python uret.py --deneme gotan-mie     # siteye yazmaz, IS/gotan-mie/onizleme.jpg
python uret.py gotan-mie              # siteye ve photos.mjs'e yazar
python kontrol.py bak gotan-mie       # sitedeki hâli: 1000 ve 400 piksel, sağda mor zemin
```

## 8. Sahneler

`sahneler/{ad}.json` bir sahnedir. `python sahne.py --deneme week-koffie` hızlı deneme yapar (IS/sahne/week-koffie.png), `python sahne.py week-koffie` siteye yazar.

```json
{"boyut": [1200, 1200], "zemin": "#fcc338", "duvar": "#ffcb4b", "pencere": true,
 "kamera": {"gen": 44, "taban": 0.66, "egim": 9},
 "urunler": [
  {"id": "de-aroma-rood", "x": -14.5, "y": 0, "don": 16},
  {"id": "nutella", "x": 5.6, "y": -0.5, "kesit": 2.4}],
 "aksesuar": [{"tur": "cekirdek", "x": -13, "y": -6.2, "n": 46, "yayil": 3.6, "yayil_y": 1.2}]}
```

- Ölçüler cm'dir. `x` sağa, `y` arkaya artar. Ürün boyu `olculer.json` dosyasından gelir, elle büyütme.
- `gen` görünen genişliktir. Ürün kenara çok yaklaşırsa `sahne.py` UYARI yazar, o zaman `gen` değerini büyüt. `taban` ürünün oturduğu çizgidir: week sahnesinde 0,60-0,68, saydam vitrinde 0,86-0,92.
- `"saydam": true` vitrin görselidir (`zemin` yazılmaz). Gölge kenara doğru kendiliğinden erir.
- Mockup ürün gerçek 3B modeliyle, fotoğraf ürün kesimiyle girer. `kesit`: yuvarlak ürün 2, köşeli 6.
- Yukarıdan çekilmiş ürün (otobüs, küp) `golge_kutu` ve `egim` 21 ister, örnek `week-kinderkamer`. Tepeden çekilmiş robot süpürge duvara serilir, örnek `week-schoon`.
- Week kartında yalnız o koleksiyona ait ürün olur: koffie = moccamaster, de-aroma-rood, oatly-barista, lotus-speculoos; schoon = dyson-vis-nav, roomba-780; muziek = airpods-pro, airpods-max; ontbijt, kinderkamer ve gaming kendi kategorilerinden seçilir.
- Bir ürünün görseli değişince geçtiği sahneleri bul (`grep -l '"nutella"' sahneler/*.json`) ve yeniden çiz.

## 9. Bitirmeden önce

1. `python kontrol.py site` 0 hata vermeli.
2. Değişen her görseli 1000 ve 400 pikselde aç, sahneleri tam boy aç. Sor: Doğru ürün mü? Miktar aynı mı? Yazı okunuyor mu? Paket dik mi? Kenar temiz mi? Mor zeminde ürünün içinden mor görünüyor mu (delik)? Yanındaki kartlarla aynı ışık ve boyda mı?
3. `site` içinde: `node build.mjs --out=<geçici klasör>`, sonra `DIST=<o klasör>` ile `node tools/validate-catalog.mjs` ve `node --test test/site.test.mjs`.
4. `PROJE_NOTLARI.txt` dosyasına sonucu yaz.

**İyi örnek:** `de-aroma-rood`. Kaynak buruşuk ve parlayan bir paketti. Etiket düzleştirildi, doğru ölçülü pakete giydirildi, kayıtta mock-up olduğu yazıyor.
**Kötü örnek:** `heinz-ketchup`. Görüntü temiz ama kapağında başka bir sitenin filigranı var. Tedarikçi fotoğrafıyla değişmeli.

## 10. Sık hatalar

| Belirti | Çözüm |
|---|---|
| Kutunun yanında çizgi veya leke | `sol`, `sag`, `ust` için düz renk ver ya da `kenar_bulanik` |
| Mor zeminde ekran, cam veya metal gövdede delik | `"dolgu": true`; olmazsa `cokgen` |
| Beyaz ürün zeminle birlikte silindi | `esik` değerini 253'e çıkar ya da `ekle` çokgeni |
| Kenarda açık veya koyu çizgi | `kenar` değerini artır (1,2'den 3'e) |
| Kesimin içindeki yazı bulandı | `"kenar_temizle": false` |
| Silindir etiket yamuk | `halkalar` içindeki `y` ve `sehim`; `kontrol.py cizim` ile bak |
| Sahnede ürünün altında sert koyu leke | ürün satırına `"gecir": 0.65` ekle (gölgeden geçen ışık, varsayılan 0,5) ya da `golge_kutu` ölçülerini küçült |
| Loş fotoğrafta kum | `"gurultu": 9` |
| Etikette tarih damgası | `damga_sil` (yalnız düz zeminde, `[sol, üst, sağ, alt]` 0-1 oranı). Yaptığını `kayit.ek` ile yaz |
| "UYARI: 1,3 katından fazla büyütüldü" | kaynak küçük, daha büyüğünü ara |
| "ham.img yok" veya "ham0.img yok" | fotoğraf ne IS ne de `kaynak/{id}/` içinde var. Sahneler yine çizilir. Ürünü baştan üretmek için `photos.mjs` satırındaki kaynak fotoğrafı `aday.py al` ile indir ve IS/{id}/ altında tarifteki ada (`kaynak`) çevir |

## Tedarikçiden istenecek fotoğraflar

Önce Heinz ve Moccamaster çekimlerini isteyin. Her satır için bir orijinal fotoğraf yeterli. Ürün bütünüyle kadraja sığmalı, düz fonda ve filigransız olmalı. Ürünün uzun kenarı büyütme yapılmadan en az **1600 piksel** olmalı.

| Ürün, model ve miktar | İstenen açı | Neden |
|---|---|---|
| Heinz Tomato Ketchup, 1 şişe, 400 ml / 460 g | Tam önden, kapak aşağıda, miktar okunur | Mevcut kapakta filigran var. |
| Moccamaster KBG 741 AO, 1,25 L, 1 makine | Önden hafif çapraz, sürahi ve taban tam görünür. Model kodunu ayrıca doğrulayın. | Mevcut fotoğraf K741.64B modeline ait. |
| Dyson 360 Vis Nav, 1 robot | Alçak ön çapraz, yan duvar görünür | Tepeden çekimde gövde yüksekliği görünmüyor. |
| iRobot Roomba 780 AeroVac, 1 robot | Dyson ile aynı yükseklik ve açı, yazılar düz | Mevcut açıda yazılar ters kalıyor. |
| Philips Viva Collection Airfryer HD9220/00, beyaz, 1 cihaz | Önden hafif çapraz, yumuşak ışıkta | Parlama pişirme simgelerini örtüyor. |
| KitchenAid Artisan 5KSM175PSEER, Empire Red, 4,8 L çelik kâseli 1 mikser | Yandan hafif çapraz, kâsede oda yansıması olmadan | Parlak çelikte çevre görünüyor. |
| Nintendo Switch Lite, gri, 1 konsol | Tam karşıdan, ekran yansımasız | Ekranda çapraz parlama var. |
| Hot Wheels 2013 Chevy Camaro, 1:64, kırmızı, beyaz şeritli, siyah tekerlekli 1 araç | Ön çapraz, tampon altı görünür | Mavi hattın tampon sınırından ayrılması güç. |
| Birkenstock Boston, Taupe süet, 1 çift | Dış yandan, toka ve taban profili görünür | Üstten çekim taban kalınlığını göstermiyor. |
