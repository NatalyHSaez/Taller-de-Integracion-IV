import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AppState as NativeAppState } from 'react-native';
import { doctorAlertScope } from '@/src/modules/identity/application/use-cases/doctor-patient-access';
import { getApiErrorMessage } from '@/src/core/domain/errors';
import { authSession } from '@/src/core/application/session/auth-session';
import { createDoctorAlertReading } from '@/src/modules/monitoring/application/use-cases/doctor-alert-reading';
import { Action, Copy, FlowPage } from '@/src/shared/presentation/components/flow-ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppState } from '@/src/core/presentation/session/use-app-state';
import { useAuth } from '@/src/modules/identity/presentation/hooks/use-auth';
import {
  createReadingDetail,
  parameterName,
} from '@/src/modules/monitoring/application/use-cases/reading-detail';
import {
  confirmReadingErrorFrom,
  readingsService,
  type ConfirmReadingError,
} from '@/src/modules/monitoring/application/use-cases/readings';
import {
  describeRecordedBy,
  linkedPeopleLoader,
  type LinkedPeople,
} from '@/src/modules/monitoring/application/use-cases/recorded-by';
import { getPatientReading } from '@/src/modules/monitoring/application/ports/reading-query-port';
import { Colors } from '@/src/shared/presentation/theme';
import { useColorScheme } from '@/src/shared/presentation/hooks/use-color-scheme';

import { ReadingDetailView, formatValue } from '../components/reading-detail-view';

export default function ReadingDetailScreen() {
  const { user, selectedPatient, permissions } = useAppState();
  const generation = useSyncExternalStore(authSession.subscribe, authSession.generation, authSession.generation);
  const params = useLocalSearchParams<{ readingId: string | string[]; patientId?: string | string[] }>();
  const router = useRouter();
  const doctor = user?.role === 'doctor';
  if (doctor && (!selectedPatient || !permissions.read || !permissions.alerts || !permissions.profile || params.patientId !== selectedPatient.id)) {
    return <FlowPage title="Lectura no disponible"><Copy>Selecciona la lectura desde las alertas del paciente autorizado.</Copy><Action label="Volver a la ficha clínica" onPress={() => router.replace('/ficha-clinica')} /></FlowPage>;
  }
  const key = JSON.stringify([generation, user?.id, user?.role, selectedPatient?.id, permissions.read, permissions.alerts, params.readingId]);
  if (doctor && selectedPatient) return <DoctorReadingBoundary key={key} patientId={selectedPatient.id} />;
  return <ReadingDetailContent key={key} doctor={false} />;
}

/** No mantener datos médicos visibles mientras se vuelve a comprobar el acceso. */
function DoctorReadingBoundary({ patientId }: { patientId: string }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);
  const router = useRouter();
  const verify = useCallback(async () => {
    const n = ++request.current; setReady(false); setError('');
    try { await doctorAlertScope(patientId).verify(); if (n === request.current) setReady(true); }
    catch (cause) { if (n === request.current) setError(getApiErrorMessage(cause, 'No se pudo verificar el acceso a la lectura.')); }
  }, [patientId]);
  useFocusEffect(useCallback(() => {
    void verify();
    const sub = NativeAppState.addEventListener('change', next => { if (next === 'active') void verify(); else { request.current++; setReady(false); } });
    return () => { sub.remove(); request.current++; setReady(false); };
  }, [verify]));
  if (!ready) return <FlowPage title="Detalle de lectura"><Copy>{error || 'Verificando acceso médico…'}</Copy>{!!error && <Action label="Reintentar" onPress={() => void verify()} />}<Action secondary label="Volver a la ficha clínica" onPress={() => router.replace('/ficha-clinica')} /></FlowPage>;
  return <ReadingDetailContent doctor />;
}

function ReadingDetailContent({ doctor }: { doctor: boolean }) {
  const router = useRouter();
  const params = useLocalSearchParams<{ readingId: string | string[] }>();
  const readingId = (Array.isArray(params.readingId) ? params.readingId[0] : params.readingId) ?? null;
  const { selectedPatient, permissions, sessionMode } = useAppState();
  const { user: authUser } = useAuth();
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme === 'dark' ? 'dark' : 'light'];
  const insets = useSafeAreaInsets();

  const isBackend = sessionMode === 'backend';
  const patientId = permissions.read ? (selectedPatient?.id ?? null) : null;
  const canConfirm = !doctor && isBackend && permissions.write && permissions.read;

  const detail = useMemo(
    () => createReadingDetail(doctor && patientId ? createDoctorAlertReading(patientId) : getPatientReading),
    [doctor, patientId],
  );
  const state = useSyncExternalStore(detail.subscribe, detail.getState, detail.getState);

  useEffect(() => {
    void detail.open(patientId, readingId);
  }, [detail, patientId, readingId]);

  // Cancela el seguimiento automático cuando se abandona la pantalla.
  useEffect(() => () => detail.dispose(), [detail]);

  // Impide mostrar datos de otro paciente/lectura durante un cambio de sesión o navegación.
  const matchesScope = state.patientId === patientId && state.readingId === readingId;
  const reading = matchesScope && permissions.read && sessionMode && (!doctor || !state.error) ? state.reading : null;
  const visibleLoading = !matchesScope && !!patientId && !!readingId;
  const detailError = matchesScope ? state.error : null;

  const [confirmTarget, setConfirmTarget] = useState<string | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<ConfirmReadingError | null>(null);
  const targetKey = `${patientId ?? '-'}:${readingId ?? '-'}`;
  const confirmationOpen =
    confirmTarget === targetKey &&
    !!reading &&
    reading.status === 'REQUIRES_CONFIRMATION' &&
    canConfirm;

  const isPatientViewer = isBackend && Boolean(authUser?.roles.includes('PATIENT'));
  const [people, setPeople] = useState<{ patientId: string; value: LinkedPeople } | null>(null);
  const recordedById = reading?.recordedBy ?? null;

  useEffect(() => {
    if (!isPatientViewer || !patientId || !recordedById || recordedById === authUser?.id) return;
    let cancelled = false;
    linkedPeopleLoader.load(patientId)
      .then((value) => { if (!cancelled) setPeople({ patientId, value }); })
      .catch(() => { /* Sin vínculo disponible: mostrar información genérica. */ });
    return () => { cancelled = true; };
  }, [isPatientViewer, patientId, recordedById, authUser?.id]);

  const recordedByLabel = reading && patientId && isBackend
    ? describeRecordedBy({
        recordedBy: reading.recordedBy,
        patientId,
        patientName: selectedPatient?.name ?? null,
        viewer: authUser
          ? { id: authUser.id, fullName: authUser.fullName, isPatient: isPatientViewer }
          : null,
        people: people?.patientId === patientId ? people.value : null,
      })
    : reading?.recordedBy ?? null;

  const summary = reading
    ? reading.measurements
        .map((measurement) => `${parameterName(measurement.parameterCode)}: ${formatValue(measurement)}`)
        .join(' · ')
    : '';

  function goToHistory() {
    if (router.canGoBack()) router.back();
    else router.replace(doctor ? '/ficha-clinica' : '/historial');
  }

  async function confirmReading() {
    if (!reading || !patientId || !readingId || !canConfirm || confirmBusy || reading.status !== 'REQUIRES_CONFIRMATION') return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      await readingsService.confirm(patientId, readingId);
      setConfirmTarget(null);
      await detail.refresh();
    } catch (cause) {
      setConfirmError(confirmReadingErrorFrom(cause));
    } finally {
      setConfirmBusy(false);
    }
  }

  return <ReadingDetailView
    state={state} theme={theme} reading={reading}
    loading={visibleLoading || (matchesScope && state.loading && !reading)}
    detailError={detailError} isBackend={isBackend} canRead={permissions.read}
    canConfirm={canConfirm} patientId={patientId} readingId={readingId}
    patientName={selectedPatient?.name} recordedByLabel={recordedByLabel}
    bottomInset={insets.bottom} confirmationOpen={confirmationOpen}
    summary={summary} confirmBusy={confirmBusy} confirmError={confirmError}
    onRefresh={() => void detail.refresh()}
    onOpenConfirmation={() => { setConfirmError(null); setConfirmTarget(targetKey); }}
    onConfirm={() => void confirmReading()}
    onCancelConfirmation={() => { if (!confirmBusy) setConfirmTarget(null); }}
    onRefreshConfirmation={() => { setConfirmTarget(null); void detail.refresh(); }}
    backLabel={doctor ? "Volver a alertas clínicas" : undefined}
    onGoToHistory={goToHistory}
  />;
}
