import type { PropsWithChildren } from 'react';
import { backendAlertsService } from '@/src/modules/evaluation/infrastructure/api/alerts-api';
import { PatientAlertsProvider } from '@/src/modules/evaluation/presentation/hooks/patient-alerts-context';

export function ConfiguredPatientAlertsProvider({ children }: PropsWithChildren) {
  return <PatientAlertsProvider service={backendAlertsService}>{children}</PatientAlertsProvider>;
}
