import { ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../appContext';
import { catalogGroups, catalogStatus, MISSING_ON_DEVICE, REASONS, TOOLS } from '../core/catalog';
import { openTool } from '../core/openTool';
import { colors, GROUP_TR, MIN_TAP } from '../theme';
import { Btn } from '../ui';

export function CatalogScreen() {
  const app = useApp();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const columns = width >= 1000 ? 3 : width >= 700 ? 2 : 1;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 18 }}>
      <View style={{ gap: 6 }}>
        <Text style={{ color: colors.text, fontSize: 28, fontWeight: '800' }}>27 araç</Text>
        <Text style={{ color: colors.muted, lineHeight: 20 }}>
          Masaüstü Nashi kataloğunun tamamı. Çalışanlara dokun. Diğerleri {MISSING_ON_DEVICE.toLowerCase()} diye işaretli.
        </Text>
      </View>
      {catalogGroups().map((group) => (
        <View key={group.group} style={{ gap: 8 }}>
          <Text style={{ color: colors.gold, fontWeight: '800', fontSize: 16 }}>{GROUP_TR[group.group]}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {group.tools.map((id) => {
              const status = catalogStatus(id);
              const missing = status.availability === 'missing';
              const reason = status.reason ? REASONS[status.reason].tr : status.note?.tr;
              return (
                <View key={id} style={{ width: columns === 1 ? '100%' : columns === 2 ? '48%' : '32%', minWidth: 160, flexGrow: 1 }}>
                  <Btn
                    label={TOOLS[id].name.tr}
                    tone={missing ? 'ghost' : 'gold'}
                    onPress={() => app.dispatch(openTool(id, app.files.map((f) => f.format)))}
                    style={{ alignItems: 'flex-start', minHeight: MIN_TAP + 8 }}
                  />
                  <Text style={{ color: missing ? colors.missing : colors.muted, marginTop: 4, marginBottom: 8 }}>
                    {missing ? `${MISSING_ON_DEVICE}${reason ? ` — ${reason}` : ''}` : status.availability === 'partial' ? reason : 'Hazır'}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      ))}
      <View style={{ padding: 14, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, gap: 6 }}>
        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>Web medyasını indir</Text>
        <Text style={{ color: colors.missing, fontWeight: '700' }}>{MISSING_ON_DEVICE}</Text>
        <Text style={{ color: colors.muted }}>{REASONS.webDownload.tr}</Text>
      </View>
    </ScrollView>
  );
}
