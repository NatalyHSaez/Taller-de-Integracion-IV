import { normalizeApiError } from '../../../../core/domain/errors';
import type {
  CreateConsultationRequest,
  MedicalConsultation,
  SavePrescriptionsRequest,
  UpdateConsultationRequest,
} from '../../domain/consultation';
import { medicalCareGateway, type MedicalCareGateway } from '../ports/medical-care-port';

export type ConsultationManagementErrorKind =
  | 'session'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'validation'
  | 'network';

export type ConsultationManagementError = {
  kind: ConsultationManagementErrorKind;
  message: string;
};

export type ConsultationManagementAction =
  | 'create'
  | 'update'
  | 'prescriptions'
  | 'finalize';

export type ConsultationManagementState = {
  consultationId: string | null;
  item: MedicalConsultation | null;
  loading: boolean;
  action: ConsultationManagementAction | null;
  error: ConsultationManagementError | null;
  success: string | null;
};

export function describeManagementError(cause: unknown): ConsultationManagementError {
  const error = normalizeApiError(cause);
  if (error.status === 401 || error.code === 'SESSION_CHANGED' || error.code === 'AUTHENTICATION_REQUIRED') {
    return { kind: 'session', message: 'Tu sesión expiró. Inicia sesión nuevamente.' };
  }
  if (error.code === 'DOCTOR_NOT_VERIFIED') {
    return { kind: 'forbidden', message: 'Tu cuenta profesional debe estar verificada para realizar esta acción.' };
  }
  if (error.status === 403 || error.code === 'FORBIDDEN' || error.code === 'PERMISSION_DENIED') {
    return { kind: 'forbidden', message: 'No tienes permiso para esta acción.' };
  }
  if (error.status === 404 || error.code === 'CONSULTATION_NOT_FOUND') {
    return { kind: 'not_found', message: 'Atención no encontrada.' };
  }
  if (error.status === 409 || error.code === 'CONSULTATION_FINALIZED') {
    return { kind: 'conflict', message: 'La atención ya fue finalizada y no se puede modificar.' };
  }
  if (error.status === 422 || error.code === 'VALIDATION_ERROR' || error.code === 'REASON_REQUIRED') {
    return { kind: 'validation', message: 'Revisa los datos ingresados antes de continuar.' };
  }
  return {
    kind: 'network',
    message: error.code === 'INVALID_API_RESPONSE'
      ? 'El servidor devolvió información de la atención que no se pudo validar.'
      : 'No fue posible guardar la atención. Revisa tu conexión e inténtalo nuevamente.',
  };
}

function validateDate(value: string): ConsultationManagementError | null {
  return value.trim() && Number.isFinite(Date.parse(value))
    ? null
    : { kind: 'validation', message: 'Ingresa una fecha y hora válidas.' };
}

function validateReason(value: string): ConsultationManagementError | null {
  return value.trim().length >= 3
    ? null
    : { kind: 'validation', message: 'El motivo debe tener al menos 3 caracteres.' };
}

function validatePrescriptions(body: SavePrescriptionsRequest): ConsultationManagementError | null {
  const invalid = body.prescriptions.some((prescription) =>
    !prescription.medicationName.trim() || !prescription.dose.trim() || !prescription.frequency.trim());
  return invalid
    ? { kind: 'validation', message: 'Completa medicamento, dosis y frecuencia en cada prescripción.' }
    : null;
}

export function createConsultationManagementController(
  gateway: MedicalCareGateway = medicalCareGateway(),
) {
  let generation = 0;
  let actionFlight: Promise<MedicalConsultation | null> | null = null;
  let state: ConsultationManagementState = {
    consultationId: null,
    item: null,
    loading: false,
    action: null,
    error: null,
    success: null,
  };
  const listeners = new Set<() => void>();
  const set = (patch: Partial<ConsultationManagementState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const fail = (error: ConsultationManagementError) => {
    set({ error, success: null });
    return null;
  };

  function runAction(
    action: ConsultationManagementAction,
    operation: () => Promise<MedicalConsultation>,
    success: string,
  ): Promise<MedicalConsultation | null> {
    if (actionFlight) return actionFlight;
    set({ action, error: null, success: null });
    const current = generation;
    const flight: Promise<MedicalConsultation | null> = operation()
      .then((item) => {
        if (current === generation) {
          set({ consultationId: item.id, item, action: null, success });
        }
        return item;
      })
      .catch((cause: unknown) => {
        if (current === generation) set({ action: null, error: describeManagementError(cause) });
        return null;
      })
      .finally(() => {
        if (actionFlight === flight) actionFlight = null;
      });
    actionFlight = flight;
    return flight;
  }

  async function load(consultationId: string): Promise<void> {
    const current = ++generation;
    actionFlight = null;
    set({ consultationId, item: null, loading: true, action: null, error: null, success: null });
    try {
      const item = await gateway.getConsultationDetail(consultationId);
      if (current === generation && state.consultationId === consultationId) {
        set({ item, loading: false });
      }
    } catch (cause) {
      if (current === generation && state.consultationId === consultationId) {
        set({ loading: false, error: describeManagementError(cause) });
      }
    }
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    open(consultationId: string): Promise<void> {
      if (state.consultationId === consultationId && state.item) return Promise.resolve();
      return load(consultationId);
    },
    retry(): Promise<void> {
      return state.consultationId ? load(state.consultationId) : Promise.resolve();
    },
    clearMessage(): void {
      set({ error: null, success: null });
    },
    create(body: CreateConsultationRequest): Promise<MedicalConsultation | null> {
      if (actionFlight) return actionFlight;
      const error = validateReason(body.reason) ?? validateDate(body.occurredAt);
      if (error) return Promise.resolve(fail(error));
      if (!body.patientId.trim()) {
        return Promise.resolve(fail({ kind: 'validation', message: 'Selecciona un paciente antes de continuar.' }));
      }
      return runAction('create', () => gateway.createConsultation({
        ...body,
        reason: body.reason.trim(),
      }), 'Atención creada como borrador.');
    },
    update(body: UpdateConsultationRequest): Promise<MedicalConsultation | null> {
      if (actionFlight) return actionFlight;
      const error = validateReason(body.reason) ?? validateDate(body.occurredAt);
      if (error) return Promise.resolve(fail(error));
      if (!state.consultationId || !state.item) {
        return Promise.resolve(fail({ kind: 'not_found', message: 'Atención no encontrada.' }));
      }
      if (state.item.status === 'FINALIZED') {
        return Promise.resolve(fail({ kind: 'conflict', message: 'La atención ya fue finalizada y no se puede modificar.' }));
      }
      return runAction('update', () => gateway.updateConsultation(state.consultationId!, {
        ...body,
        reason: body.reason.trim(),
      }), 'Datos clínicos guardados.');
    },
    savePrescriptions(body: SavePrescriptionsRequest): Promise<MedicalConsultation | null> {
      if (actionFlight) return actionFlight;
      const error = validatePrescriptions(body);
      if (error) return Promise.resolve(fail(error));
      if (!state.consultationId || !state.item) {
        return Promise.resolve(fail({ kind: 'not_found', message: 'Atención no encontrada.' }));
      }
      if (state.item.status === 'FINALIZED') {
        return Promise.resolve(fail({ kind: 'conflict', message: 'La atención ya fue finalizada y no se puede modificar.' }));
      }
      return runAction('prescriptions', () => gateway.savePrescriptions(state.consultationId!, body),
        'Prescripciones guardadas.');
    },
    finalize(): Promise<MedicalConsultation | null> {
      if (actionFlight) return actionFlight;
      if (!state.consultationId || !state.item) {
        return Promise.resolve(fail({ kind: 'not_found', message: 'Atención no encontrada.' }));
      }
      if (state.item.status === 'FINALIZED') {
        return Promise.resolve(fail({ kind: 'conflict', message: 'La atención ya fue finalizada.' }));
      }
      return runAction('finalize', () => gateway.finalizeConsultation(state.consultationId!),
        'Atención finalizada correctamente.');
    },
  };
}
