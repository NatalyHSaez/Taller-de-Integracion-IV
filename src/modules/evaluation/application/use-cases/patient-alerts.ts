import type { AlertFilter, AlertsService, PatientAlert } from '../../domain/alert';

/**
 * Alertas del paciente.
 * - GET  /api/v1/patients/{patientId}/alerts[?status=OPEN|READ]
 * - POST /api/v1/patients/{patientId}/alerts/{alertId}/read  → 204
 *
 * El backend no tiene GET de una alerta individual: el detalle se arma con los
 * datos de la lista. Los contadores salen de la lista completa del backend.
 * No depende de React: la pantalla se suscribe con useSyncExternalStore.
 */

export type AlertErrorKind = 'session' | 'forbidden' | 'not_found' | 'network';

export function classifyAlertError(cause: unknown): { kind: AlertErrorKind; message: string } {
  // El contrato de error no depende de HTTP ni de una clase de infraestructura.
  const error = typeof cause === 'object' && cause !== null
    ? cause as { status?: number; code?: string }
    : {};
  if (error.status === 401) {
    return { kind: 'session', message: 'Tu sesión expiró. Inicia sesión nuevamente para ver las alertas.' };
  }
  if (error.status === 403 || error.code === 'FORBIDDEN') {
    return {
      kind: 'forbidden',
      message: 'No tienes permiso para ver las alertas de este paciente. Pídele que revise tus permisos.',
    };
  }
  if (error.status === 404 || error.code === 'ALERT_NOT_FOUND') {
    return { kind: 'not_found', message: 'Esta alerta ya no existe o no pertenece al paciente seleccionado.' };
  }
  return {
    kind: 'network',
    message: 'No se pudo conectar con el servicio. Revisa tu conexión e inténtalo nuevamente.',
  };
}

export type AlertCounts = { all: number; open: number; read: number };

export type AlertsState = {
  patientId: string | null;
  filter: AlertFilter;
  items: PatientAlert[];
  /** Contadores de la lista completa del backend (null si aún no se cargó). */
  counts: AlertCounts | null;
  loaded: boolean;
  loading: boolean;
  refreshing: boolean;
  error: { kind: AlertErrorKind; message: string } | null;
  /** Ids con una marca de lectura en curso. */
  marking: string[];
  markError: { alertId: string; kind: AlertErrorKind; message: string } | null;
  /** Alerta abierta en el detalle (datos de la lista). */
  selectedId: string | null;
  /** Detalle observable incluso si desaparece del filtro OPEN al marcarse. */
  selectedAlert: PatientAlert | null;
};

const countsOf = (alerts: PatientAlert[]): AlertCounts => ({
  all: alerts.length,
  open: alerts.filter((a) => a.status === 'OPEN').length,
  read: alerts.filter((a) => a.status === 'READ').length,
});

/** Impide que callbacks de un controlador antiguo hagan peticiones o publiquen resultados. */
export function scopeAlertsService(service: AlertsService, isCurrent: (patientId: string) => boolean): AlertsService {
  const check = (patientId: string) => {
    if (!isCurrent(patientId)) throw { status: 403, code: 'FORBIDDEN' };
  };
  return {
    async list(patientId, status) {
      check(patientId);
      const result = await service.list(patientId, status);
      check(patientId);
      return result;
    },
    async markRead(patientId, alertId) {
      check(patientId);
      await service.markRead(patientId, alertId);
      check(patientId);
    },
  };
}

export function createPatientAlerts(service: AlertsService, options: { initialFilter?: AlertFilter } = {}) {
  let state: AlertsState = {
    patientId: null,
    filter: options.initialFilter ?? 'ALL',
    items: [],
    counts: null,
    loaded: false,
    loading: false,
    refreshing: false,
    error: null,
    marking: [],
    markError: null,
    selectedId: null,
    selectedAlert: null,
  };
  let generation = 0;
  let patientGeneration = 0;
  /** Lista completa conocida (para el detalle y los contadores). */
  let all: PatientAlert[] = [];
  const inFlight = new Map<string, Promise<void>>();
  const listeners = new Set<() => void>();

  const set = (patch: Partial<AlertsState>) => {
    const next = { ...state, ...patch };
    next.selectedAlert = next.selectedId && !next.error
      ? all.find(a => a.id === next.selectedId) ?? next.items.find(a => a.id === next.selectedId) ?? null
      : null;
    state = next;
    listeners.forEach((listener) => listener());
  };

  async function load(mode: 'initial' | 'refresh'): Promise<void> {
    const { patientId, filter } = state;
    if (!patientId) return;
    const current = ++generation;
    set(
      mode === 'refresh'
        ? { refreshing: true, error: null }
        : { loading: true, error: null, items: [], loaded: false },
    );
    try {
      // Lista completa para los contadores; si hay filtro, el backend filtra.
      const [complete, filtered] = await Promise.all([
        service.list(patientId),
        filter === 'ALL' ? Promise.resolve(null) : service.list(patientId, filter),
      ]);
      if (current !== generation) return;
      all = complete;
      set({
        items: filtered ?? complete,
        counts: countsOf(complete),
        loaded: true,
        loading: false,
        refreshing: false,
      });
    } catch (cause) {
      if (current !== generation) return;
      const error = classifyAlertError(cause);
      if (error.kind === 'session' || error.kind === 'forbidden') {
        all = [];
        set({ items: [], counts: null, loaded: false, selectedId: null });
      }
      set({ loading: false, refreshing: false, error });
    }
  }

  const controller = {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    /** Cambia de paciente: limpia la lista anterior y carga la nueva. */
    setPatient(patientId: string | null): Promise<void> {
      if (patientId === state.patientId) return Promise.resolve();
      generation++;
      patientGeneration++;
      all = [];
      inFlight.clear();
      set({
        patientId,
        filter: options.initialFilter ?? 'ALL',
        items: [],
        counts: null,
        loaded: false,
        loading: false,
        refreshing: false,
        error: null,
        marking: [],
        markError: null,
        selectedId: null,
      });
      return patientId ? load('initial') : Promise.resolve();
    },

    setFilter(filter: AlertFilter): Promise<void> {
      if (state.marking.length || (filter === state.filter && state.loaded)) return Promise.resolve();
      set({ filter, markError: null });
      return load('initial');
    },

    refresh(): Promise<void> {
      if (!state.patientId || state.loading || state.refreshing || state.marking.length) return Promise.resolve();
      return load(state.loaded ? 'refresh' : 'initial');
    },

    /**
     * Marca una alerta como leída. Un segundo toque mientras está en curso
     * reutiliza la misma llamada; una alerta ya leída no se vuelve a enviar.
     */
    markRead(alertId: string): Promise<void> {
      const pending = inFlight.get(alertId);
      if (pending) return pending;
      const alert = all.find((a) => a.id === alertId) ?? state.items.find((a) => a.id === alertId);
      const patientId = state.patientId;
      if (!alert || alert.status === 'READ' || !patientId || state.loading || state.refreshing || state.marking.length) return Promise.resolve();

      const current = patientGeneration;
      const previousAll = all;
      const previousItems = state.items;
      const updateAlert = (a: PatientAlert): PatientAlert =>
        a.id === alertId ? { ...a, status: 'READ' } : a;
      all = all.map(updateAlert);
      set({
        marking: [alertId], markError: null, counts: countsOf(all),
        items: state.filter === 'OPEN' ? state.items.filter(a => a.id !== alertId) : state.items.map(updateAlert),
      });
      const action = (async () => {
        try {
          await service.markRead(patientId, alertId);
          if (current !== patientGeneration) return;
          // HTTP 204 confirma el cambio, pero no entrega readAt.
          // La fecha real se obtiene en el próximo GET; no fabricar una fecha clínica.
        } catch (cause) {
          if (current !== patientGeneration) return;
          const error = classifyAlertError(cause);
          if (error.kind === 'session' || error.kind === 'forbidden') {
            all = [];
            set({ items: [], counts: null, loaded: false, selectedId: null, error });
          }
          if (error.kind === 'network') {
            all = previousAll;
            set({ items: previousItems, counts: countsOf(all) });
          }
          if (error.kind === 'not_found') {
            // Ya no existe: se quita de la lista y del detalle.
            all = all.filter((a) => a.id !== alertId);
            set({
              items: state.items.filter((a) => a.id !== alertId),
              counts: countsOf(all),
              selectedId: state.selectedId === alertId ? null : state.selectedId,
            });
          }
          set({ markError: { alertId, ...error } });
        } finally {
          if (current === patientGeneration) {
            inFlight.delete(alertId);
            set({ marking: state.marking.filter((id) => id !== alertId) });
          }
        }
      })();
      inFlight.set(alertId, action);
      return action;
    },

    /**
     * Detalle con los datos de la lista (el backend no tiene GET individual).
     * Abrir una alerta sin leer la marca como leída (POST .../read). Si falla,
     * sigue sin leer y el detalle ofrece "Marcar como leída" para reintentar.
     * La revisión médica usa markAsRead: false y exige una acción explícita.
     */
    open(alertId: string, options: { markAsRead?: boolean } = {}): void {
      if (state.marking.length && !state.marking.includes(alertId)) return;
      if (!state.patientId || state.error || !(all.some(a => a.id === alertId) || state.items.some(a => a.id === alertId))) return;
      set({ selectedId: alertId });
      if (options.markAsRead !== false) void controller.markRead(alertId);
    },
    /** Resumen independiente del filtro que esté utilizando la pantalla de alertas. */
    openAlerts(): PatientAlert[] {
      return state.error ? [] : all.filter(a => a.status === 'OPEN');
    },
    close(): void {
      set({ selectedId: null });
    },
    selected(): PatientAlert | null {
      return state.selectedAlert;
    },
  };
  return controller;
}

export type PatientAlertsController = ReturnType<typeof createPatientAlerts>;
