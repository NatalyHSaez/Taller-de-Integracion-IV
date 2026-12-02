import { authSession } from '../../../../core/application/session/auth-session';
import { appState } from '../../../../core/application/session/app-state';
import { ApiError } from '../../../../core/domain/errors';
import type { PatientCondition } from '../../domain/patient-condition';
import { monitoringRepository } from '../ports/monitoring-port';

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
function validDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const date = new Date(`${v}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === v;
}
export function parsePatientConditions(raw: unknown): PatientCondition[] {
  const invalid = () => new ApiError({ code: 'INVALID_API_RESPONSE', message: 'El servidor devolvió condiciones clínicas inválidas.' });
  if (!Array.isArray(raw)) throw invalid();
  const seen = new Set<string>();
  return raw.map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item) ||
        !nonEmpty(item.conditionCode) || !nonEmpty(item.name) || !nonEmpty(item.status) ||
        (item.startedAt !== null && !validDate(item.startedAt)) || seen.has(item.conditionCode)) throw invalid();
    seen.add(item.conditionCode);
    return { conditionCode: item.conditionCode, name: item.name, startedAt: item.startedAt, status: item.status };
  });
}

/** El paciente activo y sus permisos se verifican antes y después de consultar. */
export async function listPatientConditions(patientId: string): Promise<PatientCondition[]> {
  const generation = authSession.generation();
  const userId = authSession.user()?.id;
  const authorized = () => {
    const state = appState.snapshot();
    return state.sessionMode === 'backend' && state.user?.id === userId &&
      state.selectedPatient?.id === patientId && state.permissions.read;
  };
  if (!userId || authSession.mode() !== 'backend') throw new ApiError({ code: 'AUTHENTICATION_REQUIRED', status: 401, message: 'Inicia sesión para consultar las condiciones.' });
  if (!patientId || !authorized()) throw new ApiError({ code: 'FORBIDDEN', status: 403, message: 'No tienes permiso para consultar las condiciones de este paciente.' });
  const raw = await monitoringRepository().listPatientConditions(patientId);
  if (authSession.generation() !== generation || !authorized()) throw new ApiError({ code: 'SESSION_CHANGED', message: 'Cambió la sesión, el paciente o sus permisos.' });
  return parsePatientConditions(raw);
}

/** El servidor conserva la autoridad final sobre el vínculo y los duplicados. */
export async function assignPatientCondition(patientId: string, conditionCode: string): Promise<void> {
  const generation = authSession.generation();
  const authorized = () => {
    const state = appState.snapshot();
    return authSession.generation() === generation && state.sessionMode === 'backend' &&
      state.user?.role === 'doctor' && state.user.doctorStatus === 'VERIFIED' &&
      state.selectedPatient?.id === patientId && state.permissions.read;
  };
  if (!authorized()) throw new ApiError({ code: 'FORBIDDEN', status: 403, message: 'Solo un médico verificado con acceso al paciente puede asignar condiciones.' });
  const existing = await listPatientConditions(patientId);
  if (existing.some(item => item.conditionCode === conditionCode)) throw new ApiError({ code: 'CONDITION_ALREADY_ASSIGNED', status: 409, message: 'El paciente ya tiene esta condición.' });
  if (!authorized()) throw new ApiError({ code: 'SESSION_CHANGED', message: 'Cambió el paciente o la sesión.' });
  const repository = monitoringRepository();
  if (!repository.assignPatientCondition) throw new ApiError({ code: 'NOT_CONFIGURED', message: 'La asignación no está configurada.' });
  await repository.assignPatientCondition(patientId, conditionCode);
  if (!authorized()) throw new ApiError({ code: 'SESSION_CHANGED', message: 'La sesión cambió. Consulta las condiciones nuevamente.' });
}
