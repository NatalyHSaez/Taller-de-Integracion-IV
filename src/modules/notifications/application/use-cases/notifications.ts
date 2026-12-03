import { normalizeApiError } from '../../../../core/domain/errors';
import { notificationsRepository } from '../ports/notifications-port';
import type { AppNotification, NotificationFilter, NotificationsApi } from '../../domain/notification';

/**
 * Notificaciones internas del usuario autenticado.
 * - GET  /api/v1/notifications?page=&size=&status=pending|sent|read
 * - POST /api/v1/notifications/{notificationId}/read  → 204
 *
 * Son notificaciones INTERNAS: se consultan desde la app. No existe envío push
 * (Expo Notifications, FCM ni APNs); ver docs/notificaciones.md.
 *
 * El backend no tiene GET individual: el detalle usa la caché de lo ya listado.
 * Sin respaldo a datos simulados: si el servidor falla, se muestra el error.
 * Las notificaciones son del usuario (no del paciente): al cambiar de usuario
 * se descarta todo.
 */

export const NOTIFICATIONS_PAGE_SIZE = 20;
const MAX_PAGES_PER_LOAD = 3;

export type NotificationErrorKind = 'session' | 'forbidden' | 'not_found' | 'network';

export function classifyNotificationError(cause: unknown): { kind: NotificationErrorKind; message: string } {
  const error = normalizeApiError(cause, 'No se pudieron cargar las notificaciones.');
  if (error.status === 401) {
    return { kind: 'session', message: 'Tu sesión expiró. Inicia sesión nuevamente para ver tus notificaciones.' };
  }
  if (error.status === 403) {
    return { kind: 'forbidden', message: 'No tienes permiso para ver estas notificaciones.' };
  }
  if (error.status === 404 || error.code === 'NOTIFICATION_NOT_FOUND') {
    return { kind: 'not_found', message: 'Esta notificación ya no existe o no es tuya.' };
  }
  return { kind: 'network', message: 'No se pudo conectar con el servicio. Revisa tu conexión e inténtalo nuevamente.' };
}

export type NotificationsState = {
  ownerId: string | null;
  ownerRevision: number;
  filter: NotificationFilter;
  items: AppNotification[];
  total: number;
  hasMore: boolean;
  loaded: boolean;
  loading: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  error: { kind: NotificationErrorKind; message: string } | null;
  loadMoreError: string | null;
  marking: string[];
  markError: { id: string; kind: NotificationErrorKind; message: string } | null;
};

/** Une páginas sin repetir y mantiene el orden más reciente primero. */
export function mergeNotifications(current: AppNotification[], incoming: AppNotification[]): AppNotification[] {
  const seen = new Set(current.map((n) => n.id));
  const merged = [...current];
  for (const item of incoming) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    merged.push(item);
  }
  return merged.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function createNotificationsStore(options: { pageSize?: number; now?: () => Date } = {}) {
  const size = options.pageSize ?? NOTIFICATIONS_PAGE_SIZE;
  // Se conserva la opción `now` por compatibilidad con consumidores existentes.
  void options.now;
  const initial: NotificationsState = {
    ownerId: null,
    ownerRevision: -1,
    filter: 'unread',
    items: [],
    total: 0,
    hasMore: false,
    loaded: false,
    loading: false,
    refreshing: false,
    loadingMore: false,
    error: null,
    loadMoreError: null,
    marking: [],
    markError: null,
  };
  let state = initial;
  let api: NotificationsApi | null = null;
  let generation = 0;
  /**
   * Posición alcanzada en el orden del backend para el filtro actual. Si una
   * notificación sale del filtro (por ejemplo, se marca leída estando en
   * "pendientes"), la posición retrocede uno para no saltarse ninguna.
   */
  let position = 0;
  /** Caché por id de todo lo listado (para el detalle). */
  const cache = new Map<string, AppNotification>();
  const inFlight = new Map<string, Promise<void>>();
  const listeners = new Set<() => void>();

  const set = (patch: Partial<NotificationsState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const statusParam = () => (state.filter === 'all' || state.filter === 'unread' ? undefined : state.filter);
  const visibleItems = (items: AppNotification[]) => state.filter === 'unread'
    ? items.filter(n => n.status !== 'read') : items;
  const remember = (items: AppNotification[]) => items.forEach((n) => cache.set(n.id, n));

  /** El Gateway no expone status=unread: recorrer páginas reales hasta obtener
   * notificaciones no leídas (pending/sent) o llegar al final. */
  async function loadPageGroup(startPosition: number, current: number, allowed = () => true): Promise<{
    items: AppNotification[]; total: number; position: number;
  }> {
    if (!api) throw new Error('No existe una sesión de notificaciones.');
    const source = api;
    const filter = state.filter;
    const status = statusParam();
    let pages = 0;
    let cursor = startPosition;
    let allVisible: AppNotification[] = [];
    let total = 0;
    do {
      if (current !== generation || !allowed()) break;
      const pageNumber = Math.floor(cursor / size) + 1;
      const page = await source.list({ page: pageNumber, size, status });
      if (current !== generation || !allowed()) break;
      pages++;
      total = page.total;
      // La posición es del conjunto devuelto por el servidor, no la lista
      // filtrada en memoria. Por eso no omitimos avisos entre páginas.
      const next = Math.min(page.total, (pageNumber - 1) * size + page.items.length);
      if (next <= cursor) break;
      cursor = next;
      allVisible = mergeNotifications(allVisible, visibleItems(page.items));
      if (filter !== 'unread' || allVisible.length >= size || pages >= MAX_PAGES_PER_LOAD) break;
    } while (cursor < total);
    return { items: allVisible, total, position: cursor };
  }

  async function loadFirst(mode: 'initial' | 'refresh', allowed = () => true): Promise<void> {
    if (!api || !state.ownerId) return;
    const current = ++generation;
    set(
      mode === 'refresh'
        ? { refreshing: true, loadingMore: false, error: null, loadMoreError: null }
        : { loading: true, refreshing: false, loadingMore: false, error: null, loadMoreError: null, items: [], loaded: false, hasMore: false },
    );
    try {
      const page = await loadPageGroup(0, current, allowed);
      if (current !== generation) return;
      if (!allowed()) { set({ loading: false, refreshing: false }); return; }
      remember(page.items);
      position = page.position;
      set({
        items: page.items,
        total: page.total,
        hasMore: position < page.total,
        loaded: true,
        loading: false,
        refreshing: false,
      });
    } catch (cause) {
      if (current !== generation) return;
      if (!allowed()) { set({ loading: false, refreshing: false }); return; }
      const error = classifyNotificationError(cause);
      if (error.kind === 'session' || error.kind === 'forbidden') clearUnauthorized(error);
      else set({ loading: false, refreshing: false, error });
    }
  }

  function clearOwner() {
    generation++; api = null;
    cache.clear(); inFlight.clear(); position = 0;
    state = initial; listeners.forEach(listener => listener());
  }
  function clearUnauthorized(error: NonNullable<NotificationsState['error']>) {
    generation++; cache.clear(); inFlight.clear(); position = 0;
    set({ ...initial, ownerId: state.ownerId, ownerRevision: state.ownerRevision, filter: state.filter, error, loaded: true });
  }
  return {
    clearOwner, clearUnauthorized,
    getState: () => state,
    isOwner: (ownerId: string | null, revision: number) =>
      ownerId !== null && state.ownerId === ownerId && state.ownerRevision === revision,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    /** Usuario dueño de las notificaciones. Al cambiar, se descarta todo. */
    setOwner(ownerId: string | null, source: NotificationsApi, sessionRevision = 0): Promise<void> {
      if (ownerId === state.ownerId && source === api && sessionRevision === state.ownerRevision) {
        return Promise.resolve();
      }
      generation++;
      api = source;
      cache.clear();
      inFlight.clear();
      position = 0;
      state = { ...initial, ownerId, ownerRevision: sessionRevision };
      listeners.forEach((listener) => listener());
      return ownerId ? loadFirst('initial') : Promise.resolve();
    },

    setFilter(filter: NotificationFilter): Promise<void> {
      if (state.marking.length || (filter === state.filter && state.loaded)) return Promise.resolve();
      set({ filter, markError: null });
      return loadFirst('initial');
    },

    refresh(allowed = () => true): Promise<void> {
      if (!allowed() || !state.ownerId || state.loading || state.refreshing || state.loadingMore || state.marking.length > 0) return Promise.resolve();
      return loadFirst(state.loaded ? 'refresh' : 'initial', allowed);
    },

    /** Página siguiente desde la posición alcanzada (sin duplicar ni omitir). */
    async loadMore(): Promise<void> {
      if (!api || !state.ownerId || !state.hasMore || state.loadingMore || state.loading || state.refreshing || state.marking.length > 0) return;
      const current = generation;
      set({ loadingMore: true, loadMoreError: null });
      try {
        const result = await loadPageGroup(position, current);
        if (current !== generation) return;
        remember(result.items);
        position = result.position;
        set({
          items: mergeNotifications(state.items, result.items),
          total: result.total,
          hasMore: position < result.total,
          loadingMore: false,
        });
      } catch (cause) {
        if (current !== generation) return;
        const error = classifyNotificationError(cause);
        if (error.kind === 'session' || error.kind === 'forbidden') clearUnauthorized(error);
        else set({ loadingMore: false, loadMoreError: error.message });
      }
    },

    /** Marca como leída (una sola llamada por notificación) y actualiza lista y detalle. */
    markRead(id: string): Promise<void> {
      const pending = inFlight.get(id);
      if (pending) return pending;
      const target = cache.get(id);
      if (!api || !target || target.status === 'read' || state.loading || state.refreshing || state.loadingMore) return Promise.resolve();
      const source = api;
      const current = generation;
      set({ marking: [...state.marking, id], markError: null });
      let action!: Promise<void>;
      action = (async () => {
        try {
          await source.markRead(id);
          if (current !== generation) return;
          // POST 204 confirma el estado, pero la fecha readAt la informa el backend
          // al volver a consultar; no inventamos una fecha clínica del servidor.
          const updated: AppNotification = { ...target, status: 'read' };
          cache.set(id, updated);
          const leavesFilter = state.filter !== 'all' && state.filter !== 'read';
          if (leavesFilter) {
            // Los filtros técnicos cambian la paginación del backend al marcar;
            // el filtro unread consulta todas las notificaciones, así que su
            // posición en ese conjunto NO cambia.
            if (state.filter !== 'unread' && state.items.some(n => n.id === id)) position = Math.max(0, position - 1);
            set({ items: state.items.filter((n) => n.id !== id),
              total: state.filter === target.status ? Math.max(0, state.total - 1) : state.total });
          } else {
            set({ items: state.items.map((n) => (n.id === id ? updated : n)) });
          }
        } catch (cause) {
          if (current !== generation) return;
          const error = classifyNotificationError(cause);
          if (error.kind === 'session' || error.kind === 'forbidden') {
            clearUnauthorized(error);
            set({ markError: { id, ...error } });
            return;
          }
          if (error.kind === 'not_found') {
            cache.delete(id);
            set({ items: state.items.filter((n) => n.id !== id) });
          }
          set({ markError: { id, ...error } });
        } finally {
          if (inFlight.get(id) === action) inFlight.delete(id);
          if (current === generation) set({ marking: state.marking.filter((m) => m !== id) });
        }
      })();
      inFlight.set(id, action);
      return action;
    },

    /** Incorpora una notificación obtenida de una página real del sondeo, no de un payload push. */
    rememberObserved(ownerId: string, revision: number, item: AppNotification): boolean {
      if (state.ownerId !== ownerId || state.ownerRevision !== revision || !api || state.error ||
          state.markError?.kind === 'forbidden' || state.markError?.kind === 'session' ||
          state.markError?.id === item.id && state.markError.kind === 'not_found') return false;
      if (!cache.has(item.id)) { cache.set(item.id, item); set({}); }
      return true;
    },

    /** Notificación ya listada (no existe GET individual en el backend). */
    get(id: string): AppNotification | null {
      return cache.get(id) ?? null;
    },
  };
}

/** Almacén compartido por la lista (app/notificaciones) y el detalle (app/notificacion/[id]). */
export const notificationsStore = createNotificationsStore();

/** Conecta el almacén compartido a la sesión mediante el puerto configurado. */
export function selectNotificationOwner(ownerId: string | null, revision: number): Promise<void> {
  return notificationsStore.setOwner(ownerId, notificationsRepository(), revision);
}
