import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getApiErrorMessage } from '@/src/core/domain/errors';
import { useAppState } from '@/src/core/presentation/session/use-app-state';
import { formatFileSize } from '@/src/modules/medical-care/domain/clinical-document';
import { useDocumentsTheme } from '@/src/modules/medical-care/presentation/components/documents-ui';
import {
  attachmentMimeType,
  validateAttachmentFile,
  validateDocumentTitle,
  validateReason,
  type Consultation,
} from '@/src/modules/consultations/domain/consultation';
import { consultationsGateway } from '@/src/modules/consultations/application/ports/consultations-port';
import {
  AttachmentSourceButtons,
  UploadProgress,
  type PickedFile,
} from '@/src/modules/consultations/presentation/components/attachment-picker';
import { useAuth } from '@/src/modules/identity/presentation/hooks/use-auth';
import { Action, Field } from '@/src/shared/presentation/components/flow-ui';
import { ThemedView } from '@/src/shared/presentation/components/themed-view';
import { BrandColors, StatusColors } from '@/src/shared/presentation/theme';

/** "new" = crear una consulta nueva para el documento. */
type Target = string | 'new';

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date);
}

/**
 * Subir un documento clínico (solo médicos).
 *
 * En el backend cada documento pertenece a una consulta en borrador
 * (POST /consultations/{id}/documents), así que el médico elige un borrador suyo
 * de ese paciente o crea uno nuevo con el motivo. El título que escribe se usa
 * como nombre del archivo (el backend no guarda un título aparte).
 */
export default function SubirDocumentoScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ patientId?: string }>();
  const { theme } = useDocumentsTheme();
  const { user } = useAuth();
  const { selectedPatient, patients, selectPatient } = useAppState();
  const isDoctor = Boolean(user?.roles.includes('DOCTOR'));

  const patientId = (typeof params.patientId === 'string' && params.patientId) || selectedPatient?.id || null;
  const patientName = patients.find((patient) => patient.id === patientId)?.name ?? selectedPatient?.name ?? '';

  const [drafts, setDrafts] = useState<Consultation[] | null>(null);
  const [draftsError, setDraftsError] = useState('');
  const [target, setTarget] = useState<Target>('new');
  const [reason, setReason] = useState('');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<PickedFile | null>(null);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<number | null>(null);

  // Borradores propios del médico para este paciente (el backend solo le devuelve los suyos).
  useEffect(() => {
    if (!isDoctor || !patientId) return;
    let active = true;
    consultationsGateway().listPatientConsultations(patientId, 'DRAFT')
      .then((items) => {
        if (!active) return;
        setDrafts(items);
        setDraftsError('');
        setTarget(items[0]?.id ?? 'new');
      })
      .catch((cause) => {
        if (active) setDraftsError(getApiErrorMessage(cause, 'No se pudieron cargar las consultas en curso.'));
      });
    return () => {
      active = false;
    };
  }, [isDoctor, patientId]);

  if (!isDoctor) {
    return (
      <ThemedView style={styles.screen}>
        <View style={styles.content}>
          <Notice icon="lock-outline" text="Solo profesionales pueden subir documentos." />
          <Action label="Volver a documentos" onPress={() => router.replace('/documentos')} />
        </View>
      </ThemedView>
    );
  }

  if (!patientId) {
    return (
      <ThemedView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={[styles.heading, { color: theme.text }]}>¿A qué paciente pertenece el documento?</Text>
          {patients.length === 0 && <Text style={{ color: theme.mutedText }}>Aún no tienes pacientes vinculados.</Text>}
          {patients.map((patient) => (
            <Pressable
              key={patient.id}
              accessibilityRole="button"
              onPress={() => selectPatient(patient.id)}
              style={({ pressed }) => [styles.option, { backgroundColor: theme.surface, borderColor: theme.border, opacity: pressed ? 0.85 : 1 }]}>
              <Text style={[styles.optionText, { color: theme.text }]}>{patient.name}</Text>
              <MaterialCommunityIcons name="chevron-right" size={22} color={theme.primary} />
            </Pressable>
          ))}
        </ScrollView>
      </ThemedView>
    );
  }

  const uploading = progress !== null;
  const mimeType = file ? attachmentMimeType(file) : null;

  const submit = async () => {
    setError('');
    const titleCheck = validateDocumentTitle(title);
    if (!titleCheck.valid) return setError(titleCheck.message);
    if (!file) return setError('Selecciona un archivo, una foto o toma una con la cámara.');
    const fileCheck = validateAttachmentFile(file);
    if (!fileCheck.valid) return setError(fileCheck.message);
    if (target === 'new') {
      const reasonCheck = validateReason(reason);
      if (!reasonCheck.valid) return setError(reasonCheck.message);
    }

    setProgress(0);
    try {
      const consultationId =
        target === 'new' ? (await consultationsGateway().createConsultation({ patientId, reason })).id : target;
      if (target === 'new') setTarget(consultationId);
      const document = await consultationsGateway().uploadConsultationDocument(consultationId, file, setProgress, title);
      Alert.alert('Documento subido', `«${document.fileName}» quedó adjunto a la consulta.`, [
        { text: 'Ver documentos', onPress: () => router.replace('/documentos') },
      ]);
      setFile(null);
      setTitle('');
    } catch (cause) {
      setError(getApiErrorMessage(cause, 'No se pudo subir el documento.'));
    } finally {
      setProgress(null);
    }
  };

  return (
    <ThemedView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {!!patientName && (
          <View style={[styles.patient, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <MaterialCommunityIcons name="account-outline" size={22} color={theme.primary} />
            <Text style={[styles.optionText, { color: theme.text }]}>{patientName}</Text>
          </View>
        )}

        <Text style={[styles.heading, { color: theme.text }]}>Consulta</Text>
        {drafts === null && !draftsError && <ActivityIndicator color={theme.primary} />}
        {!!draftsError && <Text style={{ color: StatusColors.danger.foreground }}>{draftsError}</Text>}
        {drafts?.map((consultation) => (
          <TargetOption
            key={consultation.id}
            active={target === consultation.id}
            disabled={uploading}
            title={consultation.reason || 'Consulta en curso'}
            subtitle={`Borrador · ${formatDate(consultation.createdAt)}`}
            onPress={() => setTarget(consultation.id)}
          />
        ))}
        <TargetOption
          active={target === 'new'}
          disabled={uploading}
          title="Nueva consulta"
          subtitle="Se crea un borrador con el motivo que indiques"
          onPress={() => setTarget('new')}
        />
        {target === 'new' && (
          <Field label="Motivo de la consulta *" value={reason} placeholder="Ej: Control de presión" onChangeText={setReason} />
        )}

        <Field label="Título del documento *" value={title} placeholder="Ej: Orden de examen de sangre" onChangeText={setTitle} maxLength={120} />

        <Text style={[styles.heading, { color: theme.text }]}>Archivo</Text>
        {file ? (
          <View style={[styles.file, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            {mimeType && mimeType !== 'application/pdf' ? (
              <Image source={{ uri: file.uri }} style={styles.thumb} contentFit="cover" />
            ) : (
              <MaterialCommunityIcons name="file-pdf-box" size={40} color={StatusColors.danger.foreground} />
            )}
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionText, { color: theme.text }]} numberOfLines={1}>{file.name}</Text>
              {!!file.sizeBytes && <Text style={{ color: theme.mutedText, fontSize: 13 }}>{formatFileSize(file.sizeBytes)}</Text>}
            </View>
            {!uploading && (
              <Pressable accessibilityRole="button" accessibilityLabel="Quitar archivo" hitSlop={8} onPress={() => setFile(null)}>
                <MaterialCommunityIcons name="close-circle-outline" size={24} color={theme.mutedText} />
              </Pressable>
            )}
          </View>
        ) : (
          <AttachmentSourceButtons
            disabled={uploading}
            onError={setError}
            onPicked={(picked) => {
              const check = validateAttachmentFile(picked);
              if (!check.valid) return setError(check.message);
              setFile(picked);
              if (!title.trim()) setTitle(picked.name.replace(/\.[a-z0-9]{2,5}$/i, ''));
            }}
          />
        )}
        <Text style={[styles.hint, { color: theme.mutedText }]}>PDF, JPG o PNG de hasta 10 MB. El archivo se envía con tu sesión, nunca por un enlace público.</Text>

        {progress !== null && <UploadProgress fraction={progress} />}
        {!!error && <Text accessibilityRole="alert" style={[styles.error, { color: StatusColors.danger.foreground }]}>{error}</Text>}

        <Action label={uploading ? 'Subiendo…' : 'Subir documento'} disabled={uploading} onPress={() => void submit()} />
        <Pressable accessibilityRole="button" disabled={uploading} onPress={() => router.replace('/documentos')} style={styles.cancel}>
          <Text style={{ color: BrandColors.primary, fontWeight: '700' }}>Cancelar</Text>
        </Pressable>
      </ScrollView>
    </ThemedView>
  );
}

function TargetOption({ active, disabled, title, subtitle, onPress }: {
  active: boolean;
  disabled?: boolean;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  const { theme } = useDocumentsTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.option, { backgroundColor: active ? theme.primarySoft : theme.surface, borderColor: active ? theme.primary : theme.border }]}>
      <MaterialCommunityIcons name={active ? 'radiobox-marked' : 'radiobox-blank'} size={20} color={theme.primary} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.optionText, { color: theme.text }]} numberOfLines={1}>{title}</Text>
        <Text style={{ color: theme.mutedText, fontSize: 13 }}>{subtitle}</Text>
      </View>
    </Pressable>
  );
}

function Notice({ icon, text }: { icon: 'lock-outline'; text: string }) {
  return (
    <View style={[styles.notice, { backgroundColor: StatusColors.info.background }]}>
      <MaterialCommunityIcons name={icon} size={22} color={StatusColors.info.foreground} />
      <Text style={[styles.noticeText, { color: StatusColors.info.foreground }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: 14, padding: 16, paddingBottom: 40 },
  heading: { fontSize: 16, fontWeight: '800' },
  patient: { alignItems: 'center', borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 10, padding: 12 },
  option: { alignItems: 'center', borderRadius: 12, borderWidth: 1, flexDirection: 'row', gap: 10, padding: 12 },
  optionText: { flex: 1, fontSize: 15, fontWeight: '600' },
  file: { alignItems: 'center', borderRadius: 14, borderWidth: 1, flexDirection: 'row', gap: 12, padding: 12 },
  thumb: { borderRadius: 8, height: 48, width: 48 },
  hint: { fontSize: 13, lineHeight: 18 },
  error: { fontSize: 14, fontWeight: '600' },
  cancel: { alignItems: 'center', paddingVertical: 8 },
  notice: { alignItems: 'center', borderRadius: 14, flexDirection: 'row', gap: 10, padding: 14 },
  noticeText: { flex: 1, fontSize: 14, lineHeight: 20 },
});
