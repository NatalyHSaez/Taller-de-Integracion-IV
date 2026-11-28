import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppState } from '../../../../core/presentation/session/use-app-state';
import { createTreatmentController } from '../../application/use-cases/consultations';
import type { ActivePrescription, TreatmentIndication } from '../../domain/consultation';
import { ThemedText } from '../../../../shared/presentation/components/themed-text';
import { ThemedView } from '../../../../shared/presentation/components/themed-view';
import { useColorScheme } from '../../../../shared/presentation/hooks/use-color-scheme';
import { BrandColors, Colors, type AppTheme } from '../../../../shared/presentation/theme';

const formatDate = (value: string) => new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium' }).format(new Date(value));

export default function TreatmentScreen() {
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme === 'dark' ? 'dark' : 'light'];
  const { user, selectedPatient, sessionMode } = useAppState();
  const patientId = sessionMode === 'backend'
    ? user?.role === 'patient' ? user.id : selectedPatient?.id ?? null
    : null;
  const patientName = user?.role === 'patient' ? user.name : selectedPatient?.name;
  const controller = useMemo(() => createTreatmentController(), []);
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);

  useEffect(() => {
    void controller.setPatient(patientId);
  }, [controller, patientId]);

  return (
    <ThemedView style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom + 24, 36) }]}
        refreshControl={
          <RefreshControl
            refreshing={state.refreshing}
            onRefresh={() => void controller.refresh()}
            enabled={Boolean(patientId)}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
      >
        <View style={styles.hero}>
          <View style={styles.heroDecoration} />
          <MaterialCommunityIcons name="medical-bag" size={34} color={BrandColors.onPrimary} />
          <ThemedText lightColor={BrandColors.onPrimary} darkColor={BrandColors.onPrimary} style={styles.heroTitle}>
            Tratamiento activo
          </ThemedText>
          <ThemedText lightColor={BrandColors.onPrimaryMuted} darkColor={BrandColors.onPrimaryMuted} style={styles.heroText}>
            {patientName ? `Medicamentos e indicaciones vigentes de ${patientName}.` : 'Medicamentos e indicaciones vigentes del paciente.'}
          </ThemedText>
        </View>

        {!patientId ? (
          <EmptyState icon="account-search-outline" title="Selecciona un paciente" message="Elige un paciente relacionado para consultar su tratamiento." theme={theme} />
        ) : state.loading || state.patientId !== patientId ? (
          <View style={styles.center} accessibilityLabel="Cargando tratamiento activo">
            <ActivityIndicator size="large" color={theme.primary} />
            <ThemedText style={[styles.message, { color: theme.mutedText }]}>Cargando tratamiento…</ThemedText>
          </View>
        ) : state.error && !state.treatment ? (
          <EmptyState
            icon={state.error.kind === 'forbidden' ? 'shield-lock-outline' : 'cloud-alert-outline'}
            title={state.error.message}
            message="Puedes volver a intentar la consulta."
            theme={theme}
            action={() => void controller.retry()}
          />
        ) : state.treatment ? (
          <>
            {state.error && (
              <ThemedText accessibilityRole="alert" style={[styles.inlineError, { color: theme.danger }]}>
                No se pudo actualizar: {state.error.message}
              </ThemedText>
            )}
            <TreatmentSection title="Prescripciones vigentes" icon="pill" count={state.treatment.activePrescriptions.length} theme={theme}>
              {state.treatment.activePrescriptions.length === 0 ? (
                <EmptyCard message="No hay medicamentos vigentes registrados." theme={theme} />
              ) : state.treatment.activePrescriptions.map((prescription) => (
                <ActivePrescriptionCard key={prescription.id} prescription={prescription} theme={theme} />
              ))}
            </TreatmentSection>
            <TreatmentSection title="Indicaciones recientes" icon="clipboard-check-outline" count={state.treatment.latestIndications.length} theme={theme}>
              {state.treatment.latestIndications.length === 0 ? (
                <EmptyCard message="No hay indicaciones clínicas registradas." theme={theme} />
              ) : state.treatment.latestIndications.map((indication) => (
                <IndicationCard key={`${indication.consultationId}-${indication.finalizedAt}`} indication={indication} theme={theme} />
              ))}
            </TreatmentSection>
          </>
        ) : null}
      </ScrollView>
    </ThemedView>
  );
}

function TreatmentSection({ title, icon, count, theme, children }: {
  title: string;
  icon: 'pill' | 'clipboard-check-outline';
  count: number;
  theme: AppTheme;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeading}>
        <MaterialCommunityIcons name={icon} size={22} color={theme.primary} />
        <ThemedText style={styles.sectionTitle}>{title}</ThemedText>
        <View style={[styles.count, { backgroundColor: theme.primarySoft }]}>
          <ThemedText style={[styles.countText, { color: theme.primary }]}>{count}</ThemedText>
        </View>
      </View>
      {children}
    </View>
  );
}

function ActivePrescriptionCard({ prescription, theme }: { prescription: ActivePrescription; theme: AppTheme }) {
  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <ThemedText style={styles.medication}>{prescription.medicationName}</ThemedText>
      <ThemedText style={[styles.line, { color: theme.mutedText }]}>{prescription.dose} · {prescription.frequency}</ThemedText>
      <View style={styles.metaRow}>
        <MaterialCommunityIcons name="calendar-clock" size={17} color={theme.icon} />
        <ThemedText style={[styles.meta, { color: theme.mutedText }]}>
          {prescription.expiresAt ? `Vigente hasta ${formatDate(prescription.expiresAt)}` : prescription.duration || 'Tratamiento permanente'}
        </ThemedText>
      </View>
      {prescription.instructions && (
        <View style={[styles.instructions, { backgroundColor: theme.surfaceMuted }]}>
          <ThemedText style={[styles.instructionsText, { color: theme.mutedText }]}>{prescription.instructions}</ThemedText>
        </View>
      )}
    </View>
  );
}

function IndicationCard({ indication, theme }: { indication: TreatmentIndication; theme: AppTheme }) {
  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <ThemedText style={styles.indication}>{indication.indications}</ThemedText>
      <ThemedText style={[styles.meta, { color: theme.mutedText }]}>Indicada el {formatDate(indication.finalizedAt)}</ThemedText>
    </View>
  );
}

function EmptyCard({ message, theme }: { message: string; theme: AppTheme }) {
  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <ThemedText style={[styles.message, { color: theme.mutedText }]}>{message}</ThemedText>
    </View>
  );
}

function EmptyState({ icon, title, message, theme, action }: {
  icon: 'account-search-outline' | 'shield-lock-outline' | 'cloud-alert-outline';
  title: string;
  message: string;
  theme: AppTheme;
  action?: () => void;
}) {
  return (
    <View style={styles.center}>
      <MaterialCommunityIcons name={icon} size={44} color={theme.icon} />
      <ThemedText style={styles.emptyTitle}>{title}</ThemedText>
      <ThemedText style={[styles.message, { color: theme.mutedText }]}>{message}</ThemedText>
      {action && (
        <Pressable accessibilityRole="button" onPress={action} style={({ pressed }) => [styles.retry, { backgroundColor: theme.primary }, pressed && styles.pressed]}>
          <ThemedText lightColor={theme.onPrimary} darkColor={theme.onPrimary} style={styles.retryText}>Reintentar</ThemedText>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: 20, padding: 16 },
  hero: { backgroundColor: BrandColors.primary, borderRadius: 22, minHeight: 170, overflow: 'hidden', padding: 21 },
  heroDecoration: { backgroundColor: BrandColors.heroHighlight, borderRadius: 85, height: 170, opacity: 0.45, position: 'absolute', right: -55, top: -75, width: 170 },
  heroTitle: { fontSize: 25, fontWeight: '800', lineHeight: 31, marginTop: 14 },
  heroText: { fontSize: 15, lineHeight: 22, marginTop: 5, maxWidth: 310 },
  center: { alignItems: 'center', gap: 10, justifyContent: 'center', minHeight: 240, padding: 24 },
  emptyTitle: { fontSize: 19, fontWeight: '700', lineHeight: 25, textAlign: 'center' },
  message: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  inlineError: { fontSize: 14, lineHeight: 20 },
  section: { gap: 10 },
  sectionHeading: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  sectionTitle: { flex: 1, fontSize: 18, fontWeight: '700', lineHeight: 24 },
  count: { alignItems: 'center', borderRadius: 999, minWidth: 28, paddingHorizontal: 8, paddingVertical: 4 },
  countText: { fontSize: 13, fontWeight: '800', lineHeight: 17 },
  card: { borderRadius: 15, borderWidth: StyleSheet.hairlineWidth, gap: 6, padding: 16 },
  medication: { fontSize: 17, fontWeight: '800', lineHeight: 23 },
  line: { fontSize: 15, lineHeight: 21 },
  metaRow: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  meta: { fontSize: 13, lineHeight: 19 },
  instructions: { borderRadius: 10, marginTop: 4, padding: 11 },
  instructionsText: { fontSize: 14, lineHeight: 20 },
  indication: { fontSize: 15, lineHeight: 22 },
  retry: { borderRadius: 11, minHeight: 44, paddingHorizontal: 22, paddingVertical: 11 },
  retryText: { fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.76 },
});
