import type { AppStateDependencies, LinkedPatient } from './linked-patients-port';
import { authSession, type AuthSessionMode } from './auth-session';
import { ApiError } from '../../domain/errors';


export type Permissions = { alerts: boolean; read: boolean; write: boolean };
export type GlobalUser = {
  id: string;
  name: string;
  email: string;
  role: 'patient' | 'caregiver' | 'doctor';
  doctorStatus: 'VERIFIED' | 'PENDING' | 'REJECTED' | null;
  source: 'backend';
};
export type GlobalPatient = { id: string; name: string; email: string };
export type GlobalAppState = {
  user: GlobalUser | null;
  selectedPatient: GlobalPatient | null;
  patients: GlobalPatient[];
  permissions: Permissions & { profile: boolean };
  sessionMode: AuthSessionMode | null;
  sessionExpired: boolean;
  isAuthenticated: boolean;
  hasSelectedPatient: boolean;
  linkedPatientsReady: boolean;
};

let dependencies: AppStateDependencies | null = null;

/** Se configura una sola vez en la raíz de composición, antes de restaurar sesión. */
export function configureAppState(next: AppStateDependencies): void {
  dependencies = next;
}

type AuthSnapshot = ReturnType<typeof authSession.snapshot>;
let previousAuthSnapshot: AuthSnapshot | null = null;
let previousDerivedState: GlobalAppState | null = null;
let realPatients: LinkedPatient[] = [];
let realSelectedPatientId: string | null = null;
let realPatientsUserId: string | null = null;
let realPatientsGeneration = -1;
let realPatientsRole: GlobalUser['role'] | null = null;
let linkedRequest = 0;
const realPatientsListeners = new Set<() => void>();
function notifyRealPatientsChange() {
  previousDerivedState = null;
  realPatientsListeners.forEach(listener => listener());
}

export function clinicalRole(user: ReturnType<typeof authSession.user>): GlobalUser['role'] | null {
  if (user?.roles.includes('PATIENT')) return 'patient';
  if (user?.roles.includes('CAREGIVER')) return 'caregiver';
  if (user?.roles.includes('DOCTOR') && user.doctorStatus === 'VERIFIED') return 'doctor';
  return null;
}

/** Nunca aceptar vínculos duplicados, incompletos ni de un rol distinto al solicitado. */
export function checkLinkedPatients(raw: unknown, relationshipType: 'CAREGIVER' | 'DOCTOR' = 'CAREGIVER'): LinkedPatient[] {
  const invalid = () => new ApiError({
    code: 'INVALID_API_RESPONSE', message: 'El servidor devolvió vinculaciones inválidas.',
  });
  if (!Array.isArray(raw)) throw invalid();
  const ids = new Set<string>();
  const result: LinkedPatient[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw invalid();
    const link = item as Record<string, unknown>;
    if ((link.relationshipType === 'DOCTOR' || link.relationshipType === 'CAREGIVER') && link.relationshipType !== relationshipType) continue;
    if (link.relationshipType !== relationshipType ||
        typeof link.patientId !== 'string' || !link.patientId ||
        typeof link.fullName !== 'string' || !link.fullName.trim() ||
        typeof link.relationshipId !== 'string' || !link.relationshipId ||
        !Array.isArray(link.permissions) ||
        !link.permissions.every((code: unknown) => typeof code === 'string') ||
        ids.has(link.patientId)) throw invalid();
    ids.add(link.patientId);
    result.push(item as LinkedPatient);
  }
  return result;
}

async function loadRealPatients(): Promise<void> {
  if (authSession.mode() !== 'backend') return;
  const user = authSession.user();
  const role = clinicalRole(user);
  if (!user || (role !== 'caregiver' && role !== 'doctor')) return;
  const userId = user.id;
  const generation = authSession.generation();
  const request = ++linkedRequest;
  try {
    if (!dependencies) {
      throw new ApiError({ code: 'APP_STATE_NOT_CONFIGURED', message: 'No se configuró la consulta de pacientes.' });
    }
    const patients = checkLinkedPatients(await dependencies.listLinkedPatients(), role === 'doctor' ? 'DOCTOR' : 'CAREGIVER');
    const newScope = realPatientsGeneration !== generation || realPatientsUserId !== userId || realPatientsRole !== role;
    // El médico retoma el último paciente que eligió en este dispositivo (solo preferencia local).
    const remembered = role === 'doctor' && newScope
      ? (await dependencies.readLastPatient?.(userId).catch(() => null)) ?? null
      : null;
    if (request !== linkedRequest || authSession.mode() !== 'backend' ||
        authSession.generation() !== generation || authSession.user()?.id !== userId || clinicalRole(authSession.user()) !== role) return;
    // Otra sesión, usuario o rol: la selección anterior nunca se reutiliza.
    if (newScope) realSelectedPatientId = null;
    realPatients = patients;
    realPatientsUserId = userId;
    realPatientsGeneration = generation;
    realPatientsRole = role;
    if (!patients.some(p => p.patientId === realSelectedPatientId)) {
      realSelectedPatientId = patients.find(p => p.patientId === remembered)?.patientId
        ?? (patients.length === 1 ? patients[0].patientId : null);
    }
    notifyRealPatientsChange();
  } catch (error) {
    if (request === linkedRequest && authSession.mode() === 'backend' && authSession.generation() === generation &&
        authSession.user()?.id === userId && clinicalRole(authSession.user()) === role) {
      realPatients = [];
      realPatientsUserId = userId;
      realPatientsGeneration = generation;
      realPatientsRole = role;
      realSelectedPatientId = null;
      dependencies?.clearClinicalCache();
      notifyRealPatientsChange();
    }
    throw error;
  }
}

export function permissionsFromCodes(codes: readonly string[] | null | undefined): Permissions {
  const list = codes ?? [];
  return {
    alerts: list.includes('ALERT_VIEW'),
    read: list.includes('MEASUREMENT_VIEW'),
    write: list.includes('MEASUREMENT_CREATE'),
  };
}

function deriveState(): GlobalAppState {
  const user = authSession.mode() === 'backend' ? authSession.user() : null;
  const role = clinicalRole(user);
  const belongsToCurrentUser = Boolean(user && (role === 'caregiver' || role === 'doctor') &&
    realPatientsUserId === user.id && realPatientsGeneration === authSession.generation() && realPatientsRole === role);
  const patients: GlobalPatient[] = belongsToCurrentUser
    ? realPatients.map(patient => ({ id: patient.patientId, name: patient.fullName, email: '' }))
    : [];
  const selfPatient: GlobalPatient | null = user && role === 'patient'
    ? { id: user.id, name: user.fullName, email: user.email } : null;
  const selectedPatient = selfPatient ?? patients.find(p => p.id === realSelectedPatientId) ?? null;
  const linked = belongsToCurrentUser
    ? realPatients.find(p => p.patientId === selectedPatient?.id) : undefined;
  // El médico (siempre verificado, ver clinicalRole) accede por relación activa con el paciente,
  // no por permisos individuales. No usa el registro de mediciones del paciente (TI4-94);
  // sus mediciones van por la visita domiciliaria.
  const doctorLinked = role === 'doctor' && linked?.relationshipType === 'DOCTOR';
  const permissions = role === 'patient'
    ? { alerts: true, read: true, write: true, profile: true }
    : role === 'doctor'
    ? { alerts: doctorLinked, read: doctorLinked, write: false, profile: doctorLinked }
    : {
        ...permissionsFromCodes(linked?.permissions),
        profile: Boolean(linked?.permissions.includes('PATIENT_PROFILE_VIEW')),
      };
  return {
    user: user && role ? {
      id: user.id,
      name: user.fullName,
      email: user.email,
      role,
      doctorStatus: user.doctorStatus ?? null,
      source: 'backend',
    } : null,
    selectedPatient,
    patients,
    permissions,
    sessionMode: user && role ? 'backend' : null,
    sessionExpired: authSession.snapshot().endReason === 'expired',
    isAuthenticated: Boolean(user && role),
    hasSelectedPatient: Boolean(selectedPatient),
    linkedPatientsReady: belongsToCurrentUser,
  };
}

function snapshot(): GlobalAppState {
  const authSnapshot = authSession.snapshot();
  if (previousDerivedState && previousAuthSnapshot === authSnapshot) return previousDerivedState;
  previousAuthSnapshot = authSnapshot;
  previousDerivedState = deriveState();
  return previousDerivedState;
}

export const appState = {
  snapshot,
  loadRealPatients,
  subscribe(listener: () => void) {
    const unsubscribe = authSession.subscribe(listener);
    realPatientsListeners.add(listener);
    return () => { unsubscribe(); realPatientsListeners.delete(listener); };
  },
  selectPatient(patientId: string) {
    if (authSession.mode() !== 'backend') return;
    const user = authSession.user();
    if (!user || !['caregiver', 'doctor'].includes(clinicalRole(user) ?? '') ||
        realPatientsUserId !== user.id || realPatientsGeneration !== authSession.generation() || realPatientsRole !== clinicalRole(user)) return;
    if (!realPatients.some(p => p.patientId === patientId)) return;
    realSelectedPatientId = patientId;
    if (user.roles.includes('DOCTOR')) {
      void dependencies?.saveLastPatient?.(user.id, patientId).catch(() => {});
    }
    notifyRealPatientsChange();
  },
};
