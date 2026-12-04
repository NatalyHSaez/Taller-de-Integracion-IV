import { normalizeApiError } from '../../../../core/domain/errors';
import type { DoctorPatientSummary } from '../../domain/doctor-patient';
import { doctorPatientsGateway, type DoctorPatientsGateway } from '../ports/doctor-patients-port';

export type DoctorPatientsError = {
  kind: 'session' | 'forbidden' | 'network';
  message: string;
};

export type DoctorPatientsState = {
  doctorId: string | null;
  items: DoctorPatientSummary[];
  loading: boolean;
  refreshing: boolean;
  loaded: boolean;
  error: DoctorPatientsError | null;
};

export function classifyDoctorPatientsError(cause: unknown): DoctorPatientsError {
  const error = normalizeApiError(cause);
  if (error.status === 401 || error.code === 'AUTHENTICATION_REQUIRED' || error.code === 'SESSION_CHANGED') {
    return { kind: 'session', message: 'Tu sesión expiró. Inicia sesión nuevamente.' };
  }
  if (error.status === 403 || error.code === 'FORBIDDEN' || error.code === 'PERMISSION_DENIED') {
    return { kind: 'forbidden', message: 'No tienes permiso para consultar pacientes vinculados.' };
  }
  return {
    kind: 'network',
    message: error.code === 'INVALID_API_RESPONSE'
      ? 'El servidor devolvió información de pacientes que no se pudo validar.'
      : 'No fue posible cargar tus pacientes. Revisa tu conexión e inténtalo nuevamente.',
  };
}

export function formatDoctorPatientAge(age: number | null): string {
  if (age === null) return 'Edad no informada';
  return age === 1 ? '1 año' : `${age} años`;
}

export function formatDoctorPatientSex(value: string | null): string {
  const labels: Record<string, string> = {
    f: 'Femenino',
    female: 'Femenino',
    femenino: 'Femenino',
    m: 'Masculino',
    male: 'Masculino',
    masculino: 'Masculino',
    intersex: 'Intersexual',
    other: 'Otro',
    otro: 'Otro',
  };
  const clean = value?.trim();
  return clean ? labels[clean.toLowerCase()] ?? clean : 'Sexo no informado';
}

export function formatDoctorPatientMode(value: string | null): string {
  const labels: Record<string, string> = {
    autonomo: 'Autónomo',
    autonomous: 'Autónomo',
    asistido: 'Asistido',
    assisted: 'Asistido',
  };
  const clean = value?.trim();
  return clean ? labels[clean.toLowerCase()] ?? clean : 'Gestión no informada';
}

export function createDoctorPatientsController(gateway: DoctorPatientsGateway = doctorPatientsGateway()) {
  let generation = 0;
  let state: DoctorPatientsState = {
    doctorId: null,
    items: [],
    loading: false,
    refreshing: false,
    loaded: false,
    error: null,
  };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<DoctorPatientsState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };

  async function load(mode: 'initial' | 'refresh'): Promise<void> {
    const doctorId = state.doctorId;
    if (!doctorId) return;
    const current = ++generation;
    set(mode === 'refresh'
      ? { refreshing: true, error: null }
      : { items: [], loading: true, refreshing: false, loaded: false, error: null });
    try {
      const links = await gateway.listLinkedPatients();
      const items = await Promise.all(links.map(async (link): Promise<DoctorPatientSummary> => {
        const [profileResult, conditionsResult, alertsResult] = await Promise.allSettled([
          gateway.getPatientProfile(link.patientId),
          gateway.getActiveConditions(link.patientId),
          gateway.getOpenAlertCount(link.patientId),
        ]);
        const sessionFailure = [profileResult, conditionsResult, alertsResult].find((result) => {
          if (result.status !== 'rejected') return false;
          const error = normalizeApiError(result.reason);
          return error.status === 401 || error.code === 'AUTHENTICATION_REQUIRED' || error.code === 'SESSION_CHANGED';
        });
        if (sessionFailure?.status === 'rejected') throw sessionFailure.reason;
        const profile = profileResult.status === 'fulfilled' ? profileResult.value : null;
        const conditions = conditionsResult.status === 'fulfilled' ? conditionsResult.value : null;
        const openAlerts = alertsResult.status === 'fulfilled' ? alertsResult.value : null;
        return {
          patientId: link.patientId,
          fullName: profile?.fullName ?? link.fullName,
          age: profile?.age ?? null,
          biologicalSex: profile?.biologicalSex ?? null,
          managementMode: profile?.managementMode ?? null,
          activeConditions: conditions,
          openAlerts,
          incomplete: !profile || conditions === null || openAlerts === null,
        };
      }));
      if (current !== generation || state.doctorId !== doctorId) return;
      items.sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'));
      set({ items, loading: false, refreshing: false, loaded: true, error: null });
    } catch (cause) {
      if (current !== generation || state.doctorId !== doctorId) return;
      const error = classifyDoctorPatientsError(cause);
      if (mode === 'refresh' && state.loaded) {
        set({ refreshing: false, error });
      } else {
        set({ items: [], loading: false, refreshing: false, loaded: false, error });
      }
    }
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setDoctor(doctorId: string | null): Promise<void> {
      if (doctorId === state.doctorId && (state.loaded || state.loading)) return Promise.resolve();
      generation += 1;
      state = {
        doctorId,
        items: [],
        loading: false,
        refreshing: false,
        loaded: false,
        error: null,
      };
      listeners.forEach((listener) => listener());
      return doctorId ? load('initial') : Promise.resolve();
    },
    refresh(): Promise<void> {
      return load(state.loaded ? 'refresh' : 'initial');
    },
  };
}
