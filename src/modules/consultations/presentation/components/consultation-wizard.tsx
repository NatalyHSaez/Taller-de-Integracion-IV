import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  createWizardDraft,
  nextStep,
  previousStep,
  STEP_TITLES,
  stepNumber,
  validateAttachment,
  validateStep,
  WIZARD_STEPS,
  type WizardDraft,
  type WizardStep,
} from '@/src/modules/consultations/application/use-cases/consultation-wizard';
import {
  validateFinalization,
  validatePrescription,
  type Consultation,
  type Prescription,
} from '@/src/modules/consultations/domain/consultation';
import { consultationsGateway } from '@/src/modules/consultations/application/ports/consultations-port';
import {
  AttachmentSourceButtons,
  UploadProgress,
  type PickedFile,
} from '@/src/modules/consultations/presentation/components/attachment-picker';
import {
  doctorPatients,
  filterPatientsByName,
} from '@/src/modules/relationships/application/use-cases/doctor-patients';
import { relationshipsRepository } from '@/src/modules/relationships/application/ports/relationships-port';
import type { MyPatientResponse } from '@/src/modules/relationships/domain/relationships';
import { getApiErrorMessage } from '@/src/core/domain/errors';
import { Action, Field } from '@/src/shared/presentation/components/flow-ui';
import { useColorScheme } from '@/src/shared/presentation/hooks/use-color-scheme';
import { Colors, StatusColors } from '@/src/shared/presentation/theme';

type Theme = (typeof Colors)[keyof typeof Colors];

/**
 * Asistente de consulta domiciliaria (5 pasos). Cada paso guarda en el backend
 * al avanzar; así un borrador sobrevive si el médico sale a mitad de camino y
 * puede retomarse con `initialConsultationId`.
 */
export function ConsultationWizard({
  initialPatientId,
  initialConsultationId,
}: {
  initialPatientId?: string;
  initialConsultationId?: string;
}) {
  const router = useRouter();
  const theme = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];

  const [step, setStep] = useState<WizardStep>('patient');
  const [draft, setDraft] = useState<WizardDraft>(() => createWizardDraft(initialPatientId));
  const [consultationId, setConsultationId] = useState<string | null>(null);
  const [patientName, setPatientName] = useState('');
  const [busy, setBusy] = useState(false);
  const [resuming, setResuming] = useState(Boolean(initialConsultationId));
  const [error, setError] = useState('');
  const [finished, setFinished] = useState<Consultation | null>(null);

  const update = (patch: Partial<WizardDraft>) => setDraft((current) => ({ ...current, ...patch }));

  // Retomar un borrador: se cargan sus datos y documentos, y se sigue desde el registro clínico.
  useEffect(() => {
    if (!initialConsultationId) return;
    let active = true;
    Promise.all([consultationsGateway().getConsultation(initialConsultationId), consultationsGateway().listConsultationDocuments(initialConsultationId)])
      .then(([consultation, documents]) => {
        if (!active) return;
        if (consultation.status === 'FINALIZED') {
          setError('Esta consulta ya está finalizada y no se puede modificar.');
          return;
        }
        setConsultationId(consultation.id);
        setDraft({
          patientId: consultation.patientId,
          reason: consultation.reason,
          clinicalImpression: consultation.clinicalImpression,
          diagnosis: consultation.diagnosis,
          instructions: consultation.instructions,
          prescriptions: consultation.prescriptions,
          documents,
        });
        setStep('clinical');
      })
      .catch((cause) => {
        if (active) setError(getApiErrorMessage(cause, 'No se pudo abrir la consulta.'));
      })
      .finally(() => {
        if (active) setResuming(false);
      });
    return () => {
      active = false;
    };
  }, [initialConsultationId]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(getApiErrorMessage(cause, 'No se pudo guardar. Intenta nuevamente.'));
    } finally {
      setBusy(false);
    }
  };

  const goNext = () => {
    const next = nextStep(step);
    if (next) setStep(next);
  };

  /** Guarda lo que corresponde al paso actual y avanza si el backend responde bien. */
  const advance = () => {
    const check = validateStep(step, draft);
    if (!check.valid) {
      setError(check.message);
      return;
    }
    void run(async () => {
      if (step === 'patient' && !consultationId) {
        const created = await consultationsGateway().createConsultation({ patientId: draft.patientId!, reason: draft.reason });
        setConsultationId(created.id);
      }
      if (step === 'clinical' && consultationId) {
        await consultationsGateway().updateClinicalRecord(consultationId, {
          clinicalImpression: draft.clinicalImpression,
          diagnosis: draft.diagnosis,
          instructions: draft.instructions,
        });
      }
      if (step === 'prescriptions' && consultationId) {
        // El backend reemplaza el lote completo: se envía la lista tal como quedó.
        const saved = await consultationsGateway().savePrescriptions(consultationId, draft.prescriptions);
        update({ prescriptions: saved.prescriptions });
      }
      goNext();
    });
  };

  const back = () => {
    setError('');
    const previous = previousStep(step);
    if (previous) setStep(previous);
    else router.back();
  };

  const finalize = () => {
    const check = validateFinalization({ status: 'DRAFT', clinicalImpression: draft.clinicalImpression });
    if (!check.valid || !consultationId) {
      setError(check.valid ? 'Primero guarda la consulta.' : check.message);
      if (!check.valid) setStep('clinical');
      return;
    }
    void run(async () => {
      const closed = await consultationsGateway().finalizeConsultation(consultationId);
      setFinished({ ...closed, documents: draft.documents });
    });
  };

  if (resuming) {
    return <ActivityIndicator style={{ marginTop: 40 }} color={theme.primary} />;
  }

  if (finished) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.doneCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <MaterialCommunityIcons name="check-circle" size={56} color={StatusColors.normal.foreground} />
          <Text style={[styles.title, { color: theme.text }]}>Consulta finalizada</Text>
          {!!finished.finalizedAt && (
            <Text style={{ color: theme.mutedText }}>
              {new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(finished.finalizedAt))}
            </Text>
          )}
        </View>
        <Summary
          patientName={patientName}
          draft={{
            ...draft,
            reason: finished.reason,
            clinicalImpression: finished.clinicalImpression,
            diagnosis: finished.diagnosis,
            instructions: finished.instructions,
            prescriptions: finished.prescriptions,
          }}
          theme={theme}
          final
        />
        <Action label="Volver al inicio" onPress={() => router.replace('/(tabs)')} />
      </ScrollView>
    );
  }

  const stepIndex = stepNumber(step);
  const isLast = step === 'review';

  return (
    <View style={styles.screen}>
      <View style={styles.progressHeader}>
        <Text style={[styles.stepCount, { color: theme.mutedText }]}>Paso {stepIndex} de {WIZARD_STEPS.length}</Text>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{STEP_TITLES[step]}</Text>
        <View style={[styles.progressTrack, { backgroundColor: theme.border }]}>
          <View style={[styles.progressFill, { backgroundColor: theme.primary, width: `${(stepIndex / WIZARD_STEPS.length) * 100}%` }]} />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {step === 'patient' && (
          <PatientStep
            draft={draft}
            locked={consultationId !== null}
            onSelect={(patientId) => update({ patientId })}
            onReason={(reason) => update({ reason })}
            onPatientName={setPatientName}
            theme={theme}
          />
        )}
        {step === 'clinical' && (
          <>
            <Field label="Impresión clínica *" multiline value={draft.clinicalImpression} placeholder="Hallazgos y juicio clínico" onChangeText={(clinicalImpression) => update({ clinicalImpression })} style={styles.multiline} />
            <Field label="Diagnóstico" multiline value={draft.diagnosis} placeholder="Diagnóstico u observaciones" onChangeText={(diagnosis) => update({ diagnosis })} style={styles.multiline} />
            <Field label="Indicaciones médicas" multiline value={draft.instructions} placeholder="Reposo, dieta, controles" onChangeText={(instructions) => update({ instructions })} style={styles.multiline} />
            <Text style={[styles.hint, { color: theme.mutedText }]}>La impresión clínica es obligatoria para cerrar la consulta.</Text>
          </>
        )}
        {step === 'prescriptions' && (
          <PrescriptionsStep
            prescriptions={draft.prescriptions}
            onChange={(prescriptions) => update({ prescriptions })}
            onError={setError}
            theme={theme}
          />
        )}
        {step === 'documents' && (
          <DocumentsStep
            consultationId={consultationId}
            documents={draft.documents}
            onAdded={(document) => setDraft((current) => ({ ...current, documents: [...current.documents, document] }))}
            onError={setError}
            theme={theme}
          />
        )}
        {step === 'review' && <Summary patientName={patientName} draft={draft} theme={theme} />}

        {!!error && <Text accessibilityRole="alert" style={[styles.error, { color: StatusColors.danger.foreground }]}>{error}</Text>}
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: theme.border, backgroundColor: theme.background }]}>
        {busy && <ActivityIndicator color={theme.primary} />}
        <Action label={isLast ? 'Finalizar consulta' : 'Guardar y continuar'} disabled={busy} onPress={isLast ? finalize : advance} />
        <Pressable accessibilityRole="button" disabled={busy} onPress={back} style={styles.backButton}>
          <Text style={{ color: theme.primary, fontWeight: '700' }}>{step === 'patient' ? 'Cancelar' : 'Atrás'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function PatientStep({ draft, locked, onSelect, onReason, onPatientName, theme }: {
  draft: WizardDraft;
  locked: boolean;
  onSelect: (patientId: string) => void;
  onReason: (reason: string) => void;
  onPatientName: (name: string) => void;
  theme: Theme;
}) {
  const [patients, setPatients] = useState<MyPatientResponse[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    relationshipsRepository().getMePatients()
      .then((items) => setPatients(doctorPatients(items)))
      .catch((cause) => setLoadError(getApiErrorMessage(cause, 'No se pudieron cargar tus pacientes.')))
      .finally(() => setLoading(false));
  }, []);

  const visible = useMemo(() => filterPatientsByName(patients, query), [patients, query]);
  const selected = patients.find((patient) => patient.patientId === draft.patientId);

  useEffect(() => {
    if (selected) onPatientName(selected.fullName);
  }, [selected, onPatientName]);

  if (locked) {
    return (
      <View style={[styles.lockedBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.label, { color: theme.mutedText }]}>Paciente</Text>
        <Text style={[styles.value, { color: theme.text }]}>{selected?.fullName ?? 'Paciente seleccionado'}</Text>
        <Text style={[styles.label, { color: theme.mutedText }]}>Motivo de consulta</Text>
        <Text style={[styles.value, { color: theme.text }]}>{draft.reason}</Text>
      </View>
    );
  }

  return (
    <>
      <Text style={[styles.label, { color: theme.text }]}>Selecciona el paciente</Text>
      <TextInput
        accessibilityLabel="Buscar paciente"
        placeholder="Buscar por nombre"
        placeholderTextColor={theme.mutedText}
        value={query}
        onChangeText={setQuery}
        style={[styles.input, { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text }]}
      />
      {loading && <ActivityIndicator color={theme.primary} />}
      {!!loadError && <Text style={{ color: StatusColors.danger.foreground }}>{loadError}</Text>}
      {!loading && !loadError && patients.length === 0 && (
        <Text style={[styles.hint, { color: theme.mutedText }]}>Aún no tienes pacientes vinculados.</Text>
      )}
      {visible.map((patient) => {
        const active = patient.patientId === draft.patientId;
        return (
          <Pressable
            key={patient.patientId}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(patient.patientId)}
            style={[styles.option, { backgroundColor: active ? theme.primarySoft : theme.surface, borderColor: active ? theme.primary : theme.border }]}>
            <MaterialCommunityIcons name={active ? 'radiobox-marked' : 'radiobox-blank'} size={20} color={theme.primary} />
            <Text style={[styles.optionText, { color: theme.text }]}>{patient.fullName}</Text>
          </Pressable>
        );
      })}
      <Field label="Motivo de consulta *" multiline value={draft.reason} placeholder="Motivo por el que se realiza la visita" onChangeText={onReason} style={styles.multiline} />
    </>
  );
}

const EMPTY_PRESCRIPTION: Prescription = { medication: '', dose: '', frequency: '', duration: '' };

/** Lista editable: se agrega o quita en la app y se guarda todo junto al continuar. */
function PrescriptionsStep({ prescriptions, onChange, onError, theme }: {
  prescriptions: Prescription[];
  onChange: (prescriptions: Prescription[]) => void;
  onError: (message: string) => void;
  theme: Theme;
}) {
  const [form, setForm] = useState(EMPTY_PRESCRIPTION);

  const add = () => {
    const check = validatePrescription(form);
    if (!check.valid) {
      onError(check.message);
      return;
    }
    onError('');
    onChange([...prescriptions, form]);
    setForm(EMPTY_PRESCRIPTION);
  };

  return (
    <>
      {prescriptions.length === 0 && (
        <Text style={[styles.hint, { color: theme.mutedText }]}>Sin medicamentos. Puedes continuar si la consulta no requiere receta.</Text>
      )}
      {prescriptions.map((item, index) => (
        <View key={item.id ?? `${item.medication}-${index}`} style={[styles.box, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <MaterialCommunityIcons name="pill" size={22} color={theme.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.value, { color: theme.text, fontWeight: '700' }]}>{item.medication}</Text>
            <Text style={{ color: theme.mutedText }}>{item.dose} · {item.frequency} · {item.duration}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Quitar ${item.medication}`}
            hitSlop={8}
            onPress={() => onChange(prescriptions.filter((_, i) => i !== index))}>
            <MaterialCommunityIcons name="close-circle-outline" size={22} color={StatusColors.danger.foreground} />
          </Pressable>
        </View>
      ))}
      <Text style={[styles.label, { color: theme.text }]}>Agregar medicamento</Text>
      <Field label="Medicamento *" value={form.medication} placeholder="Nombre del medicamento" onChangeText={(medication) => setForm({ ...form, medication })} />
      <Field label="Dosis *" value={form.dose} placeholder="Ej: 500 mg" onChangeText={(dose) => setForm({ ...form, dose })} />
      <Field label="Frecuencia *" value={form.frequency} placeholder="Ej: cada 8 horas" onChangeText={(frequency) => setForm({ ...form, frequency })} />
      <Field label="Duración *" value={form.duration} placeholder="Ej: 7 días" onChangeText={(duration) => setForm({ ...form, duration })} />
      <Action label="Agregar a la lista" secondary onPress={add} />
    </>
  );
}

function DocumentsStep({ consultationId, documents, onAdded, onError, theme }: {
  consultationId: string | null;
  documents: WizardDraft['documents'];
  onAdded: (document: WizardDraft['documents'][number]) => void;
  onError: (message: string) => void;
  theme: Theme;
}) {
  const [progress, setProgress] = useState<number | null>(null);

  const upload = async (file: PickedFile) => {
    const check = validateAttachment({ name: file.name, mimeType: file.mimeType, sizeBytes: file.sizeBytes });
    if (!check.valid) {
      onError(check.message);
      return;
    }
    if (!consultationId) {
      onError('La consulta aún no está creada.');
      return;
    }
    setProgress(0);
    try {
      onAdded(await consultationsGateway().uploadConsultationDocument(consultationId, file, setProgress));
    } catch (cause) {
      onError(getApiErrorMessage(cause, 'No se pudo subir el documento.'));
    } finally {
      setProgress(null);
    }
  };

  return (
    <>
      <Text style={[styles.hint, { color: theme.mutedText }]}>Fotos, exámenes u órdenes: PDF, JPG o PNG de hasta 10 MB. Este paso es opcional.</Text>
      {documents.map((document) => (
        <View key={document.id} style={[styles.box, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <MaterialCommunityIcons
            name={document.mimeType === 'application/pdf' ? 'file-pdf-box' : 'file-image-outline'}
            size={22}
            color={StatusColors.danger.foreground}
          />
          <Text style={[styles.value, { color: theme.text, flex: 1 }]} numberOfLines={1}>{document.fileName}</Text>
          <MaterialCommunityIcons name="check" size={20} color={StatusColors.normal.foreground} />
        </View>
      ))}
      {progress !== null ? (
        <UploadProgress fraction={progress} />
      ) : (
        <AttachmentSourceButtons onPicked={(file) => void upload(file)} onError={onError} />
      )}
    </>
  );
}

function Summary({ draft, theme, patientName, final }: { draft: WizardDraft; theme: Theme; patientName: string; final?: boolean }) {
  const check = validateFinalization({ status: 'DRAFT', clinicalImpression: draft.clinicalImpression });
  return (
    <View style={styles.summary}>
      {!!patientName && <Row label="Paciente" value={patientName} theme={theme} />}
      <Row label="Motivo" value={draft.reason} theme={theme} />
      <Row label="Impresión clínica" value={draft.clinicalImpression} theme={theme} />
      <Row label="Diagnóstico" value={draft.diagnosis} theme={theme} />
      <Row label="Indicaciones" value={draft.instructions} theme={theme} />
      <Row label="Prescripciones" value={draft.prescriptions.map((p) => `• ${p.medication} ${p.dose}, ${p.frequency}${p.duration ? `, ${p.duration}` : ''}`).join('\n')} theme={theme} />
      <Row label="Documentos" value={draft.documents.map((d) => `• ${d.fileName}`).join('\n')} theme={theme} />
      {!final && !check.valid && <Text style={{ color: StatusColors.warning.foreground }}>{check.message}</Text>}
      {!final && check.valid && (
        <Text style={[styles.hint, { color: theme.mutedText }]}>Al finalizar, la consulta ya no se podrá editar y el paciente podrá verla.</Text>
      )}
    </View>
  );
}

function Row({ label, value, theme }: { label: string; value: string; theme: Theme }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.label, { color: theme.mutedText }]}>{label}</Text>
      <Text style={[styles.value, { color: theme.text }]}>{value.trim() || '—'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  progressHeader: { gap: 6, paddingHorizontal: 20, paddingTop: 12 },
  stepCount: { fontSize: 13, fontWeight: '600' },
  progressTrack: { borderRadius: 4, height: 6, overflow: 'hidden' },
  progressFill: { borderRadius: 4, height: 6 },
  content: { gap: 14, padding: 20, paddingBottom: 24 },
  title: { fontSize: 20, fontWeight: '800' },
  label: { fontSize: 14, fontWeight: '700' },
  value: { fontSize: 15, lineHeight: 21 },
  hint: { fontSize: 13, lineHeight: 18 },
  input: { borderRadius: 12, borderWidth: 1, fontSize: 15, paddingHorizontal: 12, paddingVertical: 11 },
  multiline: { minHeight: 90, textAlignVertical: 'top' },
  option: { alignItems: 'center', borderRadius: 12, borderWidth: 1, flexDirection: 'row', gap: 10, padding: 12 },
  optionText: { flex: 1, fontSize: 15, fontWeight: '600' },
  box: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  lockedBox: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, gap: 6, padding: 14 },
  summary: { gap: 12 },
  row: { gap: 4 },
  doneCard: { alignItems: 'center', borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, gap: 8, padding: 20 },
  error: { fontSize: 14, fontWeight: '600' },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, gap: 10, padding: 16 },
  backButton: { alignItems: 'center', paddingVertical: 8 },
});
