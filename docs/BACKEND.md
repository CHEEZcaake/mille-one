# Millé One | Backend teslimi

Yerel statik önizleme ve GitHub Pages tarayıcı deposunu kullanır. [Sunuculu önizleme](SERVER.md) SQLite ve misafir oturumlarıyla çalışır. [OpenAPI 3.1](openapi.yaml) dosyası `/api/v1` sözleşmesini YAML’ın JSON alt kümesiyle tanımlar. Bu belge ayrıca gerçek ödeme, stok ve üyelik için kalan işleri açıklar.

## Proje ve derleme

Node.js 22.16+ ile `site/` içinde çalışın. `node tools/validate-catalog.mjs` veriyi denetler. `node build.mjs` hedefi silip `dist/` oluşturur. `npm run start:server` ayrı `dist-server/` çıktısını kullanır. `node --test` mevcut çıktıyı okur. `DIST=preview` çıktı dizinini, `WIDTHS=320,360` Chrome taşma testinin genişliklerini seçer.

- `src/data/` içinde katalog, çeviriler, görsel kayıtları ve mağaza ayarları bulunur. `public/` statik dosyaları, `src/templates/` HTML’i, `src/css/` stilleri içerir.
- `src/js/store.js`, `card.js` ve `app.js` tek pakete girer. Üst düzey adları benzersiz tutun. `test/` kaynak, sözleşme ve derlenmiş sayfa testlerini içerir.
- `GET /products` ve `/products/{id}` ham `catalog.mjs` kayıtlarını döndürür. Derleme bu kayıtlara `COPY[id][lang]` ve görselleri ekler. Tarayıcıdaki daraltılmış ürün dizininde `name`, `tags` ve `short` yerelleştirilmiştir. API kayıtlarını kimlikle eşleyin. `GET /search?q=...&lang=nl` aynı dilde arar. Ürün ayrıntısı değişince statik sayfaları yenileyin.

## Veri katmanı

`createStorage(backend)` yerel modda localStorage açar, erişim engelliyse bellek kullanır. Sunucu modunda `src/js/remote.js` içindeki `createRemoteStorage()` aynı `createStoreRepository` arayüzünü sağlar. `GET /state` ilk görünümü tek yanıtta getirir. Yazmalar sırayla uygulanır. Çakışmada sunucu verisi tekrar okunur.

| Bugünkü anahtar | Değer | API karşılığı |
| --- | --- | --- |
| `mille.cart.v1` | `[{id, qty}]` | GET ve PUT /cart |
| `mille.favs.v1` | Ürün kimlikleri | GET ve PUT /favorites |
| `mille.coupon.v1` | Kod veya null | GET, PUT ve DELETE /cart/coupon |
| `mille.postcode.v1` | `1234 AB` veya null | GET /account ve POST /delivery |
| `mille.orders.v1` | En yeni sipariş ilk sırada | GET ve POST /orders |
| `mille.seen.v1` | Son bakılan kimlikler | Cihazda kalır, uç nokta yok |
| `mille.checkout` (sessionStorage) | `{delivery, point, pay}` | Sekmede kalır, sipariş sonrası silinir. Ad ve adres yazılmaz |
| `mille.compare.v1` | Karşılaştırılan kimlikler | Cihazda kalır, uç nokta yok |

`ready` ilk oturum verisini yükler. Arayüz ilk okumadan önce bunu beklemeli veya yükleme sonunda yenilenmelidir. `read(name)` son yerel kopyayı, `save(name, value)` eşzamanlı başarı bayrağını döndürür. Yazmaları sıraya alın, ağ hatasında kopyayı düzeltip arayüzü bilgilendirin. Bu metotlara Promise döndürmeyin. `placeOrder(order, form)` asenkrondur. Yerelde yalnız sipariş özetini saklar. API’de bekleyen yazmaları tamamlayıp formdan yalnız Checkout alanlarını gönderin. Posta kodunu normalize edin. Eski yerel siparişleri sunucuya aktarmayın.

Yerel sepet son okumadan sonra değişmişse `saveCart` false döndürür. Sepeti yeniden okuyup değişikliği güncel satırlara uygulayın. localStorage okuma ve yazmayı tek işlemde birleştiremez. Sunucuda iki sekmenin birbirinin değişikliğini silmesini önlemek için sepet sürümünü yazma sırasında atomik olarak denetleyin.

## Stok, ürün durumu ve numara

- `stockStatus` değerleri: `unknown`, `in_stock`, `out_of_stock`. `saleState(product, live)` sayfaların, kartların ve sepetin ortak satış durumunu üretir. Önizlemede `unknown` ürün denenebilir, `--live` derlemesinde satışa kapalıdır. Yapılandırılmış veride bilinmeyen stok için `availability` yazılmaz. `missingForLaunch` stoğu bilinmeyen ürün kaldığı sürece yayını durdurur.
- `condition` dilden bağımsızdır: `new`, `used`, `refurbished`. Etiket `i18n.mjs` içindeki `cond_*` metinlerinden gelir. Yeni olmayan her üründe `conditionNote` satılan parçanın doğrulanmış kusurlarını ve kutu içeriğini nl ve en olarak taşır, boşken yayın durur. `ownPhoto` yalnız fotoğraflar satılan parçanın kendisine aitse true yapılır, false iken yayın durur.
- Numaralı üründe `sizes: [{ size, stockStatus }]` bulunur. Boş liste numaraların doğrulanmadığını gösterir ve ürünü satışa kapatır. Numara ürün sayfasında seçilir, karttaki + ürün sayfasına götürür. Sepet ve sipariş satırında kimlik `urun~numara` olur, örneğin `birkenstock-boston~42`. Her numara ayrı stok kodu ve ayrı satırdır. Ürünün kendi `stockStatus` değeri `out_of_stock` ise bütün numaralar kapanır. `lineBlock(product, size)` ham katalog kaydıyla da çalışır ve canlı kuralları uygular. Sunucu numarasız, bilinmeyen veya stokta olmayan satırı reddetsin.
- Statik sayfa stoğu derleme anına aittir. Stok değişince sayfaları yenileyin ve `POST /orders` sırasında yeniden denetleyin.

## Sepet, fiyat ve ödeme için üretim hedefleri

1. Aynı ürün tek satırdır. `setQty` en çok 10 kabul eder, 0 satırı siler. API’ye yalnız 1–10 tam sayı gönderin. Silmek için satırı PUT listesinden çıkarın. Sunucu tekrarlı, bilinmeyen veya stok dışı ürünleri reddetsin.
2. Sunucu `GET /products/{id}/price`, `GET /cart/totals` ve sipariş sırasında fiyatı KDV dahil EUR sentiyle hesaplasın. `dealIds` katalog sırasını ve kategorileri kullanarak her gün en fazla altı `deal:true` ürünü seçer. Bugün tarayıcı saati kullanılır. Üretimde Europe/Amsterdam gece yarısını esas alın. Birim fiyat `Math.floor(price * 85 / 500) * 5` olur. Normal fiyatın %85’ini aşağı yönde 5 sentin katına yuvarlayın. Böylece indirim en az %15 olur. Örneğin 109 sentlik Fanta 90 sente iner. `list` yalnız karşılaştırma içindir. `savings` toplamdan tekrar düşülmez.
3. `MILLE10` boşluk ve harf büyüklüğünden bağımsızdır. İlk siparişte fırsatlar sonrası ara toplamın %10’u en yakın sente yuvarlanır, üst sınır 2.000 senttir. Hakkı sunucuda tek işlemde doğrulayın. Kupon öncesi ara toplam 2.900 sentten düşükse dolu sepete 399 sent kargo ekleyin. Teslim noktasından alım ücretsizdir.
4. `GET /cart/totals?delivery=home` veya `delivery=pickup` ile tutarı alın. `POST /delivery` yalnız `postcode` ve `delivery` alır. Bölgeyi ve taşıyıcı takvimini doğrulayıp uygun noktaları, tahmini tarihi ve toplamları döndürür. `POST /orders` sırasında pickup için seçilen `point` kimliğinin hâlâ o bölgeye uygun olduğunu doğrulayın. Bugünkü tahmin tüm ürünler express ise 1, aksi halde 3 teslim günüdür. Saat 23.00 kesimini ve tatilleri taşıyıcıyla kesinleştirin.
5. `POST /orders` için deneme başına tek `Idempotency-Key` kullanın. Tekrarda aynı sonucu döndürün. Son gösterilen teklifi oturumda tutun. Fiyat, stok veya teslimat değişirse 409 ile yeniden onay isteyin. Stoku atomik ayırın, sipariş numarasını ve değişmez fiyat dökümünü sunucuda üretin.
6. iDEAL, kart ve sonradan ödeme için sağlayıcının ödeme sayfasına yönlendirin. Arayüzde PayPal seçeneği de var. İmzalı webhook bildiriminde tutar, para birimi ve siparişi doğrulayın, tekrarlı olayları tek kez işleyin. Dönüşte `GET /orders/{nr}` ile durumu okuyun. Ödeme veya geçerli yetkilendirme kesinleşince başarı gösterip sepeti temizleyin. Beklemede başarı döndürmeyin. İptal ve zaman aşımında rezervasyonu çözün.

Checkout alanlarının başındaki ve sonundaki boşlukları temizleyin. `normalizePostcode` ile örneğin `1012 ab` değerini `1012 AB` biçimine dönüştürün. İsteğe bağlı telefondan boşluk, parantez, nokta ve tireleri kaldırın. Doluysa başta isteğe bağlı + ve 7–15 rakam kabul edilir. Ev teslimatında sokak ve şehir en az ikişer harf içermeli, kapı numarası rakamla başlamalıdır. Teslim noktasında bu üç adres alanını göndermeyin. Sunucuda aynı kuralları yeniden uygulayın.

Misafir için ilk sepet okumasında oturum oluşturup çerezi yanıtla verin. `GET /cart/coupon` yanıtında `ok` false ise kod dolu olsa bile adaptörde etkin kuponu null tutun. Başarılı sipariş geçmişini yüklerken bekleyen ve başarısız ödemeleri ilk sipariş olarak saymayın.

## Hesap, güvenlik ve gizlilik

Misafir sepetini oturuma bağlayın. POST /session ile girişte kimliği yenileyin, DELETE /session ile geçersiz kılın. Her istekte sahipliği denetleyin. HTTPS, Secure, HttpOnly, SameSite=Lax ve Path=/ ayarlı oturum çerezi kullanın. Yazma işlemlerinde CSRF koruması, istek sınırları ve sunucu doğrulaması uygulayın. Kart verilerini, sırları ve oturum kimliklerini tarayıcı deposuna veya günlüğe yazmayın. [OWASP oturum rehberi](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)

İşleme amaçlarını, hukuki dayanakları, alıcıları ve saklama sürelerini belgeleyin. Gizlilik bildirimini ve erişim, düzeltme, silme taleplerinin sürecini hazırlayın. Çerezlerle birlikte localStorage kullanımını da açıklayın. İzleme teknolojilerini önceden onay alınana kadar kapalı tutun. Ret ve izni geri çekme seçenekleri sunun. [Hollanda AVG rehberi](https://business.gov.nl/regulations/protection-personal-data/) ve [çerez kuralları](https://business.gov.nl/regulations/cookies/)

## Yayın kontrolü

- [ ] `src/data/site.mjs` içinde COMPANY ticaret unvanı, adres, KVK ve btw numarası, e-posta ve telefon doğrulandı. Müşteri hizmetleri, iade ve şikâyet süreci hazır.
- [ ] Satış koşulları ve gizlilik sayfaları NL ve EN dillerinde hazır. Alt bilgi ve ödeme adımındaki bağlantılar doğru dilde açılıyor.
- [ ] Sunucu siparişi döndürdüğünde onay ekranında teslimat adresi veya teslim noktası, her satırın adedi, birim fiyatı ve satır toplamı sipariş kaydından gösteriliyor.
- [ ] PICKUP_POINTS gerçek sözleşmeli noktalarla eşleşiyor. Adresler, çeviriler ve teslim süreleri doğrulandı.
- [ ] Marka ve ürün görseli izinleri, lisanslar ve atıflar denetlendi.
- [ ] Her örnek fiyat gerçek teklifle değiştirildi. `priceSourceUrl` ve `priceCheckedAt` dolduruldu. `priceIsSample` true olan tek bir ürün bile `--live` derlemesini durdurur.
- [ ] `src/data/site.mjs` içindeki `PHOTOS_TO_REPLACE` boş. Heinz kapağındaki filigran nedeniyle `heinz-ketchup` için temiz tedarikçi görseli gerekiyor. `moccamaster` için de doğrulanmış ürün fotoğrafı gerekiyor. Her iki ürün için iki boyutu ve `photos.mjs` kaynak bilgilerini doğruladıktan sonra kimliği listeden kaldırın. Listede kalan her kimlik `--live` derlemesini durdurur.
- [ ] Fiyat ve stok kaynağı bağlandı. `unknown` stokla satış kapalı. Dyson ve Instax Mini 12 Pastel Blue kaynak mağazalarında stok dışı. İkinci el PS5 ilanının hâlâ geçerli olduğunu doğrulayın. Örnek fiyatlı ürünler doğrulanana kadar satıştan çıkarıldı.
- [ ] Ödeme sağlayıcısı, oturum, başarılı ve başarısız ödeme, tekrar bildirim, iade ve stok yarışları test edildi. Ancak bundan sonra BACKEND_READY true yapıldı.
- [ ] `--live` için `--origin` zorunlu ve HTTPS olmalı. Gerçek alan adıyla `node build.mjs --live --origin=https://example.org` çalıştırıldı. Eksik mağaza bilgileri yayın derlemesini durdurur. Genel sayfalarda varsayılan noindex’in kalktığı, robots, sitemap ve canonical adresleri kontrol edildi.

**Örnek fiyatlar** — `lays-naturel`, `lotus-speculoos`, `ulker-cikolata`, `jbl-flip-3`, `airfryer`, `hot-wheels-camaro`, `kanken`, `oldelpaso-fajita`, `roomba-780`. Güncel liste için `PRODUCTS.filter(p => p.priceIsSample)` kullanın.
