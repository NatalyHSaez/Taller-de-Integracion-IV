import { authSession } from '@/src/core/application/session/auth-session';
import { notificationsRepository } from '../ports/notifications-port';
import { createNotificationBannerDetector } from '../../domain/notification-banner';
import type { AppNotification, NotificationsApi } from '../../domain/notification';
import { notificationsStore, classifyNotificationError } from './notifications';

export const NOTIFICATION_POLL_INTERVAL_MS = 30_000;
type Owner = { id: string; revision: number };
type CountState = { owner: Owner | null; count: number | null; banner: AppNotification | null };
type Lifecycle = { isActive(): boolean; subscribe(listener: () => void): () => void };
type Clock = { schedule(fn: () => void, ms: number): () => void };
const sameOwner = (a: Owner | null, b: Owner | null) => a?.id === b?.id && a?.revision === b?.revision;
const clock: Clock = { schedule(fn, ms) { const timer = setTimeout(fn, ms); return () => clearTimeout(timer); } };
function currentOwner(): Owner | null {
  const id = authSession.user()?.id;
  return authSession.mode() === 'backend' && id && authSession.accessToken()
    ? { id, revision: authSession.generation() } : null;
}

/** Cuenta global mediante totales del Gateway, no mediante los elementos cargados. */
export function createNotificationPolling(deps: {
  owner(): Owner | null;
  subscribeOwner(fn: () => void): () => void;
  repository(): NotificationsApi;
  store: typeof notificationsStore;
  clock?: Clock;
}) {
  let state: CountState = { owner: null, count: null, banner: null };
  let requestCurrent: (() => void) | null = null;
  let stopCurrent: (() => void) | null = null;
  const listeners = new Set<() => void>();
  const publish = (owner: Owner | null, count: number | null, banner: AppNotification | null = null) => {
    if (sameOwner(state.owner, owner) && state.count === count && state.banner === banner) return;
    state = { owner, count, banner }; listeners.forEach(fn => fn());
  };
  function start(lifecycle: Lifecycle): () => void {
    stopCurrent?.();
    let stopped = false;
    let owner: Owner | null = null;
    let active = false;
    let serial = 0;
    let running = false;
    let pending = false;
    let refreshList = false;
    let marking = false;
    let denied = false;
    let fingerprint: string | null = null;
    const detector = createNotificationBannerDetector();
    let cancelTimer: (() => void) | null = null;
    const cancel = () => { cancelTimer?.(); cancelTimer = null; };
    const bound = () => !!owner && deps.store.isOwner(owner.id, owner.revision);
    const busy = () => { const s = deps.store.getState(); return bound() && (s.loading || s.refreshing || s.loadingMore || s.marking.length > 0); };
    const eligible = () => !stopped && active && !!owner;
    function schedule() {
      cancel();
      if (eligible()) cancelTimer = (deps.clock ?? clock).schedule(() => { cancelTimer = null; request(); }, NOTIFICATION_POLL_INTERVAL_MS);
    }
    function kick() { void Promise.resolve().then(() => { if (!running && !busy()) void run(); }); }
    function request(forceList = false) {
      if (!eligible()) return;
      cancel(); pending = true; refreshList ||= forceList;
      kick();
    }
    async function run() {
      if (!eligible() || !pending || running || busy() || !owner) return;
      running = true; pending = false;
      const force = refreshList; refreshList = false;
      const stamp = serial; const target = owner;
      const valid = () => eligible() && stamp === serial && sameOwner(target, deps.owner());
      try {
        const api = deps.repository();
        const p = await api.list({ page: 1, size: 1, status: 'pending' });
        if (!valid()) return;
        const s = await api.list({ page: 1, size: 1, status: 'sent' });
        if (!valid()) return;
        const count = p.total + s.total;
        if (!Number.isSafeInteger(p.total) || p.total < 0 || !Number.isSafeInteger(s.total) || s.total < 0 || !Number.isSafeInteger(count)) throw new Error('Total inválido.');
        const next = JSON.stringify([p.total, p.items[0]?.id ?? null, s.total, s.items[0]?.id ?? null]);
        const changed = fingerprint !== next;
        fingerprint = next;
        const heads = [...p.items, ...s.items];
        const newest = detector.observe(heads);
        const previous = state.banner;
        const stillUnread = previous && heads.some(n => n.id === previous.id) &&
          deps.store.get(previous.id)?.status !== 'read' ? previous : null;
        publish(target, count, newest ?? stillUnread);
        // No interrumpir paginación o marcado. Solo renovar el listado si cambia
        // el conjunto observado o al regresar a primer plano. El contador es independiente.
        if ((force || changed) && bound()) {
          if (busy()) { refreshList = true; pending = true; }
          else await deps.store.refresh(valid);
        }
      } catch (cause) {
        if (!valid()) return;
        // Un total desconocido no equivale a cero. Nunca publicar datos de otra sesión.
        publish(target, null); fingerprint = null;
        const error = classifyNotificationError(cause);
        if (error.kind === 'session' || error.kind === 'forbidden') { detector.reset(); if (bound()) deps.store.clearUnauthorized(error); }
      } finally {
        running = false;
        if (eligible()) {
          if (pending && !busy()) kick();
          else if (!pending) schedule();
        }
      }
    }
    function sync() {
      if (stopped) return;
      const next = deps.owner();
      const nextActive = lifecycle.isActive();
      const changed = !sameOwner(owner, next);
      if (!changed && active === nextActive) return;
      serial++; cancel(); pending = false; refreshList = false;
      owner = next; active = nextActive;
      if (!active) publish(owner, state.count, null);
      if (changed) {
        marking = false; denied = false; fingerprint = null; detector.reset();
        publish(owner, null);
        // El hook de lista no siempre está montado al cerrar sesión.
        if (deps.store.getState().ownerId && !bound()) deps.store.clearOwner();
      }
      if (eligible()) request(true);
    }
    function storeChanged() {
      if (stopped || !bound()) return;
      const s = deps.store.getState();
      const nowMarking = s.marking.length > 0;
      if (nowMarking && !marking) {
        // Una escritura que empieza durante el conteo invalida la respuesta en vuelo.
        serial++; cancel(); if (eligible()) pending = true;
      }
      const finished = marking && !nowMarking;
      marking = nowMarking;
      if (state.banner && (s.marking.includes(state.banner.id) || deps.store.get(state.banner.id)?.status === 'read'))
        publish(owner, state.count, null);
      const nowDenied = s.error?.kind === 'session' || s.error?.kind === 'forbidden' || s.markError?.kind === 'session' || s.markError?.kind === 'forbidden';
      if (nowDenied && !denied) {
        serial++; publish(owner, null); fingerprint = null; detector.reset();
      }
      denied = nowDenied;
      if (finished) request();
      else if (pending && !running && !busy()) kick();
    }
    const unsubOwner = deps.subscribeOwner(sync);
    const unsubLife = lifecycle.subscribe(sync);
    const unsubStore = deps.store.subscribe(storeChanged);
    // Una remontada de la raíz tampoco puede conservar datos de una cuenta anterior.
    const existing = deps.store.getState().ownerId;
    const initialOwner = deps.owner();
    if (existing && (!initialOwner || !deps.store.isOwner(initialOwner.id, initialOwner.revision))) deps.store.clearOwner();
    sync();
    requestCurrent = () => request();
    const stop = () => {
      if (stopped) return;
      stopped = true; serial++; cancel(); pending = false;
      unsubOwner(); unsubLife(); unsubStore(); publish(null, null);
      if (stopCurrent === stop) { stopCurrent = null; requestCurrent = null; }
    };
    stopCurrent = stop;
    return stop;
  }
  return { start,
    signal() { requestCurrent?.(); },
    dismiss(id: string, ownerId: string, revision: number) {
      if (state.banner?.id === id && sameOwner(state.owner, { id: ownerId, revision })) publish(state.owner, state.count, null);
    },
    async openBanner(id: string, ownerId: string, revision: number): Promise<boolean> {
      const target = { id: ownerId, revision };
      const item = state.banner;
      const valid = () => sameOwner(state.owner, target) && sameOwner(deps.owner(), target) && state.banner?.id === id;
      if (!item || !valid()) return false;
      try {
        await deps.store.setOwner(ownerId, deps.repository(), revision);
        if (!valid() || !deps.store.rememberObserved(ownerId, revision, item)) return false;
        publish(target, state.count, null);
        return true;
      } catch { return false; }
    },
    snapshot: () => state, subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; } };
}

export const notificationPolling = createNotificationPolling({
  owner: currentOwner, subscribeOwner: authSession.subscribe,
  repository: notificationsRepository, store: notificationsStore,
});
