/**
 * Asistente de consulta domiciliaria: orden de los pasos y validación de cada uno.
 * No depende de React ni de HTTP; la pantalla decide cuándo llamar al backend.
 */
import {
  validateFinalization,
  validateAttachmentFile,
  validatePrescription,
  validateReason,
  type ConsultationDocument,
  type Prescription,
  type ValidationResult,
} from '../../domain/consultation';

export const WIZARD_STEPS = ['patient', 'clinical', 'prescriptions', 'documents', 'review'] as const;

export type WizardStep = (typeof WIZARD_STEPS)[number];

export const STEP_TITLES: Record<WizardStep, string> = {
  patient: 'Paciente y motivo',
  clinical: 'Registro clínico',
  prescriptions: 'Prescripciones',
  documents: 'Documentos',
  review: 'Revisión y cierre',
};

export type ClinicalRecord = {
  clinicalImpression: string;
  diagnosis: string;
  instructions: string;
};

export type WizardDraft = ClinicalRecord & {
  patientId: string | null;
  reason: string;
  prescriptions: Prescription[];
  documents: ConsultationDocument[];
};

export function createWizardDraft(patientId?: string | null): WizardDraft {
  return {
    patientId: patientId ?? null,
    reason: '',
    clinicalImpression: '',
    diagnosis: '',
    instructions: '',
    prescriptions: [],
    documents: [],
  };
}

/** Valida lo que el paso exige antes de avanzar. Los pasos de documentos y revisión no bloquean el avance. */
export function validateStep(step: WizardStep, draft: WizardDraft): ValidationResult {
  switch (step) {
    case 'patient':
      if (!draft.patientId) return { valid: false, message: 'Selecciona un paciente.' };
      return validateReason(draft.reason);
    case 'clinical':
      // La impresión clínica es obligatoria al finalizar, no para guardar un borrador.
      return { valid: true };
    case 'prescriptions':
      for (const prescription of draft.prescriptions) {
        const result = validatePrescription(prescription);
        if (!result.valid) return result;
      }
      return { valid: true };
    case 'documents':
      return { valid: true };
    case 'review':
      return validateFinalization({ status: 'DRAFT', clinicalImpression: draft.clinicalImpression });
  }
}

export function nextStep(step: WizardStep): WizardStep | null {
  const index = WIZARD_STEPS.indexOf(step);
  return index < WIZARD_STEPS.length - 1 ? WIZARD_STEPS[index + 1] : null;
}

export function previousStep(step: WizardStep): WizardStep | null {
  const index = WIZARD_STEPS.indexOf(step);
  return index > 0 ? WIZARD_STEPS[index - 1] : null;
}

export function stepNumber(step: WizardStep): number {
  return WIZARD_STEPS.indexOf(step) + 1;
}

/** Valida un archivo elegido en el paso de documentos. */
export function validateAttachment(file: {
  name: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
}): ValidationResult {
  return validateAttachmentFile(file);
}
