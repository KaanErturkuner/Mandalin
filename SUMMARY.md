# Mandalin

iPhone ve iPad için Mandalin uygulaması. TestFlight üzerinden EAS Build ile derlenir; Expo Go artık kullanılmaz. Masaüstü [Nashi](https://github.com/orkunisitmak/nashi-app) (MIT, Orkun Işıtmak ve katkıda bulunanlar) kataloğundan esinlenir: dosya seç, dönüşüm çarkına dokun, kırp, işaretle, ilerlemeyi gör. Web veya sosyal medyadan indirme yoktur.

Sürüm: **1.2.0** (`app.json` içinde `expo.version`, `package.json`, `package-lock.json` ve `modules/mandalin-media/package.json` aynı). Paket adı `com.kaanert.mandalin`. Expo proje adı `nashi-mobile`, sahibi `kaanert`, `extra.eas.projectId` değişmedi. `runtimeVersion` politikası `appVersion` olarak kaldı; 1.2.0 yeni bir çalışma zamanı sürümü olduğu için 1.1.0 OTA güncellemeleri 1.2.0 derlemesine uygulanmaz (yerel kod değişti, bu beklenen davranış).

## 1.2.0’da düzeltilenler

| # | İstek | Ne yapıldı |
| --- | --- | --- |
| 1 | Ad ve logo | Ana sayfadaki “Nashi” yazısı ve eski simge kaldırıldı; ekranda **Mandalin** ve `assets/brand/mandalin-logo.png` kullanılıyor. Splash (`splash-icon.png`) ve uygulama simgesi (`icon.png`) zaten Mandalin maskotu. Hakkında ekranında MIT atfı (Nashi, Orkun Işıtmak) korundu. |
| 2 | PDF → PPTX / PNG / JPG / DOCX | Aşağıdaki “PDF motoru hatası” bölümüne bakın. PDFKit ile yerel sayfa çizimi; PPTX ve DOCX paketleri JS’te, sıfır bağımlılıkla (`fflate`) üretiliyor. |
| 3 | HEIC, TIFF, BMP çıktısı | ImageIO ile HEIC ve TIFF; BMP elle yazılıyor (ImageIO’nun iOS’ta BMP yazma desteği doğrulanamadı). **AVIF gizlendi**: iOS 17+ yazma desteği bu makinede doğrulanamadı ve hedef sürüm 16.4. |
| 4 | Videodan GIF | Yerel kodda kare başına hata toleransı: bozuk kare bir öncekini tekrarlar, ilk kare yakın zamanlara da bakar. En fazla 96 kare, 8 sn, 12 kare/sn. Dikey ve HEVC videolar için `appliesPreferredTrackTransform`. Hata olursa dosya atlanır, iş yine biter. |
| 5 | Kırp, hız, böl, sansürle | Yeni “Video düzenleyici” ekranı. Kırpma: zaman çizelgesinde iki tutamaç; hızlı (kopyala) veya hassas (yeniden kodla) mod. Hız: 0,25x, 0,5x, 1x, 1,5x, 2x, 4x çipleri; ses perdesi korunur (`AVAudioTimePitchAlgorithm.spectral`). Böl: oynatma konumundan nokta ekle, her parça ayrı çıktı. Sansür: önizleme karesinde parmakla alan çiz; siyah kutu veya bulanıklık (Core Image), tüm videoda. |
| 6 | Arka plan rengi | Renk ızgarası (29 renk) + ton, doygunluk, parlaklık kaydırıcıları. Hex yazmaya gerek yok. |
| 7 | Görselden PDF | Canlı sayfa önizlemesi (A4, Letter veya görsel boyutu; dikey/yatay), görsel küçük resimleri, sürükleyerek sıralama, çıkarma. |
| 8 | PDF düzenleme | Sayfa küçük resimleri (PDFKit ile çizilir), sürükleyerek sıralama, döndürme (⟳), çoğaltma (+), silme. |
| 9 | PDF bölme | “Her N sayfa” yanında “Sayfa aralıkları”: birden çok aralık, başlangıç/bitiş adımlayıcıları, aralıktaki sayfaların küçük resimleri. |

Sürüm 1.1.0’daki sınırlar listesi güncellendi: video kırpma (kadraj), ses düzeyi eşitleme, bip ekleme ve ses sansürleme hâlâ kapalı (“Bu cihazda henüz yok”). Kadraj (`cropVideo`) bu sürümde istenmedi.

## PDF motoru hatasının kök nedeni

Hata bir WebView veya worker sorunu değildi. `src/core/catalog.ts` içinde `routeStatus` her PDF kaynağını `pdfRender` nedeniyle reddediyordu; yani PDF’i çizen hiçbir kod yoktu. “PDF motoru henüz eklenmedi” mesajı tam olarak bunu söylüyordu. Çözüm: yerel modüle `pdfInfo` ve `renderPdfPages` eklendi (PDFKit `PDFPage.draw(with:to:)`, `CGContext` üzerinde DPI’a göre, beyaz zemin, en uzun kenar 4000 px ile sınırlı). PNG/JPG sayfa başına bir dosya; PPTX ve DOCX sayfa başına bir JPEG içerir.

## Yerel modül (`modules/mandalin-media/ios/MandalinMediaModule.swift`)

- `probe`, `joinVideos`, `exportMedia` (kırpma, hız, sansürleme ve mevcut dönüşümler), `makeGif`: mevcut imzalar korunarak genişletildi. `ExportOptions` yeni alanlar: `speed`, `redact`.
- Yeni: `pdfInfo`, `renderPdfPages`, `convertImage` (HEIC, TIFF, BMP).
- Yeni hata mesajları Türkçe: parolalı PDF, sayfa aralık dışı, kodlama hatası, bu cihazda desteklenmeyen görsel biçimi.
- `compose` artık video parçasının `preferredTransform` değerini kopyalıyor; böylece dikey kliplerin dönüşü kompozisyonda korunuyor.
- Hedef sürüm iOS 16.4 (podspec ile aynı). Kullanılan API’ler: `AVAssetImageGenerator.image(at:)` (iOS 16), `AVMutableComposition.scaleTimeRange`, `AVMutableAudioMixInputParameters.audioTimePitchAlgorithm`, `AVMutableVideoComposition(asset:applyingCIFiltersWithHandler:)`, `PDFDocument`, `PDFPage.draw(with:to:)`, `CGImageDestination*`, `CGImageSourceCreateThumbnailAtIndex`.

**Bu makinede Swift derlemesi yapılmadı** (Windows, Swift araç zinciri yok). Ayrıca `expo-modules-autolinking resolve -p apple` modülü `MandalinMediaModule` sınıfıyla ve sürüm 1.2.0 ile bulur.

## Doğrulama (bu makinede, Windows)

| Adım | Sonuç |
| --- | --- |
| `npx tsc --noEmit` | Geçti (çıkış kodu 0) |
| `npm test` | 39/39 geçti (11 eski + yeni `__tests__/mandalin.test.ts` 28 test) |
| `npx expo-doctor` | 20/20 geçti |
| `npx expo export --platform ios` | Geçti; 1550 modül paketlendi |
| `npx expo-modules-autolinking resolve -p apple` | `MandalinMediaModule` bulundu, sürüm 1.2.0 |
| Swift derlemesi | **Yapılmadı** (Windows’ta Swift yok). İlk EAS derlemesi Swift hatası gösterirse haber ver. |
| Cihazda çalıştırma | **Yapılmadı** |

Testler şunları kapsıyor: PPTX ve DOCX paketlerinin ZIP içeriği (bağıntıların hedefleri var mı, XML etiketleri dengeli mi, her sayfa için slayt/bölüm sayısı, sayfa boyutu ve yönü), renk dönüşümleri, zaman çizelgesi bölümleme ve 0,2 sn minimum, sansür kutusu geometrisi (harf kutusu eşlemesi dahil), PDF aralık doğrulaması, sıralama yardımcıları.

PPTX ve DOCX dosyalarını **Microsoft PowerPoint ve Word’de açarak doğrula**; bu makinede yalnızca yapısal testler çalıştı.

## Cihazda test listesi

1. **Ad ve logo:** Ana sayfada “Mandalin” ve maskot görünüyor mu; Hakkında’da 1.2.0 ve Nashi atfı var mı.
2. **PDF → PNG / JPG:** 150, 200, 300 DPI; aralık seçimi; çıktı dosyaları Dosyalar’da açılıyor mu.
3. **PDF → PPTX ve DOCX:** Dosya PowerPoint ve Word’de açılıyor mu; her sayfa bir slayt/bölüm; sayfa boyutu doğru mu. Büyük PDF’lerde (50+ sayfa) bellek ve süre.
4. **Görsel biçimleri:** JPG/PNG/WebP’ye ek olarak HEIC, TIFF, BMP. Her birini bir fotoğrafla aç ve doğru yönde mi bak (EXIF döndürme).
5. **Videodan GIF:** Dikey iPhone videosu, HEVC video, kısa klip; “Bazı dosyalar atlandı” çıkıyor mu. Uyarı çıkarsa mesajı yaz.
6. **Video düzenleyici:** Kırpma (hızlı ve hassas), hız (0,25x ve 4x; ses perdesi), bölme (2–3 nokta), sansür (siyah ve bulanık, önizlemede alanın doğru yerde olduğu, tüm videoda aynı yerde kaldığı).
7. **Arka plan rengi:** Palet, ton, doygunluk ve parlaklık kaydırıcıları; kaydedilen rengin önizlemeyle aynı olduğu.
8. **Görselden PDF:** Sayfa boyutu ve yön değişince önizleme anında değişiyor mu; sürükleyerek sıralama (tutamaç ≡ ya da ▲ ▼).
9. **PDF düzenleme:** Küçük resimler, sürükleme, döndürme, çoğaltma, silme.
10. **PDF bölme:** “Sayfa aralıkları” ile iki aralık; geçersiz aralıkta “Böl ve kaydet” kapalı mı.

Dikkat: sürükleme tutamaçlarında kaydırma ile çakışma olabilir. Sorun çıkarsa ▲ ▼ düğmeleri yedek olarak çalışır.

## Bilinen sınırlar ve bilinçli kararlar

- **AVIF gizli.** Yazma desteği iOS 17+ için doğrulanamadı.
- **DOCX yalnızca görsel.** Her sayfa tam boyutlu bir görsel; metin düzenlenebilir değil. Metin çıkarma (`PDFPage.string`) bir sonraki sürüm için.
- **PDF küçük resimleri en fazla 300 sayfa.** Daha uzun PDF’lerde ilk 300 sayfanın küçük resmi gösterilir; diğerleri numaralı kutu olur.
- **Sansür tüm videoda.** Zaman aralığı seçimi yok; kutu klip boyunca aynı yerde kalır. Hareketli nesneler için kutu takip etmez.
- **Hızlı kırpma ve bölme anahtar karelerde keser.** Tam saniye için “Hassas” seç (daha yavaş).
- **GIF kare zaman aşımı yok.** Yerel dekoder bir kareye takılırsa dosya beklemede kalabilir; cihazda süre ölçülmeli.
- **Video kırpma (kadraj), ses düzeyi, bip ve ses sansürleme** hâlâ kapalı.
- **Video düzenleyici kaynağı tek klip.** Birden fazla videoyu birleştirmek için “Videoları birleştir”.
- **Video kırpma sorunu:** Önceki sürümde kırpmanın neden çalışmadığını bu makinede yeniden üretemedim. Kırpma artık ayrı bir ekranda, açık bir dışa aktarma yoluyla yapılıyor; cihazda test et.

## Derleme ve yayın

Ön koşullar: Apple Developer Program üyeliği, App Store Connect erişimi, Expo hesabı `kaanert`.

```powershell
npm ci
npx eas-cli login                     # Expo hesabı: kaanert
npx eas-cli build -p ios --profile production --auto-submit
```

İlk derlemede EAS şunları sorar; her biri Kaan’ın kendi Apple hesabında yapılır: Apple ID girişi, bundle ID kaydı (`com.kaanert.mandalin`), yönetilen dağıtım sertifikası ve provisioning profili, App Store Connect uygulama kaydı (Türkçe), `ascAppId` (`eas.json` içinde `submit.production.ios.ascAppId`, boş bırakıldı).

Sonraki küçük güncellemeler (yalnızca JS ve metin): `npx eas-cli update --branch production --platform ios` ya da GitHub’da **OTA** iş akışı. Bu sürümde yerel kod değiştiği için 1.2.0 derlemesi TestFlight’a yeni derleme olarak gider.

## Lisans

Nashi’nin kataloğu, çark geometrisi ve düzenleme fikirleri MIT ile gelir. Telif: Copyright (c) 2026 Orkun Işıtmak and Nashi contributors. Tam metin `LICENSE` dosyasında ve uygulamanın Hakkında ekranındadır.
