import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, TextInput, View } from 'react-native';
import { useAppState } from '@/src/core/presentation/session/use-app-state';
import { getApiErrorMessage } from '@/src/core/domain/errors';
import { ThemedText } from '@/src/shared/presentation/components/themed-text';
import { Colors } from '@/src/shared/presentation/theme';
import { useColorScheme } from '@/src/shared/presentation/hooks/use-color-scheme';
import { usePatientConditions } from '../hooks/use-patient-conditions';
import { useHealthConditions } from '../hooks/use-health-conditions';
import { assignPatientCondition } from '../../application/use-cases/patient-conditions';

export function PatientConditionsPanel({ compact = false }: { compact?: boolean }) {
  const { user, selectedPatient } = useAppState();
  return <ConditionsContent key={`${user?.id}:${selectedPatient?.id}`} compact={compact} />;
}
function ConditionsContent({ compact }: { compact: boolean }) {
  const { user } = useAppState();
  const conditions = usePatientConditions();
  const theme = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const [expanded, setExpanded] = useState(!compact);
  const canAssign = conditions.allowed && user?.role === 'doctor' && user.doctorStatus === 'VERIFIED';
  return <View style={{ gap: 12 }}>
    {conditions.loading && <ActivityIndicator color={theme.primary} />}
    {!conditions.allowed && <ThemedText>Selecciona un paciente con acceso autorizado.</ThemedText>}
    {conditions.error && <><ThemedText>{conditions.error}</ThemedText><Pressable onPress={() => void conditions.refresh()}><ThemedText style={{ color: theme.primary }}>Reintentar</ThemedText></Pressable></>}
    {conditions.items?.length === 0 && <ThemedText>Sin condiciones asignadas.</ThemedText>}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {conditions.items?.map(item => <View key={item.conditionCode} style={{ backgroundColor: theme.primarySoft, borderRadius: 12, padding: 10 }}>
        <ThemedText style={{ color: theme.primary, fontWeight: '600' }}>{item.name}</ThemedText>
        <ThemedText style={{ fontSize: 12 }}>Asignación: {item.startedAt ? item.startedAt.split('-').reverse().join('/') : 'Sin fecha'}</ThemedText>
      </View>)}
    </View>
    {canAssign && compact && <Pressable accessibilityRole="button" onPress={() => setExpanded(v => !v)}><ThemedText style={{ color: theme.primary, fontWeight: '600' }}>{expanded ? 'Cerrar catálogo' : 'Gestionar condiciones clínicas'}</ThemedText></Pressable>}
    {canAssign && expanded && conditions.patientId && <AssignmentCatalog patientId={conditions.patientId} patientName={conditions.patientName ?? 'Paciente'} assigned={conditions.items?.map(i => i.conditionCode) ?? null} refresh={conditions.refresh} />}
  </View>;
}
function AssignmentCatalog({ patientId, patientName, assigned, refresh }: { patientId: string; patientName: string; assigned: string[] | null; refresh: () => Promise<void> }) {
  const { programs, loading, error, retry } = useHealthConditions();
  const theme = Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const lock = useRef(false);
  const normalize = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const filtered = programs?.filter(p => normalize(`${p.name} ${p.code}`).includes(normalize(query.trim())));
  async function assign(code: string) {
    if (lock.current || !assigned || assigned.includes(code)) return;
    lock.current = true; setBusy(true); setMessage('');
    try { await assignPatientCondition(patientId, code); setMessage('Condición asignada correctamente.'); }
    catch (e) { setMessage(getApiErrorMessage(e, 'No se pudo asignar la condición.')); }
    finally { await refresh(); lock.current = false; setBusy(false); }
  }
  return <View style={{ gap: 10 }}>
    <ThemedText style={{ fontWeight: '700' }}>Asignar condición a {patientName}</ThemedText>
    <TextInput accessibilityLabel="Buscar condición" placeholder="Buscar por nombre o código" placeholderTextColor={theme.mutedText} value={query} onChangeText={setQuery} style={{ color: theme.text, borderColor: theme.border, borderWidth: 1, borderRadius: 10, padding: 12 }} />
    {loading && <ActivityIndicator color={theme.primary} />}
    {error && <><ThemedText>{error}</ThemedText><Pressable onPress={() => void retry()}><ThemedText style={{ color: theme.primary }}>Reintentar catálogo</ThemedText></Pressable></>}
    {filtered?.length === 0 && <ThemedText>No hay condiciones que coincidan.</ThemedText>}
    {filtered?.map(p => <View key={p.code} style={{ borderWidth: 1, borderColor: theme.border, borderRadius: 12, padding: 12, gap: 8 }}>
      <ThemedText>{p.name} ({p.code})</ThemedText>
      <Pressable accessibilityRole="button" disabled={busy || !assigned || assigned.includes(p.code)} onPress={() => Alert.alert('Asignar condición', `¿Asignar ${p.name} a ${patientName}?`, [{ text: 'Cancelar', style: 'cancel' }, { text: 'Asignar', onPress: () => void assign(p.code) }])}>
        <ThemedText style={{ color: busy || !assigned || assigned.includes(p.code) ? theme.mutedText : theme.primary, fontWeight: '600' }}>{assigned?.includes(p.code) ? 'Ya asignada' : busy ? 'Guardando…' : 'Asignar'}</ThemedText>
      </Pressable>
    </View>)}
    {!!message && <ThemedText accessibilityLiveRegion="polite">{message}</ThemedText>}
  </View>;
}
