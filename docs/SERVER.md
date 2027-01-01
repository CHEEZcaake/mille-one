# Millé One deneme sunucusu

## Yerelde başlatma

Node.js 22.16 veya daha yeni bir sürüm kullanın. Projeyi Node 26 ile sınadık. Uygulama [Node.js SQLite](https://nodejs.org/api/sqlite.html) kullanır. Paket yüklemek gerekmez.

```sh
npm run start:server
```

[Mağazayı açın](http://127.0.0.1:4180/en/). [Durum yanıtı](http://127.0.0.1:4180/api/v1/health) içinde `mode` değeri `preview` olmalı. Ürünü sepete ekleyin, sayfayı yenileyin ve aynı tarayıcıdan favorilerinizi kontrol edin. Ödeme denemesinde kurgusal bilgiler kullanın.

Başlangıçta `build.mjs --server` ayrı `dist-server/` dizinini yeniler. `server.mjs` yalnızca bu dizini ve `/api/v1` yollarını sunar. Veritabanı ilk çalıştırmada açılır. `server/schema.sql` sürümü `PRAGMA user_version` ile denetlenir. Bilinmeyen sürümde uygulama durur. Yeni şema için bir sonraki sürümün geçişini `server/database.mjs` içine ekleyin ve önce yedek alın.

## Sunucuya taşırken

1. Sunucuda tek uygulama süreci ve yerel, kalıcı bir disk ayırın. SQLite dosyalarını yeniden derlenen dizinlerin ve Git çalışma ağacının dışında tutun. Veri ve yedek dizinlerini yalnız servis hesabına açın. Örnek ayarlar aşağıda.
2. Depo kökünde `.env.example` örneğinden `.env` oluşturun veya servis yöneticisinde aynı değerleri tanımlayın. Alan adını gerçek HTTPS adresiyle değiştirin. `PUBLIC_ORIGIN` sonunda eğik çizgi ve yol bulunmamalı.
3. `npm run build:server` çalıştırın. Servis yöneticisinde çalışma dizinini depo kökü, başlatma komutunu `node --env-file-if-exists=.env server.mjs` yapın. Süreci ayrı ve yetkisiz bir kullanıcıyla çalıştırın. Sunucu saati Europe/Amsterdam olarak ayarlanır.
4. HTTPS ters vekilinde tüm yolları `127.0.0.1:4180` adresine yönlendirin. Dış `Host` değerini koruyun. `X-Real-IP` değerini gerçek istemci adresiyle **üzerine yazarak** ayarlayın. `/api/` yanıtlarını önbelleğe almayın. Günlüklere çerez, istek gövdesi veya kimlik bilgisi yazmayın. Uygulama sadece yerel ağ arayüzünde dinler.
5. Sağlık yanıtını, ayrı tarayıcı profillerinin farklı sepetlerini, yeniden başlatma sonrasını ve HTTPS çerezini sınayın. Bu hâlâ bir deneme ortamıdır. Gerçek siparişler için [yayın listesini](BACKEND.md#yayın-kontrolü) tamamlayın.

```dotenv
PORT=4180
PUBLIC_ORIGIN=https://shop.example.org
DATABASE_PATH=/var/lib/mille-one/mille.sqlite
BACKUP_DIR=/var/backups/mille-one
```

## Saklama ve silme

| Veri | Nerede ve ne kadar tutulur |
| --- | --- |
| Sepet, favoriler, kupon, posta kodu | SQLite misafir oturumunda, oluşturulduktan sonra 30 gün |
| Deneme siparişi | Aynı oturumda ürünler, sunucu fiyatları, teslimat ve ödeme yöntemi, zaman ve durum |
| İletişim alanları | İstek sırasında doğrulanır. Ad, e-posta, telefon ve açık adres veritabanına yazılmaz. Tekrar kontrolü için anahtarlı özet tutulur |
| Karşılaştırma ve son görüntülenenler | Cihazdaki tarayıcı deposunda |
| Teslimat, ödeme ve nokta seçimi | İlgili sekmenin oturum deposunda |

Tarayıcı HttpOnly misafir çerezini taşır. Sunucuda yalnız anahtarın özeti bulunur. HTTPS üzerinde `__Host-mille` Secure çerezi, HTTP yerel testte `mille-local` kullanılır. Çerez silinirse eski oturuma geri dönülemez. Oturum süresi dolunca erişim kapanır. Temizleme başlangıçta ve saatte bir silme işlemi yapar. `DELETE /api/v1/session` mevcut oturumu ve bağlı deneme siparişlerini siler. Ayrı yedeklerin saklama süresini işletmeci yönetir.

Eski localStorage sepetleri ve siparişleri sunucuya taşınmaz. Hesapla giriş ve cihazlar arasında eşitleme yoktur. Ödeme veya stok rezervasyonu yapılmaz. Aynı denemeye ait istekler tek `pending` kaydına bağlanır. Sepet ve kupon korunur.

## API ve tutarlılık

[OpenAPI](openapi.yaml) ve `server/api.mjs` yolları tanımlar. `GET /api/v1/state` oturum açar ve son görünümü verir. Güncellemede aynı köken, JSON, `X-Mille-Request: 1` ve tırnaklı son sürümle `If-Match` zorunludur. Yanıtın `ETag` başlığı yeni sürümdür. Çakışmada 409 döner. İstemci eski yazma sırasını iptal edip veriyi tekrar okur. Sipariş için ayrıca `Idempotency-Key` ve son gösterilen EUR sent tutarıyla `X-Mille-Total` kullanılır. Sunucu ürün, numara, stok durumu, kupon, kargo ve tutarı tekrar doğrular. İstek gövdesi 32 KiB ve API hızı IP başına dakikada 180 istekle sınırlıdır.

## Yedekleme ve geri yükleme

```sh
npm run db:backup
```

Komut çalışan veritabanından yeni bir kopya oluşturur ve bütünlük ile dış anahtarları denetler. Dosya adı çıktıda görünür. Sunucuda düzenli yedekleme, erişim denetimi ve şifreli haricî kopya planlayın. Açık veritabanında yalnız `.sqlite` dosyasını kopyalamak son WAL kayıtlarını atlayabilir.

Geri yüklemede servisi durdurun. `DATABASE_PATH` için daha önce kullanılmamış bir dosya seçin. Önceki dosyayı ve yan dosyalarını koruyun. Aşağıdaki örnekte yolu gerçek yedekle değiştirin.

```sh
npm run db:backup -- --restore /var/backups/mille-one/yedek.sqlite
```

Komut mevcut dosyanın üzerine yazmaz. Doğrulama başarılı olduğunda yeni yolla servisi başlatın. Eski bir yedeğin silinmiş deneme kayıtlarını yeniden içerebileceğini hesaba katın.

## Denetim

```sh
node build.mjs
node build.mjs --pages
npm run build:server
node --test
```

HTTP testleri geçici SQLite dosyaları ve yerel portlar kullanır. Yerleşim testi için Chrome veya Edge gerekir. Sunucuya veya GitHub Pages'e dağıtım yapılmaz.
