import { createContext, useContext, useMemo, useSyncExternalStore, type PropsWithChildren } from 'react';
import { useAppState } from '@/src/core/presentation/session/use-app-state';
import { appState } from '@/src/core/application/session/app-state';
import { scopeAlertsService } from '../../application/use-cases/patient-alerts';
import { authSession } from '@/src/core/application/session/auth-session';
import type { AlertsService } from '../../domain/alert';
import { usePatientAlerts } from './use-patient-alerts';

const PatientAlertsContext = createContext<ReturnType<typeof usePatientAlerts> | null>(null);

/** Un controlador por sesión y paciente, compartido por la pestaña y su contador. */
export function PatientAlertsProvider({ service, children }: PropsWithChildren<{ service: AlertsService }>) {
  const { user, selectedPatient, sessionMode, permissions } = useAppState();
  const generation = useSyncExternalStore(authSession.subscribe, authSession.generation, authSession.generation);
  const patientId = sessionMode === 'backend' && user && permissions.alerts ? selectedPatient?.id ?? null : null;
  const scope = JSON.stringify([generation, user?.id, patientId, permissions.alerts]);
  const userId = user?.id;
  const scopedService = useMemo(() => scopeAlertsService(service, requestedId => {
    const live = appState.snapshot();
    return authSession.generation() === generation && live.sessionMode === 'backend' &&
      Boolean(userId) && live.user?.id === userId && live.permissions.alerts &&
      requestedId === patientId && live.selectedPatient?.id === requestedId;
  }), [service, generation, userId, patientId]);
  const value = usePatientAlerts(scopedService, scope, patientId);
  return <PatientAlertsContext.Provider value={value}>{children}</PatientAlertsContext.Provider>;
}

export function useSharedPatientAlerts() {
  const value = useContext(PatientAlertsContext);
  if (!value) throw new Error('PatientAlertsProvider no está configurado.');
  return value;
}
