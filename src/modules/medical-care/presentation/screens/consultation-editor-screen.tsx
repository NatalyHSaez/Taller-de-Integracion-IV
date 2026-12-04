import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import type { ComponentProps, ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppState } from '../../../../core/presentation/session/use-app-state';
import { createConsultationManagementController } from '../../application/use-cases/consultation-management';
import { medicalCareGateway } from '../../application/ports/medical-care-port';
import type { PrescriptionRequest } from '../../domain/consultation';
import type { ClinicalDocument } from '../../domain/clinical-document';
import { formatFileSize } from '../../domain/clinical-document';
import { generatePrescriptionPdf, generateExamOrderPdf, type ExamOrderItem } from '../utils/pdf-generator';
import { ThemedText } from '../../../../shared/presentation/components/themed-text';
import { ThemedView } from '../../../../shared/presentation/components/themed-view';
import { useColorScheme } from '../../../../shared/presentation/hooks/use-color-scheme';
import { Colors, type AppTheme } from '../../../../shared/presentation/theme';

type EditablePrescription = PrescriptionRequest & { localId: string };
type EditableExamOrder = ExamOrderItem & { localId: string };

function localDateTime(iso = new Date().toISOString()): string {
  const date = new Date(iso);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function nullable(value: string): string | null {
  return value.trim() || null;
}

function newPrescription(): EditablePrescription {
  return {
    localId: `${Date.now()}-${Math.random()}`,
    medicationName: '',
    dose: '',
    frequency: '',
    duration: null,
    instructions: null,
  };
}

function newExamOrder(): EditableExamOrder {
  return {
    localId: `${Date.now()}-${Math.random()}`,
    examName: '',
    indication: '',
  };
}

export default function ConsultationEditorScreen() {
  const params = useLocalSearchParams<{ consultationId?: string | string[] }>();
  const consultationId = Array.isArray(params.consultationId) ? params.consultationId[0] : params.consultationId;
  const editing = Boolean(consultationId);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const { user, selectedPatient } = useAppState();
  const controller = useMemo(() => createConsultationManagementController(), []);
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  const initializedId = useRef<string | null>(null);

  const [reason, setReason] = useState('');
  const [occurredAt, setOccurredAt] = useState(() => localDateTime());
  const [clinicalImpression, setClinicalImpression] = useState('');
  const [observations, setObservations] = useState('');
  const [indications, setIndications] = useState('');
  const [prescriptions, setPrescriptions] = useState<EditablePrescription[]>([]);
  const [examOrders, setExamOrders] = useState<EditableExamOrder[]>([]);
  const [documents, setDocuments] = useState<ClinicalDocument[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [generatingPdf, setGeneratingPdf] = useState<'prescription' | 'exam' | null>(null);

  useEffect(() => {
    if (consultationId) void controller.open(consultationId);
  }, [consultationId, controller]);

  // Cargar documentos al abrir un borrador
  useEffect(() => {
    if (!consultationId) return;
    let active = true;
    medicalCareGateway().listConsultationDocuments(consultationId)
      .then((docs) => { if (active) setDocuments(docs); })
      .catch(() => {}); // silencioso: documentos son opcionales
    return () => { active = false; };
  }, [consultationId]);

  useEffect(() => {
    if (!state.item || initializedId.current === state.item.id) return;
    initializedId.current = state.item.id;
    setReason(state.item.reason);
    setOccurredAt(localDateTime(state.item.occurredAt));
    setClinicalImpression(state.item.clinicalImpression ?? '');
    setObservations(state.item.observations ?? '');
    setIndications(state.item.indications ?? '');
    setPrescriptions(state.item.prescriptions.map((prescription) => ({
      localId: prescription.id,
      medicationName: prescription.medicationName,
      dose: prescription.dose,
      frequency: prescription.frequency,
      duration: prescription.duration,
      durationDays: prescription.durationDays,
      instructions: prescription.instructions,
    })));
  }, [state.item]);

  const verifiedDoctor = user?.role === 'doctor' && user.doctorStatus === 'VERIFIED';
  const ownsDraft = !editing || (state.item?.status === 'DRAFT' && state.item.doctorId === user?.id);
  const busy = state.loading || state.action !== null;

  const isoDate = () => {
    const parsed = new Date(occurredAt);
    return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : occurredAt;
  };

  const saveDraft = async () => {
    controller.clearMessage();
    if (!editing) {
      const item = await controller.create({
        patientId: selectedPatient?.id ?? '',
        reason,
        occurredAt: isoDate(),
      });
      if (item) {
        Alert.alert('Atención creada', 'El borrador fue creado correctamente. Ya puedes completar los datos clínicos.');
        router.replace({
          pathname: '/atencion/[consultationId]/editar',
          params: { consultationId: item.id },
        } as unknown as Href);
      }
      return;
    }
    await controller.update({
      reason,
      occurredAt: isoDate(),
      clinicalImpression: nullable(clinicalImpression),
      observations: nullable(observations),
      indications: nullable(indications),
    });
  };

  const savePrescriptions = async () => {
    controller.clearMessage();
    await controller.savePrescriptions({
      prescriptions: prescriptions.map(({ localId: _localId, ...prescription }) => ({
        ...prescription,
        medicationName: prescription.medicationName.trim(),
        dose: prescription.dose.trim(),
        frequency: prescription.frequency.trim(),
        duration: nullable(prescription.duration ?? ''),
        instructions: nullable(prescription.instructions ?? ''),
      })),
      indications: nullable(indications),
    });
  };

  const confirmFinalize = () => {
    Alert.alert(
      'Finalizar atención',
      'Una atención finalizada no se puede volver a editar. ¿Deseas continuar?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Finalizar',
          style: 'destructive',
          onPress: () => void controller.finalize().then((item) => {
            if (item) {
              Alert.alert('Atención finalizada', 'La atención quedó finalizada correctamente.');
              router.replace('/atencion' as unknown as Href);
            }
          }),
        },
      ],
    );
  };

  const updatePrescription = (localId: string, field: keyof PrescriptionRequest, value: string) => {
    setPrescriptions((current) => current.map((prescription) => prescription.localId === localId
      ? { ...prescription, [field]: value }
      : prescription));
  };

  const updateExamOrder = (localId: string, field: keyof ExamOrderItem, value: string) => {
    setExamOrders((current) => current.map((order) => order.localId === localId
      ? { ...order, [field]: value }
      : order));
  };

  const generatePrescriptionDoc = async () => {
    if (!consultationId || prescriptions.length === 0) return;
    const incomplete = prescriptions.some((p) => !p.medicationName.trim() || !p.dose.trim() || !p.frequency.trim());
    if (incomplete) {
      Alert.alert('Datos incompletos', 'Completa medicamento, dosis y frecuencia en cada prescripción antes de generar el PDF.');
      return;
    }
    try {
      setGeneratingPdf('prescription');
      setUploadProgress(0);
      const doc = await generatePrescriptionPdf(
        consultationId,
        prescriptions.map((p) => ({
          medicationName: p.medicationName.trim(),
          dose: p.dose.trim(),
          frequency: p.frequency.trim(),
          duration: p.duration?.trim() || null,
          instructions: p.instructions?.trim() || null,
        })),
        selectedPatient?.name ?? 'Paciente',
        user?.name ?? 'Profesional de salud',
        setUploadProgress,
      );
      setDocuments((current) => [...current, doc]);
      Alert.alert('PDF generado', 'La receta fue generada y guardada en documentos clínicos.');
    } catch (cause) {
      Alert.alert('Error', cause instanceof Error ? cause.message : 'No se pudo generar el PDF de la receta.');
    } finally {
      setGeneratingPdf(null);
      setUploadProgress(null);
    }
  };

  const generateExamOrderDoc = async () => {
    if (!consultationId || examOrders.length === 0) return;
    const incomplete = examOrders.some((o) => !o.examName.trim());
    if (incomplete) {
      Alert.alert('Datos incompletos', 'Ingresa el nombre de cada examen antes de generar el PDF.');
      return;
    }
    try {
      setGeneratingPdf('exam');
      setUploadProgress(0);
      const doc = await generateExamOrderPdf(
        consultationId,
        examOrders.map((o) => ({
          examName: o.examName.trim(),
          indication: o.indication.trim(),
        })),
        selectedPatient?.name ?? 'Paciente',
        user?.name ?? 'Profesional de salud',
        setUploadProgress,
      );
      setDocuments((current) => [...current, doc]);
      Alert.alert('PDF generado', 'La orden de examen fue generada y guardada en documentos clínicos.');
    } catch (cause) {
      Alert.alert('Error', cause instanceof Error ? cause.message : 'No se pudo generar el PDF de la orden.');
    } finally {
      setGeneratingPdf(null);
      setUploadProgress(null);
    }
  };

  const pickDocument = async () => {
    if (!consultationId) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'image/jpeg', 'image/png'],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      setUploadProgress(0);
      const doc = await medicalCareGateway().uploadConsultationDocument(
        consultationId,
        { uri: asset.uri, name: asset.name, mimeType: asset.mimeType },
        setUploadProgress,
      );
      setDocuments((current) => [...current, doc]);
    } catch (cause) {
      Alert.alert('Error', cause instanceof Error ? cause.message : 'No se pudo subir el documento.');
    } finally {
      setUploadProgress(null);
    }
  };

  const pickImage = async () => {
    if (!consultationId) return;
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'images',
        quality: 0.8,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const name = asset.fileName ?? `foto-${Date.now()}.jpg`;
      setUploadProgress(0);
      const doc = await medicalCareGateway().uploadConsultationDocument(
        consultationId,
        { uri: asset.uri, name, mimeType: asset.type === 'image' ? 'image/jpeg' : (asset.mimeType ?? 'image/jpeg') },
        setUploadProgress,
      );
      setDocuments((current) => [...current, doc]);
    } catch (cause) {
      Alert.alert('Error', cause instanceof Error ? cause.message : 'No se pudo subir la imagen.');
    } finally {
      setUploadProgress(null);
    }
  };

  if (user?.role !== 'doctor') {
    return <BlockedEditor message="Solo los profesionales de salud pueden administrar atenciones." theme={theme} />;
  }
  if (!verifiedDoctor) {
    return <BlockedEditor message="Tu cuenta profesional debe estar verificada para administrar atenciones." theme={theme} />;
  }
  if (!editing && !selectedPatient) {
    return <BlockedEditor message="Selecciona un paciente antes de crear una atención." theme={theme} />;
  }
  if (editing && (state.loading || state.consultationId !== consultationId)) {
    return <LoadingEditor theme={theme} />;
  }
  if (editing && (state.error?.kind === 'not_found' || (!state.loading && !state.item))) {
    return <BlockedEditor message={state.error?.message ?? 'Atención no encontrada.'} theme={theme} />;
  }
  if (!ownsDraft) {
    return <BlockedEditor message="Esta atención no es un borrador editable de tu cuenta profesional." theme={theme} />;
  }

  return (
    <ThemedView style={styles.screen}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom + 28, 40) }]}
      >
        <View style={[styles.notice, { backgroundColor: theme.primarySoft, borderColor: theme.border }]}>
          <MaterialCommunityIcons name="file-document-edit-outline" size={24} color={theme.primary} />
          <View style={styles.flex}>
            <ThemedText style={styles.noticeTitle}>{editing ? 'Borrador en edición' : 'Nueva atención'}</ThemedText>
            <ThemedText style={[styles.noticeText, { color: theme.mutedText }]}>
              {editing
                ? 'Guarda los cambios antes de finalizar la atención.'
                : `Paciente: ${selectedPatient?.name ?? 'Paciente seleccionado'}`}
            </ThemedText>
          </View>
        </View>

        <Section title="Datos de la atención" icon="stethoscope" theme={theme}>
          <Field label="Motivo *" value={reason} onChangeText={setReason} placeholder="Motivo de la consulta" theme={theme} />
          <Field
            label="Fecha y hora *"
            value={occurredAt}
            onChangeText={setOccurredAt}
            placeholder="AAAA-MM-DDTHH:mm"
            autoCapitalize="none"
            theme={theme}
          />
          {editing && (
            <>
              <Field label="Impresión clínica" value={clinicalImpression} onChangeText={setClinicalImpression} multiline placeholder="Evaluación profesional" theme={theme} />
              <Field label="Observaciones" value={observations} onChangeText={setObservations} multiline placeholder="Observaciones relevantes" theme={theme} />
              <Field label="Indicaciones" value={indications} onChangeText={setIndications} multiline placeholder="Indicaciones para el paciente" theme={theme} />
            </>
          )}
          <PrimaryButton
            label={editing ? 'Guardar datos clínicos' : 'Crear borrador'}
            icon="content-save-outline"
            loading={state.action === (editing ? 'update' : 'create')}
            disabled={busy}
            onPress={() => void saveDraft()}
            theme={theme}
          />
        </Section>

        {editing && (
          <Section title="Prescripciones" icon="pill" theme={theme}>
            {prescriptions.length === 0 && (
              <ThemedText style={[styles.emptyText, { color: theme.mutedText }]}>No hay medicamentos agregados.</ThemedText>
            )}
            {prescriptions.map((prescription, index) => (
              <View key={prescription.localId} style={[styles.prescription, { borderColor: theme.border }]}>
                <View style={styles.prescriptionHeader}>
                  <ThemedText style={styles.prescriptionTitle}>Medicamento {index + 1}</ThemedText>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Eliminar medicamento ${index + 1}`}
                    disabled={busy}
                    onPress={() => setPrescriptions((current) => current.filter((item) => item.localId !== prescription.localId))}
                    style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
                  >
                    <MaterialCommunityIcons name="delete-outline" size={22} color={theme.danger} />
                  </Pressable>
                </View>
                <Field label="Medicamento *" value={prescription.medicationName} onChangeText={(value) => updatePrescription(prescription.localId, 'medicationName', value)} placeholder="Nombre" theme={theme} />
                <Field label="Dosis *" value={prescription.dose} onChangeText={(value) => updatePrescription(prescription.localId, 'dose', value)} placeholder="Ej. 500 mg" theme={theme} />
                <Field label="Frecuencia *" value={prescription.frequency} onChangeText={(value) => updatePrescription(prescription.localId, 'frequency', value)} placeholder="Ej. cada 8 horas" theme={theme} />
                <Field label="Duración" value={prescription.duration ?? ''} onChangeText={(value) => updatePrescription(prescription.localId, 'duration', value)} placeholder="Ej. 7 días" theme={theme} />
                <Field label="Instrucciones" value={prescription.instructions ?? ''} onChangeText={(value) => updatePrescription(prescription.localId, 'instructions', value)} multiline placeholder="Indicaciones de administración" theme={theme} />
              </View>
            ))}
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => setPrescriptions((current) => [...current, newPrescription()])}
              style={({ pressed }) => [styles.secondaryButton, { borderColor: theme.primary }, pressed && styles.pressed]}
            >
              <MaterialCommunityIcons name="plus" size={20} color={theme.primary} />
              <ThemedText style={[styles.secondaryButtonText, { color: theme.primary }]}>Agregar medicamento</ThemedText>
            </Pressable>
            <PrimaryButton
              label="Guardar prescripciones"
              icon="content-save-outline"
              loading={state.action === 'prescriptions'}
              disabled={busy}
              onPress={() => void savePrescriptions()}
              theme={theme}
            />
            {prescriptions.length > 0 && (
              <Pressable
                accessibilityRole="button"
                disabled={busy || generatingPdf !== null}
                onPress={() => void generatePrescriptionDoc()}
                style={({ pressed }) => [styles.pdfButton, { backgroundColor: theme.primarySoft, borderColor: theme.primary }, pressed && styles.pressed]}
              >
                {generatingPdf === 'prescription'
                  ? <ActivityIndicator size="small" color={theme.primary} />
                  : <MaterialCommunityIcons name="file-pdf-box" size={20} color={theme.primary} />}
                <ThemedText style={[styles.pdfButtonText, { color: theme.primary }]}>Generar receta PDF</ThemedText>
              </Pressable>
            )}
          </Section>
        )}

        {editing && (
          <Section title="Órdenes de examen" icon="clipboard-pulse-outline" theme={theme}>
            {examOrders.length === 0 && (
              <ThemedText style={[styles.emptyText, { color: theme.mutedText }]}>No hay exámenes solicitados.</ThemedText>
            )}
            {examOrders.map((order, index) => (
              <View key={order.localId} style={[styles.prescription, { borderColor: theme.border }]}>
                <View style={styles.prescriptionHeader}>
                  <ThemedText style={styles.prescriptionTitle}>Examen {index + 1}</ThemedText>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Eliminar examen ${index + 1}`}
                    disabled={busy}
                    onPress={() => setExamOrders((current) => current.filter((item) => item.localId !== order.localId))}
                    style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
                  >
                    <MaterialCommunityIcons name="delete-outline" size={22} color={theme.danger} />
                  </Pressable>
                </View>
                <Field label="Nombre del examen *" value={order.examName} onChangeText={(value) => updateExamOrder(order.localId, 'examName', value)} placeholder="Ej. Hemograma completo" theme={theme} />
                <Field label="Indicación clínica" value={order.indication} onChangeText={(value) => updateExamOrder(order.localId, 'indication', value)} multiline placeholder="Motivo del examen o instrucciones" theme={theme} />
              </View>
            ))}
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => setExamOrders((current) => [...current, newExamOrder()])}
              style={({ pressed }) => [styles.secondaryButton, { borderColor: theme.primary }, pressed && styles.pressed]}
            >
              <MaterialCommunityIcons name="plus" size={20} color={theme.primary} />
              <ThemedText style={[styles.secondaryButtonText, { color: theme.primary }]}>Agregar examen</ThemedText>
            </Pressable>
            {examOrders.length > 0 && (
              <Pressable
                accessibilityRole="button"
                disabled={busy || generatingPdf !== null}
                onPress={() => void generateExamOrderDoc()}
                style={({ pressed }) => [styles.pdfButton, { backgroundColor: theme.primarySoft, borderColor: theme.primary }, pressed && styles.pressed]}
              >
                {generatingPdf === 'exam'
                  ? <ActivityIndicator size="small" color={theme.primary} />
                  : <MaterialCommunityIcons name="file-pdf-box" size={20} color={theme.primary} />}
                <ThemedText style={[styles.pdfButtonText, { color: theme.primary }]}>Generar orden de examen PDF</ThemedText>
              </Pressable>
            )}
          </Section>
        )}

        {editing && (
          <Section title="Documentos clínicos" icon="file-document-outline" theme={theme}>
            <ThemedText style={[styles.emptyText, { color: theme.mutedText }]}>
              Exámenes, informes o imágenes clínicas. PDF, JPG o PNG (máx. 10 MB).
            </ThemedText>
            {documents.map((doc) => (
              <View key={doc.id} style={[styles.docItem, { backgroundColor: theme.surfaceMuted, borderColor: theme.border }]}>
                <MaterialCommunityIcons
                  name={doc.mimeType === 'application/pdf' ? 'file-pdf-box' : 'file-image-outline'}
                  size={24}
                  color={theme.primary}
                />
                <View style={styles.flex}>
                  <ThemedText style={styles.docName} numberOfLines={1}>{doc.fileName}</ThemedText>
                  <ThemedText style={[styles.docSize, { color: theme.mutedText }]}>{formatFileSize(doc.sizeBytes)}</ThemedText>
                </View>
                <MaterialCommunityIcons name="check-circle" size={20} color={theme.primary} />
              </View>
            ))}
            {uploadProgress !== null ? (
              <View style={[styles.progressBar, { backgroundColor: theme.border }]}>
                <View style={[styles.progressFill, { backgroundColor: theme.primary, width: `${Math.round(uploadProgress * 100)}%` }]} />
              </View>
            ) : (
              <View style={styles.docButtons}>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => void pickDocument()}
                  style={({ pressed }) => [styles.secondaryButton, { borderColor: theme.primary }, pressed && styles.pressed]}
                >
                  <MaterialCommunityIcons name="file-plus-outline" size={20} color={theme.primary} />
                  <ThemedText style={[styles.secondaryButtonText, { color: theme.primary }]}>Adjuntar archivo</ThemedText>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => void pickImage()}
                  style={({ pressed }) => [styles.secondaryButton, { borderColor: theme.primary }, pressed && styles.pressed]}
                >
                  <MaterialCommunityIcons name="camera-outline" size={20} color={theme.primary} />
                  <ThemedText style={[styles.secondaryButtonText, { color: theme.primary }]}>Tomar foto</ThemedText>
                </Pressable>
              </View>
            )}
          </Section>
        )}

        {state.error && (
          <ThemedText accessibilityRole="alert" style={[styles.message, { backgroundColor: theme.dangerBackground, color: theme.danger }]}>
            {state.error.message}
          </ThemedText>
        )}
        {state.success && (
          <ThemedText accessibilityRole="alert" style={[styles.message, { backgroundColor: theme.primarySoft, color: theme.primary }]}>
            {state.success}
          </ThemedText>
        )}

        {editing && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Finalizar atención"
            disabled={busy}
            onPress={confirmFinalize}
            style={({ pressed }) => [
              styles.finalize,
              { backgroundColor: busy ? theme.disabled : theme.primary },
              pressed && !busy && styles.pressed,
            ]}
          >
            {state.action === 'finalize'
              ? <ActivityIndicator color={theme.onPrimary} />
              : <MaterialCommunityIcons name="check-decagram-outline" size={22} color={theme.onPrimary} />}
            <ThemedText lightColor={theme.onPrimary} darkColor={theme.onPrimary} style={styles.finalizeText}>
              Finalizar atención
            </ThemedText>
          </Pressable>
        )}
      </ScrollView>
    </ThemedView>
  );
}

function Section({ title, icon, theme, children }: {
  title: string;
  icon: 'stethoscope' | 'pill' | 'file-document-outline' | 'clipboard-pulse-outline';
  theme: AppTheme;
  children: ReactNode;
}) {
  return (
    <View style={[styles.section, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.sectionTitleRow}>
        <MaterialCommunityIcons name={icon} size={22} color={theme.primary} />
        <ThemedText style={styles.sectionTitle}>{title}</ThemedText>
      </View>
      {children}
    </View>
  );
}

function Field({ label, theme, multiline = false, ...props }: ComponentProps<typeof TextInput> & {
  label: string;
  theme: AppTheme;
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <ThemedText style={styles.label}>{label}</ThemedText>
      <TextInput
        {...props}
        multiline={multiline}
        placeholderTextColor={theme.placeholder}
        selectionColor={theme.primary}
        style={[
          styles.input,
          multiline && styles.multiline,
          { backgroundColor: theme.surfaceMuted, borderColor: theme.border, color: theme.text },
        ]}
      />
    </View>
  );
}

function PrimaryButton({ label, icon, loading, disabled, onPress, theme }: {
  label: string;
  icon: 'content-save-outline';
  loading: boolean;
  disabled: boolean;
  onPress: () => void;
  theme: AppTheme;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primaryButton,
        { backgroundColor: disabled ? theme.disabled : theme.primary },
        pressed && !disabled && styles.pressed,
      ]}
    >
      {loading
        ? <ActivityIndicator color={theme.onPrimary} />
        : <MaterialCommunityIcons name={icon} size={20} color={theme.onPrimary} />}
      <ThemedText lightColor={theme.onPrimary} darkColor={theme.onPrimary} style={styles.primaryButtonText}>{label}</ThemedText>
    </Pressable>
  );
}

function LoadingEditor({ theme }: { theme: AppTheme }) {
  return (
    <ThemedView style={styles.center}>
      <ActivityIndicator size="large" color={theme.primary} />
      <ThemedText style={[styles.centerText, { color: theme.mutedText }]}>Cargando atención…</ThemedText>
    </ThemedView>
  );
}

function BlockedEditor({ message, theme }: { message: string; theme: AppTheme }) {
  return (
    <ThemedView style={styles.center}>
      <MaterialCommunityIcons name="shield-lock-outline" size={48} color={theme.icon} />
      <ThemedText accessibilityRole="alert" style={styles.blockedTitle}>{message}</ThemedText>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: 16, padding: 16 },
  flex: { flex: 1 },
  notice: { alignItems: 'center', borderRadius: 15, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 12, padding: 15 },
  noticeTitle: { fontSize: 16, fontWeight: '800', lineHeight: 22 },
  noticeText: { fontSize: 14, lineHeight: 20 },
  section: { borderRadius: 17, borderWidth: StyleSheet.hairlineWidth, gap: 14, padding: 16 },
  sectionTitleRow: { alignItems: 'center', flexDirection: 'row', gap: 8 },
  sectionTitle: { fontSize: 18, fontWeight: '800', lineHeight: 24 },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '700', lineHeight: 20 },
  input: { borderRadius: 11, borderWidth: StyleSheet.hairlineWidth, fontSize: 15, minHeight: 46, paddingHorizontal: 13, paddingVertical: 10 },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
  primaryButton: { alignItems: 'center', borderRadius: 11, flexDirection: 'row', gap: 8, justifyContent: 'center', minHeight: 48, paddingHorizontal: 16 },
  primaryButtonText: { fontSize: 15, fontWeight: '800' },
  prescription: { borderTopWidth: StyleSheet.hairlineWidth, gap: 12, paddingTop: 14 },
  prescriptionHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  prescriptionTitle: { fontSize: 15, fontWeight: '800' },
  remove: { padding: 6 },
  secondaryButton: { alignItems: 'center', borderRadius: 11, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 7, justifyContent: 'center', minHeight: 46, paddingHorizontal: 14 },
  secondaryButtonText: { fontSize: 15, fontWeight: '700' },
  emptyText: { fontSize: 14, lineHeight: 21, textAlign: 'center' },
  message: { borderRadius: 11, fontSize: 14, lineHeight: 20, padding: 13, textAlign: 'center' },
  finalize: { alignItems: 'center', borderRadius: 12, flexDirection: 'row', gap: 8, justifyContent: 'center', minHeight: 52, paddingHorizontal: 18 },
  finalizeText: { fontSize: 16, fontWeight: '800' },
  center: { alignItems: 'center', flex: 1, gap: 12, justifyContent: 'center', padding: 28 },
  centerText: { fontSize: 15, lineHeight: 22 },
  blockedTitle: { fontSize: 18, fontWeight: '700', lineHeight: 26, textAlign: 'center' },
  pressed: { opacity: 0.76 },
  pdfButton: { alignItems: 'center', borderRadius: 11, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 8, justifyContent: 'center', minHeight: 46, paddingHorizontal: 14 },
  pdfButtonText: { fontSize: 15, fontWeight: '700' },
  docItem: { alignItems: 'center', borderRadius: 11, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 10, padding: 12 },
  docName: { fontSize: 14, fontWeight: '600' },
  docSize: { fontSize: 12, lineHeight: 18 },
  docButtons: { flexDirection: 'row', gap: 10 },
  progressBar: { borderRadius: 4, height: 6, overflow: 'hidden' as const },
  progressFill: { borderRadius: 4, height: 6 },
});
