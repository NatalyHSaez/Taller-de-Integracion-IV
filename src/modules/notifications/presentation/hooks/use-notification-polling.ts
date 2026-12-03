import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { authSession } from '@/src/core/application/session/auth-session';
import { notificationPolling } from '../../application/use-cases/notification-polling';

/** Se monta una sola vez en la raíz. No hay tareas en segundo plano. */
export function useNotificationPolling(): void {
  useEffect(() => notificationPolling.start({
    isActive: () => Platform.OS === 'web' && typeof document !== 'undefined'
      ? document.visibilityState === 'visible' : AppState.currentState === 'active',
    subscribe(listener) {
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', listener);
        return () => document.removeEventListener('visibilitychange', listener);
      }
      const sub = AppState.addEventListener('change', listener);
      return () => sub.remove();
    },
  }), []);
}

export function useUnreadNotificationCount(): number | null {
  const session = useSyncExternalStore(authSession.subscribe, authSession.snapshot, authSession.snapshot);
  const revision = useSyncExternalStore(authSession.subscribe, authSession.generation, authSession.generation);
  const state = useSyncExternalStore(notificationPolling.subscribe, notificationPolling.snapshot, notificationPolling.snapshot);
  return session.mode === 'backend' && session.tokens?.accessToken && session.user?.id === state.owner?.id &&
    revision === state.owner?.revision ? state.count : null;
}
