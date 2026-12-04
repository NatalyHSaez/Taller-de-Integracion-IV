import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { appState } from '../../../../core/application/session/app-state';
import { useAppState } from '../../../../core/presentation/session/use-app-state';
import {
  createDoctorPatientsController,
  formatDoctorPatientAge,
  formatDoctorPatientMode,
  formatDoctorPatientSex,
} from '../../application/use-cases/doctor-patients';
import type { DoctorPatientSummary } from '../../domain/doctor-patient';
import { ThemedText } from '../../../../shared/presentation/components/themed-text';
import { ThemedView } from '../../../../shared/presentation/components/themed-view';
import { useColorScheme } from '../../../../shared/presentation/hooks/use-color-scheme';
import { BrandColors, Colors, StatusColors, type AppTheme } from '../../../../shared/presentation/theme';

export default function DoctorPatientsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const { user, selectPatient, refreshPatients } = useAppState();
  const controller = useMemo(() => createDoctorPatientsController(), []);
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  const [openingPatientId, setOpeningPatientId] = useState<string | null>(null);
  const [navigationError, setNavigationError] = useState('');
  const doctorId = user?.role === 'doctor' ? user.id : null;

  useEffect(() => {
    void controller.setDoctor(doctorId);
  }, [controller, doctorId]);

  useFocusEffect(useCallback(() => {
    const current = controller.getState();
    if (doctorId && current.doctorId === doctorId && current.loaded) {
      void controller.refresh();
    }
  }, [controller, doctorId]));

  const openPatient = async (patientId: string) => {
    if (openingPatientId) return;
    setOpeningPatientId(patientId);
    setNavigationError('');
    try {
      await refreshPatients();
      selectPatient(patientId);
      if (appState.snapshot().selectedPatient?.id !== patientId) {
        throw new Error('El vínculo médico ya no está activo.');
      }
      router.push('/paciente-vinculado' as Href);
    } catch {
      setNavigationError('No fue posible abrir la ficha. Actualiza tus pacientes e inténtalo nuevamente.');
    } finally {
      setOpeningPatientId(null);
    }
  };

  if (user?.role !== 'doctor') {
    return (
      <ThemedView style={styles.center}>
        <MaterialCommunityIcons name="shield-lock-outline" size={48} color={theme.icon} />
        <ThemedText accessibilityRole="alert" style={styles.centerTitle}>
          Esta pantalla está disponible solo para profesionales de salud.
        </ThemedText>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.screen}>
      <FlatList
        data={state.items}
        keyExtractor={(item) => item.patientId}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Math.max(insets.bottom + 24, 36) },
          state.items.length === 0 && styles.grow,
        ]}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        refreshControl={
          <RefreshControl
            refreshing={state.refreshing}
            onRefresh={() => void controller.refresh()}
            tintColor={theme.primary}
            colors={[theme.primary]}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.hero}>
              <View style={styles.heroDecoration} />
              <MaterialCommunityIcons name="account-group-outline" size={36} color={BrandColors.onPrimary} />
              <ThemedText lightColor={BrandColors.onPrimary} darkColor={BrandColors.onPrimary} style={styles.heroTitle}>
                Mis pacientes
              </ThemedText>
              <ThemedText lightColor={BrandColors.onPrimaryMuted} darkColor={BrandColors.onPrimaryMuted} style={styles.heroText}>
                Revisa rápidamente la situación clínica de las personas vinculadas a tu cuenta profesional.
              </ThemedText>
            </View>
            {state.loaded && (
              <View style={styles.summaryRow}>
                <ThemedText style={[styles.summary, { color: theme.mutedText }]}>
                  {state.items.length === 1 ? '1 paciente vinculado' : `${state.items.length} pacientes vinculados`}
                </ThemedText>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Actualizar mis pacientes"
                  disabled={state.refreshing}
                  onPress={() => void controller.refresh()}
                  style={({ pressed }) => [styles.refresh, { borderColor: theme.border }, pressed && styles.pressed]}
                >
                  <MaterialCommunityIcons name="refresh" size={19} color={theme.primary} />
                  <ThemedText style={[styles.refreshText, { color: theme.primary }]}>Actualizar</ThemedText>
                </Pressable>
              </View>
            )}
            {state.error && state.items.length > 0 && (
              <ThemedText accessibilityRole="alert" style={[styles.inlineError, { color: theme.danger }]}>
                {state.error.message}
              </ThemedText>
            )}
            {!!navigationError && (
              <ThemedText accessibilityRole="alert" style={[styles.inlineError, { color: theme.danger }]}>
                {navigationError}
              </ThemedText>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <PatientCard
            item={item}
            theme={theme}
            opening={openingPatientId === item.patientId}
            disabled={openingPatientId !== null}
            onPress={() => void openPatient(item.patientId)}
          />
        )}
        ListEmptyComponent={
          state.loading || state.doctorId !== doctorId ? (
            <View style={styles.center} accessibilityLabel="Cargando pacientes vinculados">
              <ActivityIndicator size="large" color={theme.primary} />
              <ThemedText style={[styles.centerMessage, { color: theme.mutedText }]}>Cargando pacientes…</ThemedText>
            </View>
          ) : state.error ? (
            <EmptyState
              icon={state.error.kind === 'forbidden' ? 'shield-lock-outline' : 'cloud-alert-outline'}
              title={state.error.message}
              message="Puedes volver a intentar la consulta."
              action={{ label: 'Reintentar', onPress: () => void controller.refresh() }}
              theme={theme}
            />
          ) : (
            <EmptyState
              icon="account-search-outline"
              title="Sin pacientes vinculados"
              message="Cuando un paciente apruebe un vínculo médico aparecerá en esta pantalla."
              theme={theme}
            />
          )
        }
      />
    </ThemedView>
  );
}

function PatientCard({ item, theme, opening, disabled, onPress }: {
  item: DoctorPatientSummary;
  theme: AppTheme;
  opening: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const initials = item.fullName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  const alertsTone = item.openAlerts !== null && item.openAlerts > 0
    ? StatusColors.danger
    : StatusColors.normal;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Abrir ficha de ${item.fullName}`}
      accessibilityHint="Muestra el detalle clínico del paciente"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.border },
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.cardTop}>
        <View style={[styles.avatar, { backgroundColor: theme.primarySoft }]}>
          <ThemedText style={[styles.avatarText, { color: theme.primary }]}>{initials || 'P'}</ThemedText>
        </View>
        <View style={styles.cardTitleCopy}>
          <ThemedText style={styles.patientName} numberOfLines={2}>{item.fullName}</ThemedText>
          <ThemedText style={[styles.patientMeta, { color: theme.mutedText }]}>
            {formatDoctorPatientAge(item.age)} · {formatDoctorPatientSex(item.biologicalSex)}
          </ThemedText>
        </View>
        {item.openAlerts !== null && (
          <View
            accessibilityLabel={`${item.openAlerts} alertas abiertas`}
            style={[styles.alertBadge, { backgroundColor: alertsTone.background }]}
          >
            <MaterialCommunityIcons
              name={item.openAlerts > 0 ? 'alert-circle' : 'check-circle'}
              size={16}
              color={alertsTone.foreground}
            />
            <ThemedText style={[styles.alertBadgeText, { color: alertsTone.foreground }]}>
              {item.openAlerts}
            </ThemedText>
          </View>
        )}
        {opening
          ? <ActivityIndicator color={theme.primary} />
          : <MaterialCommunityIcons name="chevron-right" size={24} color={theme.primary} />}
      </View>

      <View style={[styles.modeRow, { backgroundColor: theme.surfaceMuted }]}>
        <MaterialCommunityIcons name="account-cog-outline" size={19} color={theme.primary} />
        <View style={styles.flex}>
          <ThemedText style={[styles.modeLabel, { color: theme.mutedText }]}>Modo de gestión</ThemedText>
          <ThemedText style={styles.modeValue}>{formatDoctorPatientMode(item.managementMode)}</ThemedText>
        </View>
      </View>

      <View style={styles.conditionsBlock}>
        <ThemedText style={[styles.conditionsLabel, { color: theme.mutedText }]}>Condiciones activas</ThemedText>
        {item.activeConditions === null ? (
          <ThemedText style={[styles.conditionsEmpty, { color: theme.mutedText }]}>No fue posible consultar las condiciones.</ThemedText>
        ) : item.activeConditions.length === 0 ? (
          <ThemedText style={[styles.conditionsEmpty, { color: theme.mutedText }]}>Sin condiciones activas registradas.</ThemedText>
        ) : (
          <View style={styles.chips}>
            {item.activeConditions.map((condition) => (
              <View key={condition.conditionCode} style={[styles.chip, { backgroundColor: theme.primarySoft }]}>
                <ThemedText style={[styles.chipText, { color: theme.primary }]}>{condition.conditionCode}</ThemedText>
              </View>
            ))}
          </View>
        )}
      </View>

      {item.openAlerts === 0 && (
        <View style={styles.noAlerts}>
          <MaterialCommunityIcons name="check-circle-outline" size={18} color={StatusColors.normal.foreground} />
          <ThemedText style={[styles.noAlertsText, { color: StatusColors.normal.foreground }]}>Sin alertas abiertas</ThemedText>
        </View>
      )}
      {item.openAlerts === null && (
        <ThemedText style={[styles.conditionsEmpty, { color: theme.mutedText }]}>Alertas no disponibles.</ThemedText>
      )}
      {item.incomplete && (
        <ThemedText style={[styles.incomplete, { color: theme.mutedText }]}>Parte del resumen no está disponible. Toca Actualizar para reintentar.</ThemedText>
      )}
    </Pressable>
  );
}

function EmptyState({ icon, title, message, action, theme }: {
  icon: 'account-search-outline' | 'shield-lock-outline' | 'cloud-alert-outline';
  title: string;
  message: string;
  action?: { label: string; onPress: () => void };
  theme: AppTheme;
}) {
  return (
    <View style={styles.center}>
      <MaterialCommunityIcons name={icon} size={48} color={theme.icon} />
      <ThemedText style={styles.centerTitle}>{title}</ThemedText>
      <ThemedText style={[styles.centerMessage, { color: theme.mutedText }]}>{message}</ThemedText>
      {action && (
        <Pressable
          accessibilityRole="button"
          onPress={action.onPress}
          style={({ pressed }) => [styles.action, { backgroundColor: theme.primary }, pressed && styles.pressed]}
        >
          <ThemedText lightColor={theme.onPrimary} darkColor={theme.onPrimary} style={styles.actionText}>{action.label}</ThemedText>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 16 },
  grow: { flexGrow: 1 },
  flex: { flex: 1 },
  header: { gap: 14, paddingBottom: 16, paddingTop: 16 },
  hero: { backgroundColor: BrandColors.primary, borderRadius: 22, minHeight: 184, overflow: 'hidden', padding: 21 },
  heroDecoration: { backgroundColor: BrandColors.heroHighlight, borderRadius: 100, height: 200, opacity: 0.45, position: 'absolute', right: -58, top: -82, width: 200 },
  heroTitle: { fontSize: 27, fontWeight: '800', lineHeight: 34, marginTop: 12 },
  heroText: { fontSize: 15, lineHeight: 22, marginTop: 5, maxWidth: 315 },
  summaryRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  summary: { flex: 1, fontSize: 14, lineHeight: 20 },
  refresh: { alignItems: 'center', borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 6, minHeight: 40, paddingHorizontal: 11 },
  refreshText: { fontSize: 14, fontWeight: '700' },
  inlineError: { fontSize: 14, lineHeight: 20 },
  separator: { height: 12 },
  card: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, gap: 14, padding: 16 },
  cardTop: { alignItems: 'center', flexDirection: 'row', gap: 11 },
  avatar: { alignItems: 'center', borderRadius: 14, height: 52, justifyContent: 'center', width: 52 },
  avatarText: { fontSize: 17, fontWeight: '800' },
  cardTitleCopy: { flex: 1, minWidth: 0 },
  patientName: { fontSize: 17, fontWeight: '800', lineHeight: 23 },
  patientMeta: { fontSize: 13, lineHeight: 19 },
  alertBadge: { alignItems: 'center', borderRadius: 15, flexDirection: 'row', gap: 4, minHeight: 30, paddingHorizontal: 9 },
  alertBadgeText: { fontSize: 13, fontWeight: '800' },
  modeRow: { alignItems: 'center', borderRadius: 12, flexDirection: 'row', gap: 10, padding: 12 },
  modeLabel: { fontSize: 12, lineHeight: 17 },
  modeValue: { fontSize: 14, fontWeight: '700', lineHeight: 20 },
  conditionsBlock: { gap: 7 },
  conditionsLabel: { fontSize: 12, fontWeight: '700', lineHeight: 18, textTransform: 'uppercase' },
  conditionsEmpty: { fontSize: 13, lineHeight: 19 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: { borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6 },
  chipText: { fontSize: 12, fontWeight: '800' },
  noAlerts: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  noAlertsText: { fontSize: 13, fontWeight: '700' },
  incomplete: { fontSize: 12, fontStyle: 'italic', lineHeight: 18 },
  center: { alignItems: 'center', flex: 1, gap: 10, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 48 },
  centerTitle: { fontSize: 19, fontWeight: '800', lineHeight: 26, textAlign: 'center' },
  centerMessage: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  action: { borderRadius: 11, marginTop: 4, minHeight: 44, paddingHorizontal: 22, paddingVertical: 11 },
  actionText: { fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.74 },
});
