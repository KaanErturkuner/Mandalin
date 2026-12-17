# Mandalin

Nashi’nin (MIT, Orkun Işıtmak) ilhamıyla hazırlanmış iPhone ve iPad uygulaması. TestFlight üzerinden EAS Build ile dağıtılır.

Ayrıntı, çalışan ve henüz olmayan araçlar, derleme komutları ve doğrulama sonuçları için [SUMMARY.md](SUMMARY.md).

Geliştirme: `npm ci`, ardından `npm test`, `npx tsc --noEmit`. Ses ve video işleri `modules/mandalin-media` içindeki yerel iOS modülünü (AVFoundation) kullanır; bu yüzden Expo Go ile çalışmaz, iOS derlemesi gerekir.
