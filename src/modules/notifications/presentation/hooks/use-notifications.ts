import { useEffect, useSyncExternalStore } from 'react';
import { authSession } from '@/src/core/application/session/auth-session';
import { notificationsStore, selectNotificationOwner } from '@/src/modules/notifications/application/use-cases/notifications';

/** Vincula las notificaciones exclusivamente a la sesión autenticada. */
export function useNotifications() {
  const session = useSyncExternalStore(authSession.subscribe, authSession.snapshot, authSession.snapshot);
  const sessionRevision = useSyncExternalStore(authSession.subscribe, authSession.generation, authSession.generation);
  const ownerId = session.mode === 'backend' && session.tokens?.accessToken ? (session.user?.id ?? null) : null;

  useEffect(() => {
    void selectNotificationOwner(ownerId, sessionRevision);
  }, [ownerId, sessionRevision]);

  const state = useSyncExternalStore(
    notificationsStore.subscribe,
    notificationsStore.getState,
    notificationsStore.getState,
  );
  // Derivar del snapshot reactivo; el compilador no debe memorizar una lectura mutable.
  const ownerReady = ownerId !== null && state.ownerId === ownerId && state.ownerRevision === sessionRevision;
  return { state, store: notificationsStore, ownerId, ownerReady, sessionRevision };
}
