import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/src/shared/presentation/components/themed-text';
import { ThemedView } from '@/src/shared/presentation/components/themed-view';
import { useColorScheme } from '@/src/shared/presentation/hooks/use-color-scheme';
import { Colors, StatusColors } from '@/src/shared/presentation/theme';

export default function DocumentosScreen() {
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme === 'dark' ? 'dark' : 'light'];
  return (
    <ThemedView style={styles.container}>
      <View style={[styles.icon, { backgroundColor: StatusColors.info.background }]}>
        <MaterialCommunityIcons name="file-document-alert-outline" size={42} color={StatusColors.info.foreground} />
      </View>
      <ThemedText type="title" style={styles.title}>Documentos clínicos</ThemedText>
      <ThemedText style={[styles.note, { color: theme.mutedText }]}>
        Esta sección todavía no está disponible en la aplicación móvil.
      </ThemedText>
      <View style={[styles.notice, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <MaterialCommunityIcons name="information-outline" size={21} color={theme.primary} />
        <ThemedText style={[styles.noticeText, { color: theme.mutedText }]}>
          No se mostrarán documentos de ejemplo. Cuando la integración sea habilitada, los archivos asociados a tus atenciones aparecerán aquí.
        </ThemedText>
      </View>
    </ThemedView>
  );
}
const styles = StyleSheet.create({
  container: { alignItems: 'center', flex: 1, gap: 12, justifyContent: 'center', padding: 24 },
  icon: { alignItems: 'center', borderRadius: 36, height: 72, justifyContent: 'center', width: 72 },
  title: { fontSize: 27, lineHeight: 33, textAlign: 'center' },
  note: { fontSize: 16, lineHeight: 23, maxWidth: 360, textAlign: 'center' },
  notice: { alignItems: 'flex-start', borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 10, marginTop: 8, maxWidth: 420, padding: 15 },
  noticeText: { flex: 1, fontSize: 14, lineHeight: 21 },
});
