/**
 * Consulta médica domiciliaria (microservicio de Atención).
 *
 * Reglas de negocio puras, sin HTTP ni React:
 * - Solo el médico que creó la consulta puede modificarla (borrador o finalizada).
 * - El paciente solo puede ver consultas finalizadas.
 * - Una consulta no se finaliza sin al menos una impresión clínica.
 * - Los adjuntos son PDF, JPG o PNG de hasta 10 MB (lo mismo que acepta el backend, que además
 *   verifica el contenido real del archivo).
 */

export type ConsultationStatus = 'DRAFT' | 'FINALIZED';

export type ConsultationActorRole = 'DOCTOR' | 'PATIENT' | 'CAREGIVER';

export type ConsultationActor = {
  userId: string;
  role: ConsultationActorRole;
};

export type Prescription = {
  id?: string;
  medication: string;
  dose: string;
  frequency: string;
  duration: string;
};

export type AttachmentMimeType = 'application/pdf' | 'image/jpeg' | 'image/png';

/** Adjunto de una consulta, con la forma de DocumentOut del backend (camelCase en la app). */
export type ConsultationDocument = {
  id: string;
  fileName: string;
  mimeType: AttachmentMimeType;
  sizeBytes: number;
  createdAt: string;
};

export type Consultation = {
  id: string;
  patientId: string;
  doctorId: string;
  status: ConsultationStatus;
  reason: string;
  clinicalImpression: string;
  diagnosis: string;
  instructions: string;
  prescriptions: Prescription[];
  documents: ConsultationDocument[];
  createdAt: string;
  finalizedAt: string | null;
};

export const PDF_MIME_TYPE = 'application/pdf';

/** Tamaño máximo de un adjunto (el backend responde 413 si se supera). */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

const ATTACHMENT_MIME_TYPES: readonly AttachmentMimeType[] = ['application/pdf', 'image/jpeg', 'image/png'];

const EXTENSION_MIME_TYPES: Record<string, AttachmentMimeType> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

export type ValidationResult = { valid: true } | { valid: false; message: string };

const OK: ValidationResult = { valid: true };

const fail = (message: string): ValidationResult => ({ valid: false, message });

/**
 * Tipo MIME de un adjunto según su extensión, o null si no es PDF, JPG ni PNG.
 * Si el tipo declarado es uno de los admitidos, debe coincidir con la extensión.
 */
export function attachmentMimeType(file: { name: string; mimeType?: string | null }): AttachmentMimeType | null {
  const extension = /\.([a-z0-9]+)$/i.exec(file.name.trim())?.[1]?.toLowerCase();
  const declared = file.mimeType?.toLowerCase();
  if (!extension && declared && (ATTACHMENT_MIME_TYPES as readonly string[]).includes(declared)) {
    // Fotos de cámara o galería que llegan sin extensión: manda el tipo declarado.
    return declared as AttachmentMimeType;
  }
  const fromExtension = extension ? (EXTENSION_MIME_TYPES[extension] ?? null) : null;
  if (!fromExtension) return null;
  if (declared && (ATTACHMENT_MIME_TYPES as readonly string[]).includes(declared) && declared !== fromExtension) {
    return null;
  }
  return fromExtension;
}

export function isAcceptedAttachment(file: { name: string; mimeType?: string | null }): boolean {
  return attachmentMimeType(file) !== null;
}

/** Tipo (PDF, JPG o PNG) y, si se conoce, tamaño máximo de 10 MB. */
export function validateAttachmentFile(file: {
  name: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
}): ValidationResult {
  if (!isAcceptedAttachment(file)) return fail('Solo se permiten archivos PDF, JPG o PNG.');
  if (file.sizeBytes === 0) return fail('El archivo está vacío.');
  if (file.sizeBytes && file.sizeBytes > MAX_ATTACHMENT_BYTES) {
    return fail('Archivo demasiado grande: el máximo es 10 MB.');
  }
  return OK;
}

/** Título del documento: obligatorio, de 3 a 120 caracteres. */
export function validateDocumentTitle(title: string): ValidationResult {
  const clean = title.trim();
  if (!clean) return fail('Escribe un título para el documento.');
  if (clean.length < 3) return fail('El título debe tener al menos 3 caracteres.');
  if (clean.length > 120) return fail('El título no puede superar 120 caracteres.');
  return OK;
}

/** Solo el médico tratante puede modificar la consulta, esté en borrador o finalizada. */
export function canModifyConsultation(consultation: Pick<Consultation, 'doctorId'>, actor: ConsultationActor): boolean {
  return actor.role === 'DOCTOR' && actor.userId === consultation.doctorId;
}

/**
 * El médico tratante ve todas sus consultas. El paciente solo ve las finalizadas.
 * Un cuidador no tiene acceso a la atención médica.
 */
export function canViewConsultation(
  consultation: Pick<Consultation, 'doctorId' | 'patientId' | 'status'>,
  actor: ConsultationActor,
): boolean {
  if (actor.role === 'DOCTOR') return actor.userId === consultation.doctorId;
  if (actor.role === 'PATIENT') return actor.userId === consultation.patientId && consultation.status === 'FINALIZED';
  return false;
}

export function validateReason(reason: string): ValidationResult {
  const clean = reason.trim();
  if (!clean) return fail('Registra el motivo de la consulta.');
  // Mismo mínimo que exige el backend (ConsultationCreateIn.reason).
  return clean.length >= 3 ? OK : fail('El motivo debe tener al menos 3 caracteres.');
}

export function validateClinicalImpression(impression: string): ValidationResult {
  return impression.trim() ? OK : fail('Registra al menos una impresión clínica para finalizar la consulta.');
}

export function validatePrescription(prescription: Prescription): ValidationResult {
  if (!prescription.medication.trim()) return fail('Indica el nombre del medicamento.');
  if (!prescription.dose.trim()) return fail('Indica la dosis del medicamento.');
  if (!prescription.frequency.trim()) return fail('Indica la frecuencia del medicamento.');
  if (!prescription.duration.trim()) return fail('Indica la duración del tratamiento.');
  return OK;
}

/** Una consulta puede finalizarse solo con impresión clínica registrada y si no está ya finalizada. */
export function validateFinalization(consultation: Pick<Consultation, 'status' | 'clinicalImpression'>): ValidationResult {
  if (consultation.status === 'FINALIZED') return fail('La consulta ya está finalizada.');
  return validateClinicalImpression(consultation.clinicalImpression);
}

/** Consultas que el paciente puede ver, más recientes primero. */
export function patientVisibleConsultations(consultations: readonly Consultation[], patientId: string): Consultation[] {
  return consultations
    .filter((consultation) => consultation.patientId === patientId && consultation.status === 'FINALIZED')
    .sort((a, b) => timestamp(b.finalizedAt ?? b.createdAt) - timestamp(a.finalizedAt ?? a.createdAt));
}

function timestamp(value: string): number {
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}
