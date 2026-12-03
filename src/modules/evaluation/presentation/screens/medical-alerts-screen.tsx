import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState as NativeAppState, View } from 'react-native';
import { authSession } from '@/src/core/application/session/auth-session';
import { useAppState } from '@/src/core/presentation/session/use-app-state';
import { getApiErrorMessage } from '@/src/core/domain/errors';
import { doctorAlertScope } from '@/src/modules/identity/application/use-cases/doctor-patient-access';
import { createDoctorAlertReading } from '@/src/modules/monitoring/application/use-cases/doctor-alert-reading';
import { parameterName } from '@/src/modules/monitoring/application/use-cases/reading-detail';
import type { ReadingResponse } from '@/src/modules/monitoring/domain/reading-query';
import { Action, Card, Copy, FlowPage } from '@/src/shared/presentation/components/flow-ui';
import { ThemedText } from '@/src/shared/presentation/components/themed-text';
import { severityOf } from '../components/alerts-view';
import { useSharedPatientAlerts } from '../hooks/patient-alerts-context';
import type { AlertFilter, PatientAlert } from '../../domain/alert';

const date = (value: string) => new Date(value).toLocaleString('es-CL');
const filters: { value: AlertFilter; label: string }[] = [
  { value: 'ALL', label: 'Todas' }, { value: 'OPEN', label: 'No leídas' }, { value: 'READ', label: 'Leídas' },
];
function ReadingPreview({ patientId, readingId, onOpen }: { patientId: string; readingId: string; onOpen: () => void }) {
  const [state, setState] = useState<{ data: ReadingResponse | null; loading: boolean; error: string }>({ data: null, loading: true, error: '' });
  const serial = useRef(0);
  const load = useCallback(async () => {
    const n = ++serial.current;
    setState({ data: null, loading: true, error: '' });
    try {
      const data = await createDoctorAlertReading(patientId)(patientId, readingId);
      if (serial.current === n) setState({ data, loading: false, error: '' });
    } catch (cause) {
      if (serial.current === n) setState({ data: null, loading: false, error: getApiErrorMessage(cause, 'No fue posible consultar la lectura asociada.') });
    }
  }, [patientId, readingId]);
  useEffect(() => { void load(); return () => { serial.current++; }; }, [load]);
  return <Card><Copy>Mediciones de la lectura asociada</Copy>
    {state.loading && <Copy>Consultando mediciones…</Copy>}
    {!!state.error && <><Copy>{state.error}</Copy><Action secondary label="Reintentar lectura" onPress={() => void load()} /></>}
    {state.data && <><Copy>Registrada: {date(state.data.measuredAt)}</Copy>
      {state.data.measurements.map(m => <Copy key={m.measurementId}>{parameterName(m.parameterCode)}: {String(m.value).replace('.', ',')}{m.unit ? ` ${m.unit}` : ' (unidad no informada)'}</Copy>)}
      <Action secondary label="Ver lectura completa" onPress={onOpen} />
    </>}
    <Copy>El servidor no identifica el parámetro exacto que activó la alerta ni entrega el rango clínico aplicado. Se muestran las mediciones asociadas sin calcular umbrales.</Copy>
  </Card>;
}
function AlertInfo({ alert }: { alert: PatientAlert }) {
  const severity = severityOf(alert.severity);
  return <><ThemedText style={{ color: severity.colors.foreground, fontWeight: '700' }}>{severity.label}</ThemedText>
    <Copy>{alert.explanation || 'Explicación no informada.'}</Copy><Copy>Regla: {alert.ruleCode}</Copy>
    <Copy>Generada: {date(alert.createdAt)}</Copy><Copy>{alert.status === 'OPEN' ? 'No leída' : 'Leída'}{alert.readAt ? ` · ${date(alert.readAt)}` : ''}</Copy></>;
}
function MedicalAlerts({ patientId }: { patientId: string }) {
  const router = useRouter(); const { selectedPatient } = useAppState();
  const { controller, state } = useSharedPatientAlerts();
  const [ready, setReady] = useState(false); const [error, setError] = useState('');
  const serial = useRef(0);
  const verify = useCallback(async () => {
    const n = ++serial.current; setReady(false); setError('');
    try {
      await doctorAlertScope(patientId).verify();
      if (n !== serial.current) return;
      await controller.refresh();
      if (n === serial.current) setReady(true);
    } catch (cause) { if (n === serial.current) setError(getApiErrorMessage(cause, 'No fue posible verificar el acceso médico.')); }
  }, [patientId, controller]);
  useFocusEffect(useCallback(() => {
    void verify();
    const subscription = NativeAppState.addEventListener('change', next => {
      if (next === 'active') void verify();
      else { serial.current++; setReady(false); }
    });
    return () => { subscription.remove(); serial.current++; setReady(false); controller.close(); };
  }, [verify, controller]));
  const current = ready && state.patientId === patientId && !state.error;
  const selected = current ? state.selectedAlert : null;
  const busy = state.loading || state.refreshing || state.marking.length > 0;
  const back = () => { controller.close(); if (router.canGoBack()) router.back(); else router.replace('/ficha-clinica'); };
  return <FlowPage title="Alertas clínicas" subtitle={ready ? selectedPatient?.name : 'Verificando acceso médico'}>
    <Action secondary label="Volver a la ficha clínica" onPress={back} />
    {!ready ? <Card><Copy>{error || 'Comprobando sesión y vínculo vigente…'}</Copy>{!!error && <Action label="Reintentar" onPress={() => void verify()} />}</Card> : <>
      <Copy>Alertas no leídas: {current && state.counts ? state.counts.open : 'No disponible'}</Copy>
      <Action secondary disabled={busy} label="Actualizar alertas" onPress={() => void verify()} />
      {state.error && <Card><Copy>{state.error.message}</Copy><Action label="Reintentar" onPress={() => void verify()} /></Card>}
      {current && (selected ? <>
        <Action secondary label="Volver al listado" onPress={() => { controller.close(); void controller.refresh(); }} />
        <Card><AlertInfo alert={selected} />
          {state.marking.includes(selected.id) && <Copy>Guardando lectura…</Copy>}
          {state.markError?.alertId === selected.id && <Copy>{state.markError.message}</Copy>}
          {selected.status === 'OPEN' && <Action disabled={busy} label="Marcar como leída" onPress={() => void controller.markRead(selected.id)} />}
        </Card>
        {selected.readingId ? <ReadingPreview key={`${patientId}:${selected.id}:${selected.readingId}`} patientId={patientId} readingId={selected.readingId}
          onOpen={() => { const readingId = selected.readingId; if (readingId) router.push({ pathname: '/lectura/[readingId]', params: { readingId, patientId } }); }} /> : <Copy>No se informó una lectura asociada.</Copy>}
      </> : <>
        <View style={{ flexDirection: 'row', gap: 8 }}>{filters.map(filter => <View style={{ flex: 1 }} key={filter.value}><Action disabled={busy} secondary={state.filter !== filter.value} label={filter.label} onPress={() => void controller.setFilter(filter.value)} /></View>)}</View>
        {state.loading ? <Copy>Consultando alertas…</Copy> : state.items.length === 0 ? <Copy>{state.filter === 'OPEN' ? 'No hay alertas sin leer.' : state.filter === 'READ' ? 'No hay alertas leídas.' : 'No hay alertas.'}</Copy> : state.items.map(alert => <Card key={alert.id}><AlertInfo alert={alert} />
          <Action secondary disabled={busy} label="Revisar alerta" onPress={() => controller.open(alert.id, { markAsRead: false })} /></Card>)}
        {state.markError && <Copy>{state.markError.message}</Copy>}
      </>)}
    </>}
    <Copy>Las evaluaciones se obtienen del backend y no se recalculan en la aplicación.</Copy>
  </FlowPage>;
}
export default function MedicalAlertsScreen() {
  const { user, selectedPatient, permissions, sessionMode } = useAppState();
  const generation = useSyncExternalStore(authSession.subscribe, authSession.generation, authSession.generation);
  const { patientId } = useLocalSearchParams<{ patientId?: string | string[] }>();
  const router = useRouter();
  if (sessionMode !== 'backend' || user?.role !== 'doctor' || !selectedPatient || patientId !== selectedPatient.id || !permissions.profile || !permissions.alerts || !permissions.read)
    return <FlowPage title="Acceso no disponible"><Copy>Selecciona un paciente autorizado desde su ficha clínica.</Copy><Action label="Volver a la ficha clínica" onPress={() => router.replace('/ficha-clinica')} /></FlowPage>;
  return <MedicalAlerts key={JSON.stringify([generation, user.id, patientId])} patientId={patientId} />;
}
