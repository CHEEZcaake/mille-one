# Millé One mağaza: ortak teknik sözleşme

Bağımlılıksız statik site ve [SQLite deneme sunucusu](docs/SERVER.md). `node build.mjs` çıktıyı `dist/` klasörüne yazar. `--server` ile `dist-server/` ve HTTP veri katmanı kullanılır. Tarayıcı kodu saf ES modülüdür.
Diller: `nl` (varsayılan), `en`. Tüm para tutarları **tam sayı sent** olarak tutulur.

## Ürün kaydı

catalog.mjs PRODUCTS ve GIFTS dizilerini dışa aktarır. Her varyantın ayrı kaydı vardır. specs içindeki değerler metin veya {nl, en} nesnesidir. spec-labels.mjs her anahtar için SPEC_LABELS içinde iki dilde etiket sağlar.

- id ve cat küçük harf, rakam ve tek tireli URL parçalarıdır. id benzersizdir. brand, model ve variant dolu metin, specs içinde 4–10 özellik yer alır. Ölçülerde NL ondalık virgül ve uur, EN ondalık nokta ve h kullanır. Bluetooth, 802.11 ve HyperSmooth sürümleri özgün biçimini korur. specs.condition varsa nl ve en metinlerini içeren nesnedir.
- `goesWith` her üründe birlikte kullanılabilecek 0–6 farklı başka ürünün kimliğidir. `GIFTS` store.js içindeki storeGiftIds listesinin catalog.mjs üzerinden verilen adıdır. Liste normal fiyatı 10–300 € arasında olan 12–16 ürünün sıralı kimliklerini içerir. Satıcı durumu belirtilmiş ikinci el veya yenilenmiş ürünler ve market ürünleri hariçtir.
- gtin bilinmiyorsa null veya eksik olabilir. Değeri varsa baştaki sıfırları koruyan 8, 12, 13 veya 14 haneli metindir. Kontrol basamağı ve 14 haneye tamamlandığında benzersizliği sınanır.
- sourceUrl üretici sayfası veya üretici belgesidir. checkedAt ve priceCheckedAt araştırma gününü YYYY-MM-DD biçiminde gösterir. priceSourceUrl mağaza veya fiyat karşılaştırma kaydıdır. Kontrol tarihi, teklifin yayımlandığı veya stokta olduğu tarihi garanti etmez. Örnek fiyatlarda priceIsSample true, priceSourceUrl ve priceCheckedAt null olur. price KDV dahil pozitif tam EUR sentidir. list yalnız belgelenmiş, satış fiyatından yüksek üretici tavsiye fiyatı veya null olur.
- B1 fiyatları araştırma sırasında görülen tekliflerdir. Satıcı durumu specs.condition alanında yer alabilir. AirPods Max için başlangıç fiyatı, Red Bull için litre fiyatından hesaplanan tutar kullanıldı. unknown Millé One stok durumunun bilinmediğini belirtir. deal kampanyaya seçilebilirliği gösterir.
- stockStatus `unknown`, `in_stock` veya `out_of_stock` olur. condition `new`, `used` veya `refurbished` kodudur, new dışındaki kodlarda specs.condition da bulunur. conditionNote isteğe bağlı {nl, en} metnidir. sizes yalnız numaralı ürünlerde bulunur, boş liste ürünü satışa kapatır. Market ürünlerinde specs.volume veya specs.weight başlıktaki miktarla aynıdır. deal, express ve isNew boolean değerlerdir. best vitrin sıralamasında kullanılan 1–100 arası tam sayıdır.
- copy.mjs içinde COPY[id] yalnız nl ve en anahtarlarını içerir. Her dil için name ve desc dolu metin, tags metin dizisidir. Tarayıcı dizini name ve tags alanlarını tek dile indirger, model ve gtin alanlarını korur. Arama her iki biçimi destekler.
- photos.mjs içinde PHOTOS[id] en az bir kayıt içerir. file, sourceUrl, author, license, licenseUrl, changes ve alt zorunludur. alt.nl ve alt.en dolu metinlerdir. Değişiklik yoksa changes alanında bunu belirtin. Kaynak ve lisans bağlantıları HTTP(S) olmalıdır. NC ve ND ibareleri reddedilir. Ticari kullanım, düzenleme izni, atıf, kaynak doğruluğu ve dosya içeriği ayrıca insan denetimi gerektirir.

## B2 fiyat notları

Yenilenmiş Kindle ve HERO9 ile ikinci el PS5 ve Roomba için satıcı durumu belirtilmiştir. iPhone 15 Pro 128 GB Black Titanium bol’da stokta, Instax Mini 12 Pastel Blue NEBO’da stok dışı göründü. Bu kayıtlar Millé One stok teyidi sağlamaz. Xbox, AirPods Max, Echo Dot, MX Master ve Nerf sayfalarında satışa açık stok teyidi yoktur. Coca-Cola fiyatı 24 adetlik alımda bir kutu için geçerlidir ve depozito ayrıdır. Xenos mie fiyatı paket başınadır, asgari sipariş iki pakettir.

B2 örnek tutarlarının dayanakları aşağıdadır. Bunlar ilgili varyantın güncel NL satış teklifi olarak kullanılamaz.

| Ürün | Sınırlama |
| --- | --- |
| Roomba 780 | [Eski ikinci el ilanındaki](https://www.marktplaats.nl/v/witgoed-en-apparatuur/stofzuigers/m2444715712-irobot-roomba-780-robotstofzuiger-met-oplaadstation) 40 € yalnız arama dizininde görüldü. İlanın güncelliği doğrulanamadı. |
| JBL Flip 3 | [Mavi modelin geçmiş fiyatı](https://tweakers.net/pricewatch/458822/jbl-flip-3-blauw.html), turkuaz teyitsiz |
| HD9220 | [Eski fiyat](https://tweakers.net/pricewatch/1205423/philips-airfryer-hd9220-00.html) |
| Hot Wheels | [2013 COPO Camaro](https://www.marktplaats.nl/v/hobby-en-vrije-tijd/modelauto-s-overige-schalen/m2421942160-hot-wheels-13-copo-camaro-1-64), görseldeki seri teyitsiz |
| Kånken | [Açık mavi ve açık sarı](https://www.zalando.nl/fjaellraeven-kanken-unisex-rugzak-light-blue-light-yellow-f2544a00e-k13.html), görseldeki tonlar teyitsiz |
| Old El Paso | [İrlanda fiyatı](https://www.dunnesstoresgrocery.com/categories/meal-kits-%26-sauces/mexican-meal-kits-id-48437), aynı 500 g kutu |

Tony’s [180 g ürün kaydı](https://www.warenhuisgroningen.nl/product/Z4409409434391036) ve Conimex [95 g ambalaj kaydı](https://www.supermarktscanner.nl/product/438916/conimex-boemboe-sajoer-boontjes-95-g) GTIN kontrolünde kullanıldı. OneBlade Pro özellikleri [QP6510](https://www.philips.nl/c-p/QP6510_30/oneblade-pro) ve QP6520 için ortak tutuldu. Echo Dot ses bağlantıları [Amazon’un 2018 tanıtımında](https://www.aboutamazon.com/news/devices/amazon-devices-event-september-2018) yer alıyor.

G turunda [BRIO 30077-B](https://www.dezonnewijzer.com/product/brio-racewagen-blauw/) için 11,99 € ve [Dyson Iron/Fuchsia](https://www.mediamarkt.nl/nl/product/_dyson-supersonic-iron-fuchsia-1704225.html) için 397,77 € kaydedildi. Dyson yeni ürün fiyatı, satıcıda stok yok. İki fiyat da Millé One stok veya satış taahhüdü oluşturmaz. [Backend teslimi](docs/BACKEND.md) kalan örnekleri listeler.

## site/src/js/store.js (Codex): DOM kullanmayan saf fonksiyonlar
- `formatPrice(cents, lang)`: nl `€ 11,99`, en `€11.99`. Binlik ayırıcı dile uygun.
- `dealIds(products, now, n=6)`: o günün fırsat ürünleri. Yerel takvim gününe göre belirlenimci, uygun havuz altıdan büyükse varsayılan seçim döner. Yalnız `deal === true` onaylı ürünlerden seçer. `list` tek başına indirim başlatmaz.
- `dealEndsAt(now)`: yerel gece yarısı (Date).
- `priceOf(product, {products, now})`: `{price, regular, list, offPct, isDeal}`. offPct ve indirim sıralaması için taban `list ?? regular`. Her üründe regular normal satış fiyatıdır. Gün fırsatı, normal fiyattan en az %15 indirimdir. Birim fiyat sent olarak `Math.floor(regular * 85 / 500) * 5` ile 5 sentin katına aşağı yuvarlanır.
- Sepet `[{id, qty}]`, girdiyi değiştirmeyen `addLine(cart,id,qty=1)`, `setQty(cart,id,qty)`, `removeLine(cart,id)`. Satır başı en çok 10, qty<=0 satırı siler. `loadCart`, `saveCart` ve `totals` pozitif tam sayı adetli satırları ürün kimliğine göre birleştirip toplam adedi 10 ile sınırlar. Yerel `saveCart` son okumadan sonra başka bir yazma algılarsa false döndürür. Güncel sepet yeniden okunmalıdır. Bu denetim atomik değildir.
- Kupon nesnesinde `ok: false` varsa kod geçerli görünse de indirim uygulanmaz. Sipariş geçmişinde metin `nr` veya eski sayısal `id`, boş olmayan satırlar ve satır başına 1–10 tam sayı adet gerekir. Varsa tarih, tutar ve ödeme alanlarının biçimi de kontrol edilir.
- `totals(cart, products, {now, coupon, firstOrder, delivery:'home'|'pickup'})`: `{lines:[{product,qty,unit,lineTotal,isDeal}], count, subtotal, savings, discount, shipping, total, toFree}`. savings her birim için liste fiyatı (yoksa regular) ile satış fiyatı arasındaki pozitif farkı toplar. Kupon indirimi yalnızca discount alanındadır. Eve teslim 399, 2900 ve üzeri (kupon öncesi ara toplam, toFree da bu tutara göre) ücretsiz. `pickup` ücretsiz. Boş sepette teslimat 0. Katalogda olmayan ürün satırları yok sayılır.
- `validateCoupon(code, {firstOrder})`: `{ok, code, pct}`. Tek deneme kuponu: `MILLE10` (%10, en çok 2000 sent). Hem totals hem validateCoupon için firstOrder varsayılan olarak true. Kayıtlı sipariş varsa false gönderilir ve kayıtlı kupon da indirim sağlamaz. Büyük/küçük harf ve boşluk önemsiz.
- `searchProducts(products, query, lang)`: isim, marka, etiket, kategori, model ve GTIN alanlarına göre puanlı sıralama. Türkçe ı/i, ş, ğ ve Flemenkçe ë gibi işaretleri katlar, tek harf hatasını tolere eder (4+ harf). Ad, marka ve modelde boşluk ve tire farklarını, markada çoğul s ekini de tanır. Model ve GTIN alanlarında birebir eşleşme önceliklidir ve bu alanlara yazım düzeltmesi uygulanmaz. Boş sorgu boş dizi döner. Tam sözcük ve basit s çoğulu önceliklidir. Sözcük içi eşleşme en az 5 karakterde en düşük puanı alır. Tek sözcük tam etiketse kısmi etiketler ve sözcük içi sonuçlar elenir. Genel hediye araması (cadeau, gift, present, cadeau voor hem, kado, kados, kadootje, cadeau voor mijn zus) mevcut ürünleri GIFTS sırasıyla döndürür. `cadeau onder 25 euro` ve `gift under 25` gibi sorgularda günlük fırsatlar dahil satış fiyatı belirtilen tutardan düşük olanlar aynı sırayla döner. Çocuk hediyelerinde çocuk etiketleri kullanılır. NL ve EN eş anlamlıları birleştirilir. for, voor, met, een, the, a, de ve het atlanır. Yazım düzeltmesi yalnız katalogda doğrudan karşılığı olmayan, rakamsız kelimelerde denenir. Güçlü eşleşmede tek bir bilinmeyen rakamsız kelime atlanabilir.
- Ürünlerde `alt: {name, tags}` varsa seçili dilde sonuç çıkmadığında arama öteki dilde yinelenir. Sorgu ve alanlar aynı biçimde sözcüklere ayrılır, parantez ve noktalama sonucu değiştirmez. Marka ve tam ad ilk sıradadır.
- `saleState(product, live)`, `lineBlock(product, size)`, `skuOf(id, size)`, `splitSku(sku)`: satış durumu ve numaralı satır kimliği. `parseAmount(text)`, `unitPrice(cents, amount)`: litre ve kilo fiyatı.
- `filterSort(products, {cats, brands, conditions, min, max, onlyDeals, onlyExpress, onlyNew, sort:'relevance'|'price-asc'|'price-desc'|'discount'|'name'}, {products, now, lang})`.
- `validateAddress(form, { pickup = false } = {})`: alan adı -> hata kodu (`required`, `email`, `postcode`, `phone`, `houseNumber`, `street`, `city`). Alanlar: `name,email,phone,postcode,houseNumber,street,city`. Posta kodu Hollanda biçimi (`1012AB`, `1012 ab`). Telefon isteğe bağlı. Ev numarası rakamla başlar. Sokak ve şehir en az ikişer harf içerir. `pickup: true` yalnız name, email, postcode ve girilmişse phone alanlarını denetler.
- `normalizePostcode(s)`: `'1012 AB'` ya da `null`.
- `createStorage(backend)`: `localStorage` benzeri nesneyle `loadCart/saveCart/loadFavs/toggleFav/loadOrders/addOrder/loadPostcode/savePostcode/loadCoupon/saveCoupon`. loadOrders yalnızca boş olmayan ve her satırında geçerli bir metin kimliği bulunan lines dizilerini kabul eder. Bozuk JSON, kapalı depolama ve kota hatasında çökmez. Anahtarlar `mille.cart.v1`, `mille.favs.v1`, `mille.orders.v1`, `mille.postcode.v1`, `mille.coupon.v1`. `addOrder(order)` ve `loadOrders()` isteğe bağlı `eta` (ISO tarih metni), `pay` ve `point` alanlarını olduğu gibi korur. Eski kayıtlar için bu alanlar tanımsız kalır.

## Denetimler

Komutlar site/ içinden Node 26 ile çalıştırılır. Harici npm paketi gerekmez.

- `node tools/validate-catalog.mjs` üç veri modülünü yükler. Hatalarda çıkış kodu 1 olur. Dışa aktarılan `validate(products, copy, photos)` hata metinleri dizisi döndürür.
- `node --test test/store.test.mjs test/catalog.test.mjs test/site.test.mjs` mağaza mantığını, doğrulayıcıyı ve mevcut dist çıktısını sınar.
- `node --test test/overflow.test.mjs` mevcut dist klasörünü geçici yerel porttan sunar. Chrome veya Edge gerekir. Gerekirse CHROME_PATH ile çalıştırılabilir dosyayı belirtin. Geçici profilde ilk ürün sepete eklenir. İki dilde ana sayfa, ilk kategori, ilk ürün, sepet, ödeme ve yardım 320–1920 px arasında 14 genişlikte taranır. Süre sınırı 60 saniyedir.
- Taşma raporunda yol, öğe ve piksel genişlikleri bulunur. Bilinçli görsel kırpma ve satır sınırları da raporlanabilir. Ölçümler görsel incelemenin yerini tutmaz.
