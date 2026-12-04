import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { PatientCondition } from '@/src/modules/monitoring/domain/patient-condition';
import { ThemedText } from '@/src/shared/presentation/components/themed-text';
import type { AppTheme } from '@/src/shared/presentation/theme';

export function activeAlertConditions(items: readonly PatientCondition[]): PatientCondition[] {
  return items.filter(item => item.status.toLowerCase() === 'active');
}

export function AlertConditions({ items, loading, error, allowed, theme }: {
  items: PatientCondition[] | null; loading: boolean; error: string | null; allowed: boolean; theme: AppTheme;
}) {
  const active = items === null ? null : activeAlertConditions(items);
  return <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
    <ThemedText style={styles.heading}>Condiciones activas del paciente</ThemedText>
    {!allowed ? <ThemedText>No tienes permiso para consultar las condiciones.</ThemedText>
      : loading ? <ActivityIndicator color={theme.primary} accessibilityLabel="Consultando condiciones" />
      : error ? <ThemedText accessibilityRole="alert">{error}</ThemedText>
      : active === null ? <ThemedText>Condiciones aún no consultadas.</ThemedText>
      : active.length === 0 ? <ThemedText>No hay condiciones activas registradas.</ThemedText>
      : active.map(item => <ThemedText key={item.conditionCode}>• {item.name}</ThemedText>)}
  </View>;
}
const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 12, gap: 5 },
  heading: { fontWeight: '700' },
});
