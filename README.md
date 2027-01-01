# Millé One web mağazası

Hollanda için iki dilli (NL, EN) mağaza ve SQLite ile çalışan deneme sunucusu. Node.js 22.16+ gerekir. Harici npm paketi yok.

```
node build.mjs            dist/ klasörünü üretir
node build.mjs --pages    dist-pages/ klasöründe GitHub Pages demosunu üretir
node serve.mjs            http://localhost:4173 (PORT ve DIST ortam değişkenleri)
npm run start:server      http://127.0.0.1:4180 (SQLite ve API)
npm run db:backup         çalışan veritabanının doğrulanmış yedeği
node --test               bütün testler
node build.mjs --live --origin=https://alanadi.nl    yayın derlemesi
```

`dist/` her derlemede silinip yeniden yazılır. İçinde elle değişiklik yapmayın.

## GitHub Pages

[Herkese açık demo](https://cheezcaake.github.io/mille-one/) için Pages kaynağı `gh-pages` dalının köküdür. Güncellemek için `node build.mjs --pages` ve `node --test test/pages.test.mjs` çalıştırın. Ardından yalnızca `dist-pages/` içeriğini `.nojekyll` dahil bu dala gönderin. `main` dalını güncellemek tek başına demoyu değiştirmez.

Demo, `/mille-one/` altında çalışır. Sipariş ve ödeme sayfaları oluşturulmaz. Arama motorları için `noindex` kullanılır. Gerçek mağazanın yayın kontrolleri ayrı tutulur.

## Klasörler

| Yol | İçerik |
|---|---|
| `src/data/catalog.mjs` | Ürünler, fiyatlar, kategoriler. Fiyatlar sent cinsinden |
| `src/data/copy.mjs`, `cats.mjs` | Ürün ve kategori metinleri, iki dil |
| `src/data/i18n.mjs` | Arayüz metinleri: `anahtar: ['NL', 'EN']` |
| `src/data/site.mjs` | Şirket bilgileri, teslim noktaları, yayın kapısı |
| `src/data/photos.mjs`, `logos.mjs` | Fotoğraf ve logo kaynakları, lisansları |
| `src/templates/` | Sayfa şablonları (derleme sırasında HTML üretir) |
| `src/js/store.js` | Sepet, fiyat, kupon, arama ve veri katmanı. Ekran kodu yok |
| `src/js/card.js` | Ürün kartı. Hem derlemede hem tarayıcıda kullanılır |
| `src/js/app.js` | Tarayıcıdaki ekran davranışı |
| `src/css/site.css` | Bütün biçem. Renkler ve ölçüler dosyanın başındaki değişkenlerde |
| `public/` | Olduğu gibi kopyalanır. `img/` sürüm numaralı klasöre gider |
| `tools/gorsel/` | Ürün görseli üretim araçları, anlatımı `docs/GORSEL_REHBERI.md` |
| `docs/BACKEND.md`, `docs/openapi.yaml` | Sunucu tarafının sözleşmesi |

## Kalıcı veri ile çalışmak

`npm run start:server` ayrı bir `dist-server/` üretir. İlk açılışta `var/mille.sqlite` oluşturulur. Sepet, favoriler, kupon, posta kodu ve ödeme bekleyen deneme siparişleri 30 günlük misafir oturumuna bağlıdır. Tarayıcıdaki karşılaştırma listesi ve son görüntülenenler cihazda kalır. Önceden kaydedilmiş yerel siparişler sunucuya gönderilmez.

Sunucuda deneme için kurgusal bilgiler kullanın. Ödeme, stok rezervasyonu, üyelik girişi ve gönderim bağlı değildir. Veri klasörünü, ortam dosyasını ve yedekleri herkese açık Git deposunun dışında tutun. [Sunucu kurulumu ve geri yükleme](docs/SERVER.md) ile [API sözleşmesini](docs/openapi.yaml) inceleyin.

`npm start` ve GitHub Pages statik modda kalır. Bu modlar SQLite'a bağlanmaz.

## Yayına çıkmadan önce

`node build.mjs --live`, gerçek alan adı (`--origin=https://...`) verilmeden ve `src/data/site.mjs` içindeki şu alanlar dolmadan durur: ticaret unvanı, adres, KVK, btw, e-posta, telefon, teslim noktası adresleri ve `BACKEND_READY`. Örnek fiyatlı ürün (`priceIsSample: true`) veya `PHOTOS_TO_REPLACE` listesinde görsel kaldıysa da durur. `--live` olmadan yapılan derleme arama motorlarına kapalıdır.

Ayrıca tamamlanması gerekenler:

- `catalog.mjs` içinde `priceIsSample: true` olan ürünlerin gerçek satış fiyatı
- Gizlilik, iade ve satış koşulları metinlerinin hukuki kontrolü
- Satılacak markalar için tedarikçi veya bayi anlaşması ve görsel kullanım izni
- `/credits/` sayfası: lisansları kaynak belirtmeyi zorunlu kılan fotoğraflar kullanıldıkça kalmalı
