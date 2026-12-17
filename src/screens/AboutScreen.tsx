import { Linking, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, MIN_TAP } from '../theme';
import { Btn } from '../ui';

const LICENSE = `MIT License

Copyright (c) 2026 Orkun Işıtmak and Nashi contributors

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

export function AboutScreen() {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 28, gap: 14 }}>
      <Text style={{ color: colors.text, fontSize: 28, fontWeight: '800' }}>Hakkında</Text>
      <Text style={{ color: colors.muted, fontSize: 14 }}>Mandalin 1.2.1</Text>
      <Text style={{ color: colors.text, fontSize: 16, lineHeight: 22 }}>
        Mandalin, Orkun Işıtmak’ın MIT lisanslı masaüstü uygulaması Nashi’den esinlenen bir iPhone ve iPad uygulamasıdır. Katalog, dönüşüm çarkı ve kırpma geometrisi Nashi’nin açık kaynağından taşındı. Nashi, Tangerine veya LEAP STUDIO ile bağlantılı değildir.
      </Text>
      <Btn label="Nashi kaynak kodu" tone="ghost" onPress={() => void Linking.openURL('https://github.com/orkunisitmak/nashi-app')} />
      <View style={{ gap: 6 }}>
        <Text style={{ color: colors.gold, fontWeight: '800' }}>Bu cihazda</Text>
        <Text style={{ color: colors.muted, lineHeight: 20 }}>
          Görsel dönüştürme (JPG, PNG, WebP, HEIC, TIFF, BMP), boyut, sıkıştırma, kırpma, döndürme, parmakla işaretleme ve sansürleme, arka plan rengi, görsellerden PDF, QR, meta veri, arşiv ve düz metin yolları cihazda çalışır. PDF sayfaları PDFKit ile cihazda çizilir: PNG, JPG, PPTX ve DOCX’e çevrilir; PDF’ler sayfa aralığıyla bölünür ve sayfa küçük resimleriyle düzenlenir. Video ve ses için biçim değiştirme, sıkıştırma, kırpma, hız, bölme, sansürleme, sesi kaldırma, birleştirme ve GIF işleri iPhone ve iPad’in kendi AVFoundation motoruyla yapılır. Web ve sosyal medya indirme yoktur.
        </Text>
      </View>
      <View style={{ gap: 6 }}>
        <Text style={{ color: colors.gold, fontWeight: '800' }}>Güncelleme</Text>
        <Text style={{ color: colors.muted, lineHeight: 20 }}>
          Mandalin TestFlight üzerinden dağıtılır. Küçük güncellemeler EAS Update ile iletilir; yeni yerel özellikler için yeni sürüm gerekir.
        </Text>
      </View>
      <Text style={{ color: colors.text, fontWeight: '800', marginTop: 8 }}>Lisans bildirimi</Text>
      <Text selectable style={{ color: colors.muted, fontSize: 12, lineHeight: 18 }}>{LICENSE}</Text>
      <View style={{ minHeight: MIN_TAP }} />
    </ScrollView>
  );
}
