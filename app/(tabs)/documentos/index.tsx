import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useCallback, useEffect, useRef } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { appState } from '@/src/core/application/session/app-state';
import { useAppState } from '@/src/core/presentation/session/use-app-state';
import type { ClinicalDocument } from '@/src/modules/care/domain/clinical-document';
import { DEMO_DOCUMENTS } from '@/src/modules/care/infrastructure/demo-documents';
import {
  DocumentCard,
  DocumentsEmpty,
  DocumentsHero,
  InfoNotice,
  SectionTitle,
  useDocumentsTheme,
} from '@/src/modules/care/presentation/components/documents-ui';
import { usePatientDocuments } from '@/src/modules/care/presentation/hooks/use-patient-documents';
import { useAuth } from '@/src/modules/identity/presentation/hooks/use-auth';
import { ThemedView } from '@/src/shared/presentation/components/themed-view';
import { BrandColors } from '@/src/shared/presentation/theme';

/**
 * Paciente cuyos documentos se listan: el propio si es paciente; el vinculado elegido si es
 * cuidador o médico. El backend valida el acceso real (403 si no corresponde).
 */
function patientIdFor(
  user: { id: string; roles: readonly string[] } | null | undefined,
  selectedId: string | undefined,
): string | null {
  if (!user) return null;
  if (user.roles.includes('PATIENT')) return user.id;
  if (user.roles.includes('CAREGIVER') || user.roles.includes('DOCTOR')) return selectedId ?? null;
  return null;
}

/** Datos del documento que viajan a la pantalla de detalle (los parámetros de ruta son texto). */
function detailParams(document: ClinicalDocument) {
  return {
    id: document.id,
    fileName: document.fileName,
    mimeType: document.mimeType,
    sizeBytes: String(document.sizeBytes),
    createdAt: document.createdAt,
  };
}

export default function DocumentosScreen() {
  const router = useRouter();
  const { selectedPatient, sessionMode, patients, selectPatient } = useAppState();
  const { user } = useAuth();
  // Solo el médico puede subir documentos (el backend lo exige en cada consulta).
  const isDoctor = Boolean(user?.roles.includes('DOCTOR'));
  const { theme } = useDocumentsTheme();

  const isBackend = sessionMode === 'backend';
  const patientId = isBackend ? patientIdFor(user, selectedPatient?.id) : null;
  const real = usePatientDocuments(patientId);

  // Al volver a esta pantalla (por ejemplo, tras subir un documento) se recarga el listado.
  const firstFocus = useRef(true);
  const refreshDocuments = real.refresh;
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      if (isBackend && patientId) void refreshDocuments();
    }, [isBackend, patientId, refreshDocuments]),
  );

  // Médicos y cuidadores: carga sus pacientes vinculados (el inicio lo hace para cuidadores).
  const linked = isBackend && Boolean(user?.roles.some((role) => role === 'CAREGIVER' || role === 'DOCTOR'));
  useEffect(() => {
    if (linked) void appState.loadRealPatients().catch(() => {});
  }, [linked, user?.id]);

  // Con sesión conectada nunca se muestran datos de ejemplo.
  const documents: readonly ClinicalDocument[] = isBackend ? real.items : DEMO_DOCUMENTS;
  const total = isBackend ? (real.loading ? null : real.total) : DEMO_DOCUMENTS.length;

  const emptyState = !isBackend ? (
    <DocumentsEmpty title="No hay documentos registrados" text="Cuando tu médico adjunte recetas u otros archivos, aparecerán aquí." />
  ) : !patientId ? (
    <DocumentsEmpty icon="account-search-outline" title="Selecciona un paciente" text="Elige un paciente para ver sus documentos." />
  ) : real.loading ? (
    <View style={styles.loading}>
      <ActivityIndicator color={theme.primary} />
    </View>
  ) : real.error ? (
    <DocumentsEmpty
      icon="alert-circle-outline"
      title="No se pudieron cargar los documentos"
      text={real.error}
      action={{ label: 'Reintentar', onPress: () => void real.retry() }}
    />
  ) : (
    <DocumentsEmpty title="No hay documentos registrados" text="Cuando tu médico adjunte recetas u otros archivos a una consulta, aparecerán aquí." />
  );

  const footer = isBackend && real.items.length > 0 ? (
    real.loadingMore ? (
      <View style={styles.footer}>
        <ActivityIndicator color={theme.primary} />
      </View>
    ) : real.error ? (
      <Pressable accessibilityRole="button" onPress={() => void real.retry()} style={styles.footer}>
        <Text style={[styles.footerText, { color: theme.primary }]}>{real.error} Toca para reintentar.</Text>
      </Pressable>
    ) : null
  ) : null;

  return (
    <ThemedView style={styles.container}>
      <FlatList
        data={documents}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        refreshControl={
          isBackend ? (
            <RefreshControl refreshing={real.refreshing} onRefresh={() => void real.refresh()} tintColor={theme.primary} colors={[theme.primary]} />
          ) : undefined
        }
        onEndReached={isBackend ? () => real.loadMore() : undefined}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={
          <View style={styles.header}>
            <DocumentsHero total={total} />
            {isBackend && !patientId && patients.length > 0 && (
              <View style={styles.picker}>
                <SectionTitle>Elige un paciente</SectionTitle>
                {patients.map((patient) => (
                  <Pressable
                    key={patient.id}
                    accessibilityRole="button"
                    onPress={() => selectPatient(patient.id)}
                    style={({ pressed }) => [styles.pickerItem, { backgroundColor: theme.surface, borderColor: theme.border, opacity: pressed ? 0.85 : 1 }]}>
                    <Text style={[styles.pickerText, { color: theme.text }]}>{patient.name}</Text>
                    <MaterialCommunityIcons name="chevron-right" size={22} color={theme.primary} />
                  </Pressable>
                ))}
              </View>
            )}
            {!isBackend && (
              <InfoNotice text="Vista previa con documentos de ejemplo. Con sesión conectada verás tus documentos reales." />
            )}
            <SectionTitle>Todos tus documentos</SectionTitle>
          </View>
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={emptyState}
        ListFooterComponent={footer}
        renderItem={({ item }) => (
          <DocumentCard
            document={item}
            onOpen={() => router.push({ pathname: '/documentos/[id]', params: detailParams(item) })}
          />
        )}
      />

      {/* FAB — Subir documento (solo médicos) */}
      {isDoctor && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Subir documento"
          onPress={() => router.push('/documentos/subir')}
          style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}>
          <MaterialCommunityIcons name="plus" size={26} color={BrandColors.onPrimary} />
          <Text style={styles.fabLabel}>Subir</Text>
        </Pressable>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { paddingBottom: 90, paddingHorizontal: 16, paddingTop: 18 },
  header: { gap: 16, marginBottom: 12 },
  separator: { height: 12 },
  loading: { alignItems: 'center', paddingVertical: 40 },
  footer: { alignItems: 'center', paddingVertical: 16 },
  footerText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  picker: { gap: 8 },
  pickerItem: { alignItems: 'center', borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14 },
  pickerText: { fontSize: 16, fontWeight: '600' },
  fab: {
    alignItems: 'center',
    backgroundColor: BrandColors.primary,
    borderRadius: 28,
    bottom: 24,
    elevation: 6,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 14,
    position: 'absolute',
    right: 20,
    shadowColor: BrandColors.shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
  },
  fabPressed: { opacity: 0.85, transform: [{ scale: 0.96 }] },
  fabLabel: { color: BrandColors.onPrimary, fontSize: 15, fontWeight: '700' },
});
