import type { GlobalAppState } from '@/src/core/application/session/app-state';
import type { AppNotification } from '../../domain/notification';

/** El contrato actual solo tiene patientId. No deducir alertId ni readingId del texto. */
export function notificationAlertDestination(item: AppNotification, state: GlobalAppState): '/(tabs)/alertas' | '/alertas-medicas' | null {
  if (item.type !== 'ALERT' || !item.patientId || state.sessionMode !== 'backend' || !state.user ||
      state.selectedPatient?.id !== item.patientId || !state.permissions.alerts) return null;
  if (state.user.role === 'doctor') return state.permissions.profile && state.permissions.read ? '/alertas-medicas' : null;
  return state.user.role === 'patient' || state.user.role === 'caregiver' ? '/(tabs)/alertas' : null;
}
