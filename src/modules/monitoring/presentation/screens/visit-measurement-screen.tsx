import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import type { ClinicalParameterCode, ReadingContext } from '@/src/modules/monitoring/domain/contracts';
import { getApiErrorMessage } from '@/src/core/domain/errors';
import { readingErrorsFromApi } from '@/src/modules/monitoring/application/errors/reading-errors';
import { buildCreateReadingRequest, READING_CONTEXT_LABELS, readingsService } from '@/src/modules/monitoring/application/use-cases/readings';
import {
  checkVisitValues,
  confirmationReasonText,
  limitsText,
  median,
  recentHistory,
  visitEntrySummary,
  visitParameterGroups,
  visitStatusLabel,
  type HistoryPoint,
  type VisitEntry,
  type VisitParameterGroup,
} from '@/src/modules/monitoring/application/use-cases/visit-measurements';
import { getPatientMeasurements } from '@/src/modules/monitoring/application/ports/reading-query-port';
import { useClinicalParameters } from '@/src/modules/monitoring/presentation/hooks/use-clinical-parameters';
import { doctorPatients } from '@/src/modules/relationships/application/use-cases/doctor-patients';
import { relationshipsRepository } from '@/src/modules/relationships/application/ports/relationships-port';
import type { MyPatientResponse } from '@/src/modules/relationships/domain/relationships';
import { Action } from '@/src/shared/presentation/components/flow-ui';
import { ThemedView } from '@/src/shared/presentation/components/themed-view';
import { useColorScheme } from '@/src/shared/presentation/hooks/use-color-scheme';
import { Colors, StatusColors } from '@/src/shared/presentation/theme';

type Theme = (typeof Colors)[keyof typeof Colors];
type Values = Partial<Record<ClinicalParameterCode, string>>;
type FieldErrors = Partial<Record<ClinicalParameterCode | 'context' | 'measuredAt', string>>;

const HISTORY_DAYS = 180;

const DATE_FORMAT = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const formatDate = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : DATE_FORMAT.format(date);
};
const formatNumber = (value: number) => String(Math.round(value * 10) / 10).replace('.', ',');

/** Pregunta y espera la respuesta del médico. */
function ask(title: string, message: string, confirmLabel: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: 'Revisar', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmLabel, onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

/**
 * Mediciones durante la visita domiciliaria (solo médicos).
 * Formulario dinámico según el catálogo del backend, validación contra límites,
 * aviso y confirmación si el valor se sale de lo habitual del paciente, varias
 * mediciones en la misma visita e historial reciente para contexto.
 */
export default function VisitMeasurementScreen() {
  const router = useRouter();
  const theme = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const params = useLocalSearchParams<{ patientId?: string; patientName?: string }>();

  const [patient, setPatient] = useState<{ id: string; name: string } | null>(
    typeof params.patientId === 'string' && params.patientId
      ? { id: params.patientId, name: typeof params.patientName === 'string' ? params.patientName : '' }
      : null,
  );

  const { catalog, loading: catalogLoading, error: catalogError, retry: retryCatalog } = useClinicalParameters();
  const groups = useMemo(() => (catalog ? visitParameterGroups(catalog) : []), [catalog]);
  const [groupId, setGroupId] = useState<string | null>(null);
  const group = groups.find((item) => item.id === groupId) ?? groups[0] ?? null;

  const [values, setValues] = useState<Values>({});
  const [context, setContext] = useState<ReadingContext | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [general, setGeneral] = useState('');
  const [saving, setSaving] = useState(false);
  const [entries, setEntries] = useState<VisitEntry[]>([]);

  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [historyState, setHistoryState] = useState<'loading' | 'ready' | 'error'>('loading');

  /** Pide el historial y guarda el resultado (sin tocar el estado antes de la respuesta). */
  const fetchHistory = useCallback(async (patientId: string) => {
    try {
      const from = new Date(Date.now() - HISTORY_DAYS * 24 * 60 * 60 * 1000).toISOString();
      const points = await getPatientMeasurements(patientId, { from });
      setHistory(points);
      setHistoryState('ready');
    } catch {
      setHistoryState('error');
    }
  }, []);

  const loadHistory = useCallback(
    (patientId: string) => {
      setHistoryState('loading');
      void fetchHistory(patientId);
    },
    [fetchHistory],
  );

  // Carga inicial del historial al elegir paciente (el estado cambia solo con la respuesta).
  useEffect(() => {
    if (!patient) return;
    let active = true;
    const from = new Date(Date.now() - HISTORY_DAYS * 24 * 60 * 60 * 1000).toISOString();
    getPatientMeasurements(patient.id, { from })
      .then((points) => {
        if (!active) return;
        setHistory(points);
        setHistoryState('ready');
      })
      .catch(() => {
        if (active) setHistoryState('error');
      });
    return () => {
      active = false;
    };
  }, [patient]);

  if (!patient) {
    return <PatientPicker theme={theme} onPick={setPatient} />;
  }

  const selectGroup = (next: VisitParameterGroup) => {
    setGroupId(next.id);
    setValues({});
    setContext(null);
    setErrors({});
    setGeneral('');
  };

  const save = async () => {
    if (!group || !catalog || saving) return;
    setGeneral('');
    const check = checkVisitValues({ group, values, context, history });
    setErrors(check.errors);
    if (Object.keys(check.errors).length > 0 || check.codes.length === 0) return;

    // Fuera de lo habitual: advertencia y confirmación ANTES de guardar.
    const preConfirmed = check.warnings.length > 0;
    if (preConfirmed) {
      const ok = await ask('Valor fuera de lo esperado', `${check.warnings.join('\n\n')}\n\n¿Confirmas que el valor es correcto?`, 'Confirmar y guardar');
      if (!ok) return;
    }

    setSaving(true);
    const request = buildCreateReadingRequest({ codes: check.codes, values, catalog, context, measuredAt: new Date() });
    try {
      let response = await readingsService.create(patient.id, request);

      if (response.status === 'REQUIRES_CONFIRMATION') {
        // El backend también lo marcó como inusual. Si el médico ya lo confirmó, se confirma
        // directamente; si no (por ejemplo, sin historial cargado), se le pregunta ahora.
        const reasons = (response.confirmationReasons ?? []).map((reason) => confirmationReasonText(reason, catalog));
        const confirmed =
          preConfirmed ||
          (await ask('Confirma la medición', `${reasons.join('\n') || 'El valor es inusual para este paciente.'}\n\n¿El valor está bien ingresado?`, 'Sí, confirmar'));
        if (confirmed) response = await readingsService.confirm(patient.id, response.readingId);
      }

      setEntries((current) => [
        {
          readingId: response.readingId,
          groupLabel: group.label,
          summary: visitEntrySummary(group, values, check.codes),
          status: response.status ?? 'PENDING',
          savedAt: new Date().toISOString(),
        },
        ...current,
      ]);
      setValues({});
      setContext(null);
      setErrors({});
      loadHistory(patient.id);
    } catch (cause) {
      const mapped = readingErrorsFromApi(cause, request);
      setErrors(mapped.fields);
      setGeneral(mapped.general ?? '');
      if (mapped.unitRejected) retryCatalog();
    } finally {
      setSaving(false);
    }
  };

  const confirmPending = async (entry: VisitEntry) => {
    try {
      const response = await readingsService.confirm(patient.id, entry.readingId);
      setEntries((current) => current.map((item) => (item.readingId === entry.readingId ? { ...item, status: response.status ?? 'PENDING' } : item)));
      loadHistory(patient.id);
    } catch (cause) {
      Alert.alert('No se pudo confirmar', getApiErrorMessage(cause, 'Intenta nuevamente.'));
    }
  };

  return (
    <ThemedView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={[styles.patientCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <MaterialCommunityIcons name="home-heart" size={24} color={theme.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.caption, { color: theme.mutedText }]}>Visita domiciliaria</Text>
            <Text style={[styles.patientName, { color: theme.text }]}>{patient.name || 'Paciente'}</Text>
          </View>
        </View>

        {catalogLoading && <ActivityIndicator color={theme.primary} />}
        {!!catalogError && (
          <Pressable accessibilityRole="button" onPress={retryCatalog}>
            <Text style={{ color: StatusColors.danger.foreground }}>{catalogError} Toca para reintentar.</Text>
          </Pressable>
        )}

        {groups.length > 0 && group && (
          <>
            <Text style={[styles.heading, { color: theme.text }]}>Parámetro</Text>
            <View style={styles.chips}>
              {groups.map((item) => {
                const active = item.id === group.id;
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    disabled={saving}
                    onPress={() => selectGroup(item)}
                    style={[styles.chip, { backgroundColor: active ? theme.primary : theme.surface, borderColor: active ? theme.primary : theme.border }]}>
                    <MaterialCommunityIcons name={item.icon} size={18} color={active ? '#fff' : theme.primary} />
                    <Text style={[styles.chipText, { color: active ? '#fff' : theme.text }]}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            {group.parameters.map((parameter) => {
              const recent = recentHistory(history, parameter.code);
              const last = recent[0];
              return (
                <View key={parameter.code} style={styles.field}>
                  <Text style={[styles.label, { color: theme.text }]}>
                    {parameter.name}
                    {group.required.includes(parameter.code) ? ' *' : ' (opcional)'}
                  </Text>
                  <View style={[styles.inputRow, { backgroundColor: theme.surface, borderColor: errors[parameter.code] ? StatusColors.danger.foreground : theme.border }]}>
                    <TextInput
                      accessibilityLabel={`${parameter.name} en ${parameter.unit}`}
                      keyboardType="decimal-pad"
                      editable={!saving}
                      value={values[parameter.code] ?? ''}
                      placeholder={last ? `Último: ${formatNumber(last.value)}` : limitsText(parameter)}
                      placeholderTextColor={theme.mutedText}
                      onChangeText={(text) => {
                        setValues((current) => ({ ...current, [parameter.code]: text }));
                        setErrors((current) => ({ ...current, [parameter.code]: undefined }));
                      }}
                      style={[styles.input, { color: theme.text }]}
                    />
                    <Text style={[styles.unit, { color: theme.mutedText }]}>{parameter.unit}</Text>
                  </View>
                  <Text style={[styles.hint, { color: theme.mutedText }]}>Valores aceptados: {limitsText(parameter)}</Text>
                  {!!errors[parameter.code] && <Text style={[styles.error, { color: StatusColors.danger.foreground }]}>{errors[parameter.code]}</Text>}
                </View>
              );
            })}

            {group.needsContext && (
              <View style={styles.field}>
                <Text style={[styles.label, { color: theme.text }]}>Momento de la medición *</Text>
                <View style={styles.chips}>
                  {(Object.keys(READING_CONTEXT_LABELS) as ReadingContext[]).map((key) => {
                    const active = context === key;
                    return (
                      <Pressable
                        key={key}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          setContext(key);
                          setErrors((current) => ({ ...current, context: undefined }));
                        }}
                        style={[styles.chip, { backgroundColor: active ? theme.primarySoft : theme.surface, borderColor: active ? theme.primary : theme.border }]}>
                        <Text style={[styles.chipText, { color: theme.text }]}>{READING_CONTEXT_LABELS[key]}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                {!!errors.context && <Text style={[styles.error, { color: StatusColors.danger.foreground }]}>{errors.context}</Text>}
              </View>
            )}

            <RecentHistory group={group} history={history} state={historyState} theme={theme} onRetry={() => loadHistory(patient.id)} />

            {!!general && <Text accessibilityRole="alert" style={[styles.error, { color: StatusColors.danger.foreground }]}>{general}</Text>}
            {!!errors.measuredAt && <Text style={[styles.error, { color: StatusColors.danger.foreground }]}>{errors.measuredAt}</Text>}

            <Action label={saving ? 'Guardando…' : 'Guardar medición'} disabled={saving} onPress={() => void save()} />
          </>
        )}

        {entries.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.heading, { color: theme.text }]}>Registradas en esta visita ({entries.length})</Text>
            {entries.map((entry) => {
              const pending = entry.status === 'REQUIRES_CONFIRMATION';
              return (
                <View key={entry.readingId} style={[styles.entry, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <MaterialCommunityIcons
                    name={pending ? 'alert-circle-outline' : 'check-circle-outline'}
                    size={22}
                    color={pending ? StatusColors.warning.foreground : StatusColors.normal.foreground}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.entryTitle, { color: theme.text }]}>{entry.groupLabel}: {entry.summary}</Text>
                    <Text style={{ color: theme.mutedText, fontSize: 13 }}>
                      {formatDate(entry.savedAt)} · {visitStatusLabel(entry.status)}
                    </Text>
                  </View>
                  {pending && (
                    <Pressable accessibilityRole="button" onPress={() => void confirmPending(entry)} style={[styles.smallButton, { borderColor: theme.primary }]}>
                      <Text style={{ color: theme.primary, fontWeight: '700' }}>Confirmar</Text>
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
        )}

        <Pressable accessibilityRole="button" disabled={saving} onPress={() => router.back()} style={styles.finish}>
          <Text style={{ color: theme.primary, fontWeight: '700' }}>{entries.length > 0 ? 'Terminar visita' : 'Volver'}</Text>
        </Pressable>
      </ScrollView>
    </ThemedView>
  );
}

function RecentHistory({ group, history, state, theme, onRetry }: {
  group: VisitParameterGroup;
  history: HistoryPoint[];
  state: 'loading' | 'ready' | 'error';
  theme: Theme;
  onRetry: () => void;
}) {
  return (
    <View style={[styles.history, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Text style={[styles.label, { color: theme.text }]}>Historial reciente</Text>
      {state === 'loading' && <ActivityIndicator color={theme.primary} />}
      {state === 'error' && (
        <Pressable accessibilityRole="button" onPress={onRetry}>
          <Text style={{ color: theme.primary }}>No se pudo cargar el historial. Toca para reintentar.</Text>
        </Pressable>
      )}
      {state === 'ready' &&
        group.parameters.map((parameter) => {
          const recent = recentHistory(history, parameter.code);
          const reference = median(recent.map((point) => point.value));
          return (
            <View key={parameter.code} style={styles.historyRow}>
              <Text style={[styles.historyName, { color: theme.mutedText }]}>
                {parameter.name}
                {reference !== null && recent.length > 1 ? ` · mediana ${formatNumber(reference)} ${parameter.unit}` : ''}
              </Text>
              {recent.length === 0 ? (
                <Text style={{ color: theme.mutedText, fontSize: 13 }}>Sin mediciones anteriores.</Text>
              ) : (
                <View style={styles.historyValues}>
                  {recent.map((point) => (
                    <View key={`${point.parameterCode}-${point.measuredAt}`} style={[styles.historyPill, { backgroundColor: theme.primarySoft }]}>
                      <Text style={[styles.historyValue, { color: theme.text }]}>{formatNumber(point.value)}</Text>
                      <Text style={{ color: theme.mutedText, fontSize: 11 }}>{formatDate(point.measuredAt)}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          );
        })}
    </View>
  );
}

function PatientPicker({ theme, onPick }: { theme: Theme; onPick: (patient: { id: string; name: string }) => void }) {
  const [patients, setPatients] = useState<MyPatientResponse[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    relationshipsRepository().getMePatients()
      .then((items) => setPatients(doctorPatients(items)))
      .catch((cause) => setError(getApiErrorMessage(cause, 'No se pudieron cargar tus pacientes.')));
  }, []);

  return (
    <ThemedView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[styles.heading, { color: theme.text }]}>¿A qué paciente estás visitando?</Text>
        {!patients && !error && <ActivityIndicator color={theme.primary} />}
        {!!error && <Text style={{ color: StatusColors.danger.foreground }}>{error}</Text>}
        {patients?.length === 0 && <Text style={{ color: theme.mutedText }}>Aún no tienes pacientes vinculados.</Text>}
        {patients?.map((item) => (
          <Pressable
            key={item.patientId}
            accessibilityRole="button"
            onPress={() => onPick({ id: item.patientId, name: item.fullName })}
            style={({ pressed }) => [styles.entry, { backgroundColor: theme.surface, borderColor: theme.border, opacity: pressed ? 0.8 : 1 }]}>
            <MaterialCommunityIcons name="account-outline" size={22} color={theme.primary} />
            <Text style={[styles.entryTitle, { color: theme.text, flex: 1 }]}>{item.fullName}</Text>
            <MaterialCommunityIcons name="chevron-right" size={22} color={theme.primary} />
          </Pressable>
        ))}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: 14, padding: 20, paddingBottom: 40 },
  patientCard: { alignItems: 'center', borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 12, padding: 14 },
  caption: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase' },
  patientName: { fontSize: 17, fontWeight: '800' },
  heading: { fontSize: 16, fontWeight: '800' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { alignItems: 'center', borderRadius: 20, borderWidth: 1, flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingVertical: 8 },
  chipText: { fontSize: 14, fontWeight: '600' },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '700' },
  inputRow: { alignItems: 'center', borderRadius: 12, borderWidth: 1, flexDirection: 'row', paddingHorizontal: 12 },
  input: { flex: 1, fontSize: 20, fontWeight: '700', paddingVertical: 12 },
  unit: { fontSize: 14, fontWeight: '600' },
  hint: { fontSize: 12 },
  error: { fontSize: 13, fontWeight: '600' },
  history: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, gap: 10, padding: 14 },
  historyRow: { gap: 6 },
  historyName: { fontSize: 13, fontWeight: '600' },
  historyValues: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  historyPill: { alignItems: 'center', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  historyValue: { fontSize: 15, fontWeight: '800' },
  section: { gap: 10 },
  entry: { alignItems: 'center', borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 10, padding: 12 },
  entryTitle: { fontSize: 15, fontWeight: '700' },
  smallButton: { borderRadius: 10, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6 },
  finish: { alignItems: 'center', paddingVertical: 10 },
});
