import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, View } from 'react-native';

import type { MedicalConsultation } from '../../domain/consultation';
import { ThemedText } from '../../../../shared/presentation/components/themed-text';
import { StatusColors, type AppTheme } from '../../../../shared/presentation/theme';

export function formatConsultationDate(value: string): string {
  return new Intl.DateTimeFormat('es-CL', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

export function ConsultationStatusBadge({ status }: Pick<MedicalConsultation, 'status'>) {
  const tone = status === 'FINALIZED' ? StatusColors.normal : StatusColors.warning;
  return (
    <View style={[styles.badge, { backgroundColor: tone.background }]}>
      <ThemedText lightColor={tone.foreground} darkColor={tone.foreground} style={styles.badgeText}>
        {status === 'FINALIZED' ? 'Finalizada' : 'Borrador'}
      </ThemedText>
    </View>
  );
}

export function ConsultationCard({
  consultation,
  doctorName,
  theme,
  onPress,
}: {
  consultation: MedicalConsultation;
  doctorName?: string;
  theme: AppTheme;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Abrir atención del ${formatConsultationDate(consultation.occurredAt)}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.border },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.cardTop}>
        <View style={[styles.icon, { backgroundColor: theme.primarySoft }]}>
          <MaterialCommunityIcons name="stethoscope" size={23} color={theme.primary} />
        </View>
        <View style={styles.heading}>
          <ThemedText style={styles.date}>{formatConsultationDate(consultation.occurredAt)}</ThemedText>
          <ThemedText style={[styles.doctor, { color: theme.mutedText }]} numberOfLines={1}>
            {doctorName || 'Profesional de salud'}
          </ThemedText>
        </View>
        <ConsultationStatusBadge status={consultation.status} />
      </View>
      <View style={[styles.rule, { backgroundColor: theme.border }]} />
      <ThemedText style={styles.label}>Motivo</ThemedText>
      <ThemedText style={[styles.reason, { color: theme.mutedText }]} numberOfLines={2}>
        {consultation.reason}
      </ThemedText>
      <View style={styles.openRow}>
        <ThemedText style={[styles.openLabel, { color: theme.primary }]}>Ver detalle</ThemedText>
        <MaterialCommunityIcons name="chevron-right" size={22} color={theme.primary} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, gap: 9, padding: 16 },
  cardTop: { alignItems: 'center', flexDirection: 'row', gap: 11 },
  icon: { alignItems: 'center', borderRadius: 12, height: 44, justifyContent: 'center', width: 44 },
  heading: { flex: 1, minWidth: 0 },
  date: { fontSize: 16, fontWeight: '700', lineHeight: 22 },
  doctor: { fontSize: 14, lineHeight: 19 },
  badge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5 },
  badgeText: { fontSize: 12, fontWeight: '800', lineHeight: 16 },
  rule: { height: StyleSheet.hairlineWidth },
  label: { fontSize: 13, fontWeight: '700', lineHeight: 18 },
  reason: { fontSize: 15, lineHeight: 21 },
  openRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'flex-end' },
  openLabel: { fontSize: 14, fontWeight: '700', lineHeight: 20 },
  pressed: { opacity: 0.76 },
});

