import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { createConsultationDetailController } from '../../application/use-cases/consultations';
import { medicalCareGateway } from '../../application/ports/medical-care-port';
import type { Prescription } from '../../domain/consultation';
import type { ClinicalDocument } from '../../domain/clinical-document';
import { formatFileSize } from '../../domain/clinical-document';
import { useAppState } from '../../../../core/presentation/session/use-app-state';
import { ConsultationStatusBadge, formatConsultationDate } from '../components/consultation-card';
import { ThemedText } from '../../../../shared/presentation/components/themed-text';
import { ThemedView } from '../../../../shared/presentation/components/themed-view';
import { useColorScheme } from '../../../../shared/presentation/hooks/use-color-scheme';
import { Colors, type AppTheme } from '../../../../shared/presentation/theme';

export default function ConsultationDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ consultationId?: string | string[] }>();
  const consultationId = Array.isArray(params.consultationId) ? params.consultationId[0] : params.consultationId;
  const insets = useSafeAreaInsets();
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme === 'dark' ? 'dark' : 'light'];
  const controller = useMemo(() => createConsultationDetailController(), []);
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  const { user } = useAppState();

  useEffect(() => {
    if (consultationId) void controller.open(consultationId);
  }, [consultationId, controller]);

  if (!consultationId) {
    return <DetailError message="Atención no encontrada." onRetry={null} theme={theme} />;
  }
  if (state.loading || state.consultationId !== consultationId) {
    return (
      <ThemedView style={styles.center} accessibilityLabel="Cargando detalle de atención">
        <ActivityIndicator size="large" color={theme.primary} />
        <ThemedText style={[styles.centerMessage, { color: theme.mutedText }]}>Cargando detalle…</ThemedText>
      </ThemedView>
    );
  }
  if (state.error || !state.item) {
    return <DetailError message={state.error?.message ?? 'Atención no encontrada.'} onRetry={() => void controller.retry()} theme={theme} />;
  }

  const consultation = state.item;
  const [documents, setDocuments] = useState<ClinicalDocument[]>([]);

  useEffect(() => {
    if (!consultationId) return;
    let active = true;
    medicalCareGateway()
      .listConsultationDocuments(consultationId)
      .then((docs) => { if (active) setDocuments(docs); })
      .catch(() => {});
    return () => { active = false; };
  }, [consultationId]);

  const openDocument = useCallback(async (doc: ClinicalDocument) => {
    if (doc.url) {
      try {
        await Linking.openURL(doc.url);
      } catch {
        Alert.alert('Error', 'No se pudo abrir el documento.');
      }
    }
  }, []);

  return (
    <ThemedView style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom + 24, 36) }]}>
        <View style={[styles.summaryCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.summaryTop}>
            <View style={[styles.icon, { backgroundColor: theme.primarySoft }]}>
              <MaterialCommunityIcons name="stethoscope" size={28} color={theme.primary} />
            </View>
            <View style={styles.summaryCopy}>
              <ThemedText style={styles.date}>{formatConsultationDate(consultation.occurredAt)}</ThemedText>
              <ThemedText style={[styles.doctor, { color: theme.mutedText }]}>
                {state.doctorName || 'Profesional de salud'}
              </ThemedText>
            </View>
            <ConsultationStatusBadge status={consultation.status} />
          </View>
        </View>

        {user?.role === 'doctor' && consultation.status === 'DRAFT' && consultation.doctorId === user.id && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Editar atención"
            onPress={() => router.push({
              pathname: '/atencion/[consultationId]/editar',
              params: { consultationId: consultation.id },
            } as unknown as Href)}
            style={({ pressed }) => [styles.editButton, { backgroundColor: theme.primary }, pressed && styles.pressed]}
          >
            <MaterialCommunityIcons name="file-document-edit-outline" size={21} color={theme.onPrimary} />
            <ThemedText lightColor={theme.onPrimary} darkColor={theme.onPrimary} style={styles.editButtonText}>
              Editar atención
            </ThemedText>
          </Pressable>
        )}

        <DetailSection title="Motivo" value={consultation.reason} theme={theme} icon="clipboard-text-outline" />
        <DetailSection title="Impresión clínica" value={consultation.clinicalImpression} theme={theme} icon="text-box-search-outline" />
        <DetailSection title="Observaciones" value={consultation.observations} theme={theme} icon="note-text-outline" />
        <DetailSection title="Indicaciones" value={consultation.indications} theme={theme} icon="clipboard-check-outline" />

        <View style={styles.prescriptionsBlock}>
          <View style={styles.sectionHeading}>
            <MaterialCommunityIcons name="pill" size={22} color={theme.primary} />
            <ThemedText style={styles.sectionTitle}>Prescripciones</ThemedText>
          </View>
          {consultation.prescriptions.length === 0 ? (
            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <ThemedText style={[styles.emptyPrescription, { color: theme.mutedText }]}>Esta atención no tiene prescripciones registradas.</ThemedText>
            </View>
          ) : consultation.prescriptions.map((prescription) => (
            <PrescriptionCard key={prescription.id} prescription={prescription} theme={theme} />
          ))}
        </View>

        {documents.length > 0 && (
          <View style={styles.prescriptionsBlock}>
            <View style={styles.sectionHeading}>
              <MaterialCommunityIcons name="file-document-outline" size={22} color={theme.primary} />
              <ThemedText style={styles.sectionTitle}>Documentos clínicos</ThemedText>
            </View>
            {documents.map((doc) => (
              <Pressable
                key={doc.id}
                accessibilityRole="button"
                accessibilityLabel={`Abrir documento ${doc.fileName}`}
                onPress={() => void openDocument(doc)}
                style={({ pressed }) => [styles.docCard, { backgroundColor: theme.surface, borderColor: theme.border }, pressed && styles.pressed]}
              >
                <MaterialCommunityIcons
                  name={doc.mimeType === 'application/pdf' ? 'file-pdf-box' : 'file-image-outline'}
                  size={28}
                  color={theme.primary}
                />
                <View style={styles.docInfo}>
                  <ThemedText style={styles.docName} numberOfLines={1}>{doc.fileName}</ThemedText>
                  <ThemedText style={[styles.docMeta, { color: theme.mutedText }]}>{formatFileSize(doc.sizeBytes)}</ThemedText>
                </View>
                <MaterialCommunityIcons name="open-in-new" size={20} color={theme.mutedText} />
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
    </ThemedView>
  );
}

function DetailSection({ title, value, theme, icon }: {
  title: string;
  value: string | null;
  theme: AppTheme;
  icon: 'clipboard-text-outline' | 'text-box-search-outline' | 'note-text-outline' | 'clipboard-check-outline';
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeading}>
        <MaterialCommunityIcons name={icon} size={22} color={theme.primary} />
        <ThemedText style={styles.sectionTitle}>{title}</ThemedText>
      </View>
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <ThemedText style={[styles.sectionValue, !value && { color: theme.mutedText }]}>
          {value || 'Sin información registrada.'}
        </ThemedText>
      </View>
    </View>
  );
}

function PrescriptionCard({ prescription, theme }: { prescription: Prescription; theme: AppTheme }) {
  return (
    <View style={[styles.card, styles.prescription, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <ThemedText style={styles.medication}>{prescription.medicationName}</ThemedText>
      <ThemedText style={[styles.prescriptionLine, { color: theme.mutedText }]}>
        {prescription.dose} · {prescription.frequency}
      </ThemedText>
      {prescription.duration && (
        <ThemedText style={[styles.prescriptionLine, { color: theme.mutedText }]}>Duración: {prescription.duration}</ThemedText>
      )}
      {prescription.instructions && (
        <ThemedText style={[styles.instructions, { color: theme.mutedText }]}>{prescription.instructions}</ThemedText>
      )}
    </View>
  );
}

function DetailError({ message, onRetry, theme }: { message: string; onRetry: (() => void) | null; theme: AppTheme }) {
  return (
    <ThemedView style={styles.center}>
      <MaterialCommunityIcons name="cloud-alert-outline" size={46} color={theme.icon} />
      <ThemedText accessibilityRole="alert" style={styles.errorTitle}>{message}</ThemedText>
      {onRetry && (
        <Pressable accessibilityRole="button" onPress={onRetry} style={({ pressed }) => [styles.retry, { backgroundColor: theme.primary }, pressed && styles.pressed]}>
          <ThemedText lightColor={theme.onPrimary} darkColor={theme.onPrimary} style={styles.retryText}>Reintentar</ThemedText>
        </Pressable>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: 18, padding: 16 },
  center: { alignItems: 'center', flex: 1, gap: 12, justifyContent: 'center', padding: 24 },
  centerMessage: { fontSize: 15, lineHeight: 22 },
  errorTitle: { fontSize: 18, fontWeight: '700', lineHeight: 25, textAlign: 'center' },
  retry: { borderRadius: 11, minHeight: 44, paddingHorizontal: 22, paddingVertical: 11 },
  retryText: { fontSize: 15, fontWeight: '700' },
  summaryCard: { borderRadius: 17, borderWidth: StyleSheet.hairlineWidth, padding: 17 },
  summaryTop: { alignItems: 'center', flexDirection: 'row', gap: 11 },
  icon: { alignItems: 'center', borderRadius: 13, height: 50, justifyContent: 'center', width: 50 },
  summaryCopy: { flex: 1, minWidth: 0 },
  editButton: { alignItems: 'center', borderRadius: 12, flexDirection: 'row', gap: 8, justifyContent: 'center', minHeight: 48, paddingHorizontal: 18 },
  editButtonText: { fontSize: 15, fontWeight: '800' },
  date: { fontSize: 17, fontWeight: '800', lineHeight: 23 },
  doctor: { fontSize: 14, lineHeight: 20 },
  section: { gap: 9 },
  sectionHeading: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  sectionTitle: { fontSize: 18, fontWeight: '700', lineHeight: 24 },
  card: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 15 },
  sectionValue: { fontSize: 15, lineHeight: 23 },
  prescriptionsBlock: { gap: 10 },
  prescription: { gap: 4 },
  medication: { fontSize: 16, fontWeight: '800', lineHeight: 22 },
  prescriptionLine: { fontSize: 14, lineHeight: 20 },
  instructions: { fontSize: 14, fontStyle: 'italic', lineHeight: 20, marginTop: 4 },
  emptyPrescription: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  pressed: { opacity: 0.76 },
  docCard: { alignItems: 'center', borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 12, padding: 14 },
  docInfo: { flex: 1, minWidth: 0 },
  docName: { fontSize: 15, fontWeight: '700' },
  docMeta: { fontSize: 13, lineHeight: 18 },
});
