import { useState } from 'react';
import { Text, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../appContext';
import { kindOf, stemOf } from '../core/formats';
import { videoStill } from '../services/engine';
import { colors } from '../theme';
import { Btn, Header, Stepper } from '../ui';

export function SnapshotScreen() {
  const app = useApp();
  const insets = useSafeAreaInsets();
  const file = app.files.find((item) => kindOf(item.format) === 'video');
  const player = useVideoPlayer(file?.uri ?? null, (p) => {
    p.loop = false;
  });
  const [nudge, setNudge] = useState(0);

  function seek(seconds: number) {
    const next = Math.max(0, (player.currentTime || 0) + seconds);
    player.currentTime = next;
    setNudge(next);
  }

  async function save() {
    if (!file) return;
    const out = await app.run('Kare alınıyor', () => videoStill(file.uri, (player.currentTime || 0) * 1000, stemOf(file.name)));
    if (out) app.showResult([out]);
  }

  return (
    <View style={{ flex: 1, paddingBottom: insets.bottom }}>
      <Header title="Videodan kare al" onBack={app.back} />
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        {file ? <VideoView player={player} style={{ flex: 1 }} nativeControls contentFit="contain" /> : <Text style={{ color: colors.text, padding: 16 }}>Video seçilmedi.</Text>}
      </View>
      <View style={{ padding: 12, gap: 8 }}>
        <Text style={{ color: colors.muted }}>Oynatıcıya dokun veya saniye saniye ilerle. Bu bir dışa aktarma kırpması değil; seçilen andın karesi kaydedilir.</Text>
        <Stepper value={Math.round(nudge)} min={0} max={60 * 60 * 12} step={1} onChange={(value) => seek(value - Math.round(player.currentTime || 0))} text={`${Math.round(player.currentTime || nudge)} sn`} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn label="−1 sn" tone="ghost" onPress={() => seek(-1)} />
          <Btn label="+1 sn" tone="ghost" onPress={() => seek(1)} />
          <Btn label="Bu kareyi kaydet" onPress={() => void save()} disabled={!file} />
        </View>
      </View>
    </View>
  );
}
