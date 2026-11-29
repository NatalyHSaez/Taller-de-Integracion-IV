import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useDocumentsTheme } from '@/src/modules/care/presentation/components/documents-ui';
import { ThemedView } from '@/src/shared/presentation/components/themed-view';
import { BrandColors, StatusColors } from '@/src/shared/presentation/theme';

/**
 * El backend guarda los documentos dentro de una consulta (POST /consultations/{id}/documents),
 * no como subida suelta. Por eso el adjunto se hace desde el paso «Documentos» de la consulta.
 */
export default function SubirDocumentoScreen() {
  const router = useRouter();
  const { theme } = useDocumentsTheme();

  return (
    <ThemedView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={[styles.notice, { backgroundColor: StatusColors.info.background }]}>
          <MaterialCommunityIcons name="information-outline" size={22} color={StatusColors.info.foreground} />
          <View style={styles.noticeCopy}>
            <Text style={[styles.noticeTitle, { color: StatusColors.info.foreground }]}>Los documentos se adjuntan a una consulta</Text>
            <Text style={[styles.noticeText, { color: StatusColors.info.foreground }]}>
              Abre la consulta del paciente y usa el paso «Documentos». Se admiten archivos PDF, JPG o PNG.
            </Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace('/documentos')}
          style={({ pressed }) => [styles.button, { backgroundColor: BrandColors.primary }, pressed && styles.pressed]}>
          <MaterialCommunityIcons name="arrow-left" size={19} color={BrandColors.onPrimary} />
          <Text style={[styles.buttonText, { color: BrandColors.onPrimary }]}>Volver a documentos</Text>
        </Pressable>
        <Text style={[styles.hint, { color: theme.mutedText }]}>Los archivos que ya están en una consulta aparecen en esta lista.</Text>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: 16, padding: 16, paddingBottom: 40 },
  pressed: { opacity: 0.78 },
  notice: { borderRadius: 14, flexDirection: 'row', gap: 10, padding: 14 },
  noticeCopy: { flex: 1, gap: 4 },
  noticeTitle: { fontSize: 15, fontWeight: '700' },
  noticeText: { fontSize: 14, lineHeight: 20 },
  button: { alignItems: 'center', borderRadius: 12, flexDirection: 'row', gap: 8, justifyContent: 'center', minHeight: 50 },
  buttonText: { fontSize: 16, fontWeight: '700' },
  hint: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
});
