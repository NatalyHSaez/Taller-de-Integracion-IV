import { normalizeApiError } from '../../../../core/domain/errors';
import type { MedicalConsultation, PatientTreatment } from '../../domain/consultation';
import { medicalCareGateway, type MedicalCareGateway } from '../ports/medical-care-port';

export type ConsultationErrorKind = 'session' | 'forbidden' | 'not_found' | 'network';
export type ConsultationError = { kind: ConsultationErrorKind; message: string };

export function classifyConsultationError(cause: unknown): ConsultationError {
  const error = normalizeApiError(cause);
  if (error.status === 401 || error.code === 'SESSION_CHANGED' || error.code === 'AUTHENTICATION_REQUIRED') {
    return { kind: 'session', message: 'Tu sesión expiró. Inicia sesión nuevamente.' };
  }
  if (error.status === 403 || error.code === 'FORBIDDEN' || error.code === 'PERMISSION_DENIED') {
    return { kind: 'forbidden', message: 'No tienes acceso a este paciente.' };
  }
  if (error.status === 404 || error.code === 'CONSULTATION_NOT_FOUND') {
    return { kind: 'not_found', message: 'Atención no encontrada.' };
  }
  return {
    kind: 'network',
    message: error.code === 'INVALID_API_RESPONSE'
      ? 'El servidor devolvió información de atenciones que no se pudo validar.'
      : 'No fue posible cargar las atenciones. Revisa tu conexión e inténtalo nuevamente.',
  };
}
export type ConsultationsState = {
  patientId: string | null;
  items: MedicalConsultation[];
  doctorNames: Record<string, string>;
  total: number;
  page: number;
  pageSize: number;
  loaded: boolean;
  loading: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  error: ConsultationError | null;
  loadMoreError: string | null;
};

export function createConsultationsController(
  gateway: MedicalCareGateway = medicalCareGateway(),
  options: { pageSize?: number } = {},
) {
  const pageSize = options.pageSize ?? 10;
  let generation = 0;
  let state: ConsultationsState = {
    patientId: null,
    items: [],
    doctorNames: {},
    total: 0,
    page: 0,
    pageSize,
    loaded: false,
    loading: false,
    refreshing: false,
    loadingMore: false,
    error: null,
    loadMoreError: null,
  };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<ConsultationsState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };

  async function loadFirst(mode: 'initial' | 'refresh'): Promise<void> {
    const patientId = state.patientId;
    if (!patientId) return;
    const current = ++generation;
    set(mode === 'refresh'
      ? { refreshing: true, error: null, loadMoreError: null }
      : { items: [], doctorNames: {}, total: 0, page: 0, loaded: false, loading: true, refreshing: false, error: null, loadMoreError: null });
    try {
      const [page, doctors] = await Promise.all([
        gateway.getConsultations(patientId, 1, pageSize),
        gateway.getDoctors(patientId).catch(() => []),
      ]);
      if (current !== generation || state.patientId !== patientId) return;
      set({
        items: page.items,
        doctorNames: Object.fromEntries(doctors.map((doctor) => [doctor.id, doctor.fullName])),
        total: page.total,
        page: page.page,
        loaded: true,
        loading: false,
        refreshing: false,
      });
    } catch (cause) {
      if (current !== generation || state.patientId !== patientId) return;
      const error = classifyConsultationError(cause);
      if (mode === 'refresh' && state.loaded) {
        set({ loading: false, refreshing: false, error });
      } else {
        set({ items: [], doctorNames: {}, total: 0, page: 0, loaded: false, loading: false, refreshing: false, error });
      }
    }
  }

  const controller = {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setPatient(patientId: string | null): Promise<void> {
      if (patientId === state.patientId) return Promise.resolve();
      generation += 1;
      state = {
        patientId,
        items: [],
        doctorNames: {},
        total: 0,
        page: 0,
        pageSize,
        loaded: false,
        loading: false,
        refreshing: false,
        loadingMore: false,
        error: null,
        loadMoreError: null,
      };
      listeners.forEach((listener) => listener());
      return patientId ? loadFirst('initial') : Promise.resolve();
    },
    retry: () => loadFirst('initial'),
    refresh: () => loadFirst(state.loaded ? 'refresh' : 'initial'),
    async loadMore(): Promise<void> {
      const { patientId, page, items, total, loading, refreshing, loadingMore } = state;
      if (!patientId || loading || refreshing || loadingMore || items.length >= total) return;
      const current = generation;
      const nextPage = page + 1;
      set({ loadingMore: true, loadMoreError: null });
      try {
        const result = await gateway.getConsultations(patientId, nextPage, pageSize);
        if (current !== generation || state.patientId !== patientId) return;
        const known = new Set(state.items.map((item) => item.id));
        const appended = result.items.filter((item) => !known.has(item.id));
        set({ items: [...state.items, ...appended], total: result.total, page: result.page, loadingMore: false });
      } catch (cause) {
        if (current !== generation || state.patientId !== patientId) return;
        set({ loadingMore: false, loadMoreError: classifyConsultationError(cause).message });
      }
    },
  };
  return controller;
}

export type ConsultationDetailState = {
  consultationId: string | null;
  item: MedicalConsultation | null;
  doctorName: string | null;
  loading: boolean;
  error: ConsultationError | null;
};

export function createConsultationDetailController(gateway: MedicalCareGateway = medicalCareGateway()) {
  let generation = 0;
  let state: ConsultationDetailState = { consultationId: null, item: null, doctorName: null, loading: false, error: null };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<ConsultationDetailState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  async function load(): Promise<void> {
    const consultationId = state.consultationId;
    if (!consultationId) return;
    const current = ++generation;
    set({ item: null, doctorName: null, loading: true, error: null });
    try {
      const item = await gateway.getConsultationDetail(consultationId);
      const doctors = await gateway.getDoctors(item.patientId).catch(() => []);
      if (current !== generation || state.consultationId !== consultationId) return;
      set({ item, doctorName: doctors.find((doctor) => doctor.id === item.doctorId)?.fullName ?? null, loading: false });
    } catch (cause) {
      if (current !== generation || state.consultationId !== consultationId) return;
      set({ item: null, doctorName: null, loading: false, error: classifyConsultationError(cause) });
    }
  }
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open(consultationId: string): Promise<void> {
      if (consultationId === state.consultationId && state.item) return Promise.resolve();
      generation += 1;
      state = { consultationId, item: null, doctorName: null, loading: false, error: null };
      listeners.forEach((listener) => listener());
      return load();
    },
    retry: load,
  };
}

export type TreatmentState = {
  patientId: string | null;
  treatment: PatientTreatment | null;
  loading: boolean;
  refreshing: boolean;
  error: ConsultationError | null;
};

export function createTreatmentController(gateway: MedicalCareGateway = medicalCareGateway()) {
  let generation = 0;
  let state: TreatmentState = {
    patientId: null,
    treatment: null,
    loading: false,
    refreshing: false,
    error: null,
  };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<TreatmentState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };

  async function load(mode: 'initial' | 'refresh'): Promise<void> {
    const patientId = state.patientId;
    if (!patientId) return;
    const current = ++generation;
    set(mode === 'refresh'
      ? { refreshing: true, error: null }
      : { treatment: null, loading: true, refreshing: false, error: null });
    try {
      const treatment = await gateway.getPatientTreatment(patientId);
      if (current !== generation || state.patientId !== patientId) return;
      set({ treatment, loading: false, refreshing: false, error: null });
    } catch (cause) {
      if (current !== generation || state.patientId !== patientId) return;
      const error = classifyConsultationError(cause);
      if (mode === 'refresh' && state.treatment) {
        set({ loading: false, refreshing: false, error });
      } else {
        set({ treatment: null, loading: false, refreshing: false, error });
      }
    }
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setPatient(patientId: string | null): Promise<void> {
      if (patientId === state.patientId) return Promise.resolve();
      generation += 1;
      state = { patientId, treatment: null, loading: false, refreshing: false, error: null };
      listeners.forEach((listener) => listener());
      return patientId ? load('initial') : Promise.resolve();
    },
    retry: () => load('initial'),
    refresh: () => load(state.treatment ? 'refresh' : 'initial'),
  };
}

