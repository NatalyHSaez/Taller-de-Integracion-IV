import { NotificationInboxAction } from '@/src/modules/notifications/presentation/components/notification-inbox';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { View, AppState as NativeAppState } from 'react-native';
import { appState } from '@/src/core/application/session/app-state';
import { authSession } from '@/src/core/application/session/auth-session';
import { getApiErrorMessage } from '@/src/core/domain/errors';
import { useAppState } from '@/src/core/presentation/session/use-app-state';
import { severityOf } from '@/src/modules/evaluation/presentation/components/alerts-view';
import { ThemedText } from '@/src/shared/presentation/components/themed-text';
import { useSharedPatientAlerts } from '@/src/modules/evaluation/presentation/hooks/patient-alerts-context';
import { authService } from '@/src/modules/identity/application/use-cases/auth-service';
import { formatAge, formatBirthDate, formatBiologicalSex } from '@/src/modules/identity/application/use-cases/patient-profile';
import { listPatientConditions } from '@/src/modules/monitoring/application/use-cases/patient-conditions';
import { Action, Card, Copy, FlowPage } from '@/src/shared/presentation/components/flow-ui';
import { downloadClinicalDocument, getTreatment, listClinicalDocuments, listConsultations, recordScope, loadClinicalProfile, loadClinicalSeries } from '../../application/use-cases/clinical-record';
import type { Prescription } from '../../domain/clinical-record';
import { RecordChart } from '../components/record-chart';
import { saveAttachment } from '../components/save-attachment';

const tabs = ['Resumen', 'Mediciones', 'Consultas', 'Tratamiento', 'Documentos', 'Condiciones'] as const;
type Tab = typeof tabs[number];
const date = (value: string) => new Date(value).toLocaleString('es-CL');

function useSection<T>(loader: () => Promise<T>, scope: string) {
  const [state, setState] = useState<{ scope: string; data: T | null; error: string | null; loading: boolean }>({ scope: '', data: null, error: null, loading: true });
  const serial = useRef(0);
  const load = useCallback(async () => {
    const n = ++serial.current;
    setState({ scope, data: null, error: null, loading: true });
    try { const data = await loader(); if (n === serial.current) setState({ scope, data, error: null, loading: false }); }
    catch (cause) { if (n === serial.current) setState({ scope, data: null, error: getApiErrorMessage(cause, 'No se pudo consultar esta sección.'), loading: false }); }
  }, [scope, loader]);
  useEffect(() => { void load(); return () => { serial.current++; }; }, [load]);
  return { ...(state.scope === scope ? state : { data: null, error: null, loading: true }), load };
}
function SectionStatus({ loading, error, retry }: { loading: boolean; error: string | null; retry: () => void }) {
  return loading ? <Copy>Cargando información…</Copy> : error ? <Card><Copy>{error}</Copy><Action secondary label="Reintentar" onPress={retry} /></Card> : null;
}
function Prescribed({ item }: { item: Prescription }) {
  return <Card><Copy>{item.medicationName}</Copy><Copy>Dosis: {item.dose} · Frecuencia: {item.frequency}</Copy><Copy>Duración: {item.duration ?? (item.durationDays === null ? 'No informada' : `${item.durationDays} días`)}</Copy>{item.instructions && <Copy>Indicaciones: {item.instructions}</Copy>}</Card>;
}
function Conditions({ patientId, activeOnly = false }: { patientId: string; activeOnly?: boolean }) {
  const load = useCallback(() => listPatientConditions(patientId), [patientId]);
  const state = useSection(load, patientId);
  const items = state.data?.filter(c => !activeOnly || c.status.toLowerCase() === 'active');
  return <View style={{ gap: 8 }}><SectionStatus {...state} retry={() => void state.load()} />
    {items?.length === 0 && <Copy>No hay condiciones {activeOnly ? 'activas ' : ''}registradas.</Copy>}
    {items?.map(c => <Card key={c.conditionCode}><Copy>{c.name} · {c.status.toLowerCase() === 'active' ? 'Activa' : c.status}</Copy><Copy>Inicio: {formatBirthDate(c.startedAt) ?? 'No informado'}</Copy></Card>)}
  </View>;
}
function Summary({ patientId }: { patientId: string }) {
  const router = useRouter();
  const { permissions } = useAppState();
  const { state: alerts, controller } = useSharedPatientAlerts();
  const loader = useCallback(() => loadClinicalProfile(patientId), [patientId]);
  const state = useSection(loader, patientId);
  useEffect(() => { void controller.refresh(); }, [controller]);
  return <><SectionStatus {...state} retry={() => void state.load()} />
    {state.data && <Card><Copy>{state.data.fullName}</Copy><Copy>Nacimiento: {formatBirthDate(state.data.birthDate) ?? 'No informado'}</Copy><Copy>Edad: {formatAge(state.data.age) ?? 'No informada'}</Copy><Copy>Sexo biológico: {formatBiologicalSex(state.data.biologicalSex) ?? 'No informado'}</Copy></Card>}
    <Card><Copy>Alertas no leídas: {alerts.patientId === patientId && !alerts.error && alerts.counts ? alerts.counts.open : 'No disponible'}</Copy>
      {alerts.error && <Copy>{alerts.error.message}</Copy>}<Action secondary label="Actualizar alertas" onPress={() => void controller.refresh()} />
      {permissions.alerts && permissions.read && <Action label="Gestionar alertas clínicas" onPress={() => router.push({ pathname: '/alertas-medicas', params: { patientId } })} />}</Card>
    {alerts.patientId === patientId && !alerts.error && controller.openAlerts().map(a => <Card key={a.id}><ThemedText style={{ color: severityOf(a.severity).colors.foreground, fontWeight: '700' }}>{severityOf(a.severity).label}</ThemedText><Copy>{a.explanation}</Copy><Copy>{date(a.createdAt)}</Copy></Card>)}
    <Copy>Condiciones activas</Copy><Conditions patientId={patientId} activeOnly />
  </>;
}
function Measurements({ patientId }: { patientId: string }) {
  const [days, setDays] = useState(30);
  const loader = useCallback(() => loadClinicalSeries(patientId, days), [patientId, days]);
  const state = useSection(loader, `${patientId}:${days}`);
  return <><View style={{ flexDirection: 'row', gap: 8 }}>{[7,30,90].map(d => <View key={d} style={{ flex: 1 }}><Action secondary={days !== d} label={`${d} días`} onPress={() => setDays(d)} /></View>)}</View>
    <SectionStatus {...state} retry={() => void state.load()} />
    {state.data?.map(({ label, series }) => <RecordChart key={series.parameterCode} series={series} label={label} />)}
  </>;
}
function Consultations({ patientId }: { patientId: string }) {
  const [page, setPage] = useState(1);
  const loader = useCallback(() => listConsultations(patientId, page), [patientId, page]);
  const state = useSection(loader, `${patientId}:${page}`);
  return <><SectionStatus {...state} retry={() => void state.load()} />
    {state.data?.items.length === 0 && <Copy>No hay consultas registradas en esta página.</Copy>}
    {state.data?.items.map(c => <Card key={c.id}><Copy>{date(c.occurredAt)} · {c.status === 'FINALIZED' ? 'Finalizada' : 'Borrador autorizado'}</Copy><Copy>{c.reason}</Copy><Copy>Médico (ID): {c.doctorId}</Copy>{c.clinicalImpression && <Copy>Impresión clínica: {c.clinicalImpression}</Copy>}{c.observations && <Copy>Observaciones: {c.observations}</Copy>}{c.indications && <Copy>Indicaciones: {c.indications}</Copy>}{c.prescriptions.map(p => <Prescribed key={p.id} item={p} />)}</Card>)}
    {state.data && <><Copy>Página {page} · {state.data.total} consultas</Copy><Action secondary disabled={page === 1} label="Página anterior" onPress={() => setPage(p => p - 1)} /><Action secondary disabled={page * state.data.size >= state.data.total} label="Página siguiente" onPress={() => setPage(p => p + 1)} /></>}
  </>;
}
function TreatmentSection({ patientId }: { patientId: string }) {
  const loader = useCallback(() => getTreatment(patientId), [patientId]);
  const state = useSection(loader, patientId);
  return <><SectionStatus {...state} retry={() => void state.load()} />{state.data && <><Copy>Prescripciones vigentes</Copy>{!state.data.activePrescriptions.length && <Copy>No hay prescripciones vigentes.</Copy>}{state.data.activePrescriptions.map(p => <Card key={p.id}><Prescribed item={p} /><Copy>Prescrita: {date(p.prescribedAt)}</Copy><Copy>Vencimiento: {p.expiresAt ? date(p.expiresAt) : 'No informado'}</Copy></Card>)}<Copy>Indicaciones recientes</Copy>{!state.data.latestIndications.length && <Copy>No hay indicaciones registradas.</Copy>}{state.data.latestIndications.map(i => <Card key={i.consultationId}><Copy>{date(i.finalizedAt)}</Copy><Copy>{i.indications}</Copy></Card>)}</>}</>;
}
function Documents({ patientId }: { patientId: string }) {
  const loader = useCallback(() => listClinicalDocuments(patientId), [patientId]);
  const state = useSection(loader, patientId);
  const busy = useRef(false); const mounted = useRef(true);
  const [downloading, setDownloading] = useState<string | null>(null); const [error, setError] = useState('');
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function download(id: string) {
    if (busy.current) return; busy.current = true; setDownloading(id); setError('');
    const checkScope = recordScope(patientId);
    const check = () => { checkScope(); if (!mounted.current) throw new Error('Se cerró la sección de documentos.'); };
    try { check(); const data = await downloadClinicalDocument(patientId, id); check(); await saveAttachment(data.document, data.bytes, check); }
    catch (cause) { if (mounted.current) setError(getApiErrorMessage(cause, 'No se pudo descargar el documento.')); }
    finally { busy.current = false; if (mounted.current) setDownloading(null); }
  }
  return <><SectionStatus {...state} retry={() => void state.load()} />{!!error && <Copy>{error}</Copy>}{state.data?.length === 0 && <Copy>No hay documentos clínicos disponibles.</Copy>}
    {state.data?.map(d => <Card key={d.id}><Copy>{d.originalFilename}</Copy><Copy>{date(d.createdAt)} · {Math.ceil(d.sizeBytes / 1024)} KB</Copy><Action disabled={downloading !== null} label={downloading === d.id ? 'Descargando…' : 'Descargar documento'} onPress={() => void download(d.id)} /></Card>)}
  </>;
}
function RecordContent({ patientId }: { patientId: string }) {
  const router = useRouter(); const { selectedPatient } = useAppState();
  const [tab, setTab] = useState<Tab>('Resumen');
  const [ready, setReady] = useState(false); const [error, setError] = useState(''); const [revision, setRevision] = useState(0);
  const request = useRef(0);
  const refresh = useCallback(async () => {
    const n = ++request.current; setReady(false); setError('');
    const check = recordScope(patientId);
    try { check(); await authService.me(); check(); await appState.loadRealPatients(); check(); if (n === request.current) { setRevision(v => v + 1); setReady(true); } }
    catch (cause) { if (n === request.current) setError(getApiErrorMessage(cause, 'No fue posible verificar el vínculo médico.')); }
  }, [patientId]);
  useFocusEffect(useCallback(() => {
    void refresh();
    const subscription = NativeAppState.addEventListener('change', next => { if (next === 'active') void refresh(); });
    return () => { subscription.remove(); request.current++; setReady(false); };
  }, [refresh]));
  return <FlowPage title="Ficha clínica" subtitle={ready ? selectedPatient?.name : 'Verificando acceso médico'}>
    <NotificationInboxAction />
    <Action secondary label="Cambiar paciente" onPress={() => router.replace('/(auth)/select-patient')} />
    <Action secondary label="Actualizar ficha" onPress={() => void refresh()} />
    {!ready ? <Card><Copy>{error || 'Comprobando sesión y vínculo vigente…'}</Copy>{!!error && <Action label="Reintentar" onPress={() => void refresh()} />}</Card> : <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{tabs.map(t => <View key={t} style={{ width: '47%' }}><Action label={t} secondary={t !== tab} onPress={() => setTab(t)} /></View>)}</View>
      <View key={`${revision}:${tab}`} style={{ gap: 10 }}>
        {tab === 'Resumen' && <Summary patientId={patientId} />}
        {tab === 'Mediciones' && <Measurements patientId={patientId} />}
        {tab === 'Consultas' && <Consultations patientId={patientId} />}
        {tab === 'Tratamiento' && <TreatmentSection patientId={patientId} />}
        {tab === 'Documentos' && <Documents patientId={patientId} />}
        {tab === 'Condiciones' && <Conditions patientId={patientId} />}
      </View>
    </>}
  </FlowPage>;
}
export default function ClinicalRecordScreen() {
  const { user, selectedPatient, permissions } = useAppState();
  const generation = useSyncExternalStore(authSession.subscribe, authSession.generation, authSession.generation);
  if (user?.role !== 'doctor' || !permissions.profile || !selectedPatient) return <FlowPage title="Ficha clínica"><Copy>Selecciona un paciente autorizado.</Copy></FlowPage>;
  return <RecordContent key={`${generation}:${user.id}:${selectedPatient.id}`} patientId={selectedPatient.id} />;
}
