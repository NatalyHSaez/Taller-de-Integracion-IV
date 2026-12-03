import { appState } from '@/src/core/application/session/app-state';
import { authSession } from '@/src/core/application/session/auth-session';
import { ApiError } from '@/src/core/domain/errors';
import { authService } from './auth-service';

/** Una operación médica no puede sobrevivir a una sesión, rol o paciente distinto. */
export function doctorAlertScope(patientId: string) {
  const generation = authSession.generation();
  const userId = authSession.user()?.id;
  const check = () => {
    const s = appState.snapshot();
    if (!userId || !patientId || authSession.generation() !== generation || s.sessionMode !== 'backend' ||
        s.user?.id !== userId || s.user.role !== 'doctor' || s.selectedPatient?.id !== patientId ||
        !s.permissions.profile || !s.permissions.alerts || !s.permissions.read) {
      throw new ApiError({ code: 'FORBIDDEN', status: 403, message: 'No tienes acceso médico vigente a las alertas y lecturas de este paciente.' });
    }
  };
  return { check, async verify() {
    check(); await authService.me(); check(); await appState.loadRealPatients(); check();
  } };
}
