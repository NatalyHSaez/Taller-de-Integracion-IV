import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppState } from '../../../../core/presentation/session/use-app-state';
import { createConsultationsController } from '../../application/use-cases/consultations';
import { ConsultationCard } from '../components/consultation-card';
import { ThemedText } from '../../../../shared/presentation/components/themed-text';
import { ThemedView } from '../../../../shared/presentation/components/themed-view';
import { useColorScheme } from '../../../../shared/presentation/hooks/use-color-scheme';
import { BrandColors, Colors, type AppTheme } from '../../../../shared/presentation/theme';

export default function MedicalCareScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme === 'dark' ? 'dark' : 'light'];
  const { user, selectedPatient, sessionMode } = useAppState();
  const patientId = sessionMode === 'backend'
    ? user?.role === 'patient' ? user.id : selectedPatient?.id ?? null
    : null;
  const patientName = user?.role === 'patient' ? user.name : selectedPatient?.name;
  const controller = useMemo(() => createConsultationsController(), []);
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);

  useEffect(() => {
    void controller.setPatient(patientId);
  }, [controller, patientId]);

  useFocusEffect(useCallback(() => {
    const current = controller.getState();
    if (patientId && current.patientId === patientId && current.loaded) {
      void controller.refresh();
    }
  }, [controller, patientId]));

  return (
    <ThemedView style={styles.screen}>
      <FlatList
        data={state.items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom + 20, 32) },
          state.items.length === 0 && styles.emptyContent,
        ]}
        onEndReachedThreshold={0.35}
        onEndReached={() => void controller.loadMore()}
        refreshControl={
          <RefreshControl
            refreshing={state.refreshing}
            onRefresh={() => void controller.refresh()}
            enabled={Boolean(patientId)}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.hero}>
              <View style={styles.heroDecoration} />
              <MaterialCommunityIcons name="clipboard-text-clock-outline" size={34} color={BrandColors.onPrimary} />
              <ThemedText lightColor={BrandColors.onPrimary} darkColor={BrandColors.onPrimary} style={styles.heroTitle}>
                Atenciones médicas
              </ThemedText>
              <ThemedText lightColor={BrandColors.onPrimaryMuted} darkColor={BrandColors.onPrimaryMuted} style={styles.heroText}>
                {patientName ? `Historial clínico de ${patientName}.` : 'Consulta el historial clínico del paciente seleccionado.'}
              </ThemedText>
            </View>
            {patientId && user?.role === 'doctor' && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Crear nueva atención"
                onPress={() => router.push('/atencion/nueva' as unknown as Href)}
                style={({ pressed }) => [styles.newCare, { backgroundColor: theme.primary }, pressed && styles.pressed]}
              >
                <MaterialCommunityIcons name="plus-circle-outline" size={22} color={theme.onPrimary} />
                <ThemedText lightColor={theme.onPrimary} darkColor={theme.onPrimary} style={styles.newCareText}>
                  Nueva atención
                </ThemedText>
              </Pressable>
            )}
            {patientId && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Ver tratamiento activo"
                onPress={() => router.push('/tratamiento' as unknown as Href)}
                style={({ pressed }) => [
                  styles.treatmentLink,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                  pressed && styles.pressed,
                ]}
              >
                <View style={[styles.treatmentIcon, { backgroundColor: theme.primarySoft }]}>
                  <MaterialCommunityIcons name="medical-bag" size={22} color={theme.primary} />
                </View>
                <View style={styles.treatmentCopy}>
                  <ThemedText style={styles.treatmentTitle}>Tratamiento activo</ThemedText>
                  <ThemedText style={[styles.treatmentText, { color: theme.mutedText }]}>Revisa medicamentos e indicaciones vigentes.</ThemedText>
                </View>
                <MaterialCommunityIcons name="chevron-right" size={23} color={theme.primary} />
              </Pressable>
            )}
            {state.error && state.items.length > 0 && (
              <ThemedText accessibilityRole="alert" style={[styles.inlineError, { color: theme.danger }]}>
                No se pudo actualizar: {state.error.message}
              </ThemedText>
            )}
            {state.loaded && state.items.length > 0 && (
              <View style={styles.summaryRow}>
                <ThemedText style={[styles.summary, { color: theme.mutedText }]}>
                  {state.total === 1 ? '1 atención' : `${state.total} atenciones`}
                </ThemedText>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Actualizar atenciones"
                  onPress={() => void controller.refresh()}
                  style={({ pressed }) => [styles.refresh, { borderColor: theme.border }, pressed && styles.pressed]}
                >
                  <MaterialCommunityIcons name="refresh" size={18} color={theme.primary} />
                  <ThemedText style={[styles.refreshText, { color: theme.primary }]}>Actualizar</ThemedText>
                </Pressable>
              </View>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <ConsultationCard
            consultation={item}
            doctorName={state.doctorNames[item.doctorId]}
            theme={theme}
            onPress={() => router.push(
              { pathname: '/atencion/[consultationId]', params: { consultationId: item.id } } as unknown as Href,
            )}
          />
        )}
        ListEmptyComponent={
          !patientId ? (
            <EmptyState icon="account-search-outline" title="Selecciona un paciente" message="Elige un paciente relacionado para consultar sus atenciones médicas." theme={theme} />
          ) : state.loading || state.patientId !== patientId ? (
            <View style={styles.empty} accessibilityLabel="Cargando atenciones médicas">
              <ActivityIndicator size="large" color={theme.primary} />
              <ThemedText style={[styles.emptyMessage, { color: theme.mutedText }]}>Cargando atenciones…</ThemedText>
            </View>
          ) : state.error ? (
            <EmptyState
              icon={state.error.kind === 'forbidden' ? 'shield-lock-outline' : 'cloud-alert-outline'}
              title={state.error.message}
              message={state.error.kind === 'forbidden' ? 'Solicita al paciente que revise tu vínculo y sus permisos.' : 'Puedes volver a intentar la consulta.'}
              theme={theme}
              action={{ label: 'Reintentar', onPress: () => void controller.retry() }}
            />
          ) : (
            <EmptyState icon="clipboard-text-outline" title="Sin atenciones registradas" message="Las atenciones médicas aparecerán aquí cuando estén disponibles." theme={theme} />
          )
        }
        ListFooterComponent={
          state.items.length === 0 ? null : state.loadingMore ? (
            <View style={styles.footer}><ActivityIndicator color={theme.primary} /></View>
          ) : state.loadMoreError ? (
            <View style={styles.footer}>
              <ThemedText accessibilityRole="alert" style={[styles.footerError, { color: theme.danger }]}>{state.loadMoreError}</ThemedText>
              <ActionButton label="Reintentar" onPress={() => void controller.loadMore()} theme={theme} />
            </View>
          ) : state.items.length < state.total ? (
            <View style={styles.footer}><ActionButton label="Cargar más" onPress={() => void controller.loadMore()} theme={theme} /></View>
          ) : (
            <ThemedText style={[styles.end, { color: theme.mutedText }]}>No hay más atenciones.</ThemedText>
          )
        }
      />
    </ThemedView>
  );
}

function EmptyState({ icon, title, message, action, theme }: {
  icon: 'account-search-outline' | 'shield-lock-outline' | 'cloud-alert-outline' | 'clipboard-text-outline';
  title: string;
  message: string;
  action?: { label: string; onPress: () => void };
  theme: AppTheme;
}) {
  return (
    <View style={styles.empty}>
      <MaterialCommunityIcons name={icon} size={44} color={theme.icon} />
      <ThemedText style={styles.emptyTitle}>{title}</ThemedText>
      <ThemedText style={[styles.emptyMessage, { color: theme.mutedText }]}>{message}</ThemedText>
      {action && <ActionButton label={action.label} onPress={action.onPress} theme={theme} />}
    </View>
  );
}

function ActionButton({ label, onPress, theme }: { label: string; onPress: () => void; theme: AppTheme }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.action, { backgroundColor: theme.primary }, pressed && styles.pressed]}>
      <ThemedText lightColor={theme.onPrimary} darkColor={theme.onPrimary} style={styles.actionText}>{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 16 },
  emptyContent: { flexGrow: 1 },
  header: { gap: 15, paddingBottom: 15, paddingTop: 16 },
  hero: { backgroundColor: BrandColors.primary, borderRadius: 22, minHeight: 170, overflow: 'hidden', padding: 21 },
  heroDecoration: { backgroundColor: BrandColors.heroHighlight, borderRadius: 85, height: 170, opacity: 0.45, position: 'absolute', right: -55, top: -75, width: 170 },
  heroTitle: { fontSize: 25, fontWeight: '800', lineHeight: 31, marginTop: 14 },
  heroText: { fontSize: 15, lineHeight: 22, marginTop: 5, maxWidth: 305 },
  summaryRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  summary: { fontSize: 14, lineHeight: 20 },
  treatmentLink: { alignItems: 'center', borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 11, padding: 13 },
  treatmentIcon: { alignItems: 'center', borderRadius: 11, height: 42, justifyContent: 'center', width: 42 },
  treatmentCopy: { flex: 1 },
  treatmentTitle: { fontSize: 16, fontWeight: '700', lineHeight: 22 },
  treatmentText: { fontSize: 13, lineHeight: 18 },
  newCare: { alignItems: 'center', borderRadius: 12, flexDirection: 'row', gap: 8, justifyContent: 'center', minHeight: 48, paddingHorizontal: 18 },
  newCareText: { fontSize: 15, fontWeight: '800' },
  inlineError: { fontSize: 14, lineHeight: 20 },
  refresh: { alignItems: 'center', borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 6, minHeight: 40, paddingHorizontal: 12 },
  refreshText: { fontSize: 14, fontWeight: '700' },
  separator: { height: 10 },
  empty: { alignItems: 'center', flex: 1, gap: 9, justifyContent: 'center', paddingHorizontal: 22, paddingVertical: 44 },
  emptyTitle: { fontSize: 19, fontWeight: '700', lineHeight: 25, textAlign: 'center' },
  emptyMessage: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  footer: { alignItems: 'center', gap: 9, paddingVertical: 20 },
  footerError: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  action: { alignItems: 'center', borderRadius: 11, justifyContent: 'center', minHeight: 44, paddingHorizontal: 20 },
  actionText: { fontSize: 15, fontWeight: '700' },
  end: { fontSize: 14, lineHeight: 20, paddingVertical: 20, textAlign: 'center' },
  pressed: { opacity: 0.76 },
});
