/** Identificador y fecha ISO 8601 tal como los envía el backend. */
type UUID = string;
type ISODateTime = string;

/** Tipos que acepta el backend (decididos por la firma del archivo, no por la extensión). */
export type PatientDocumentMimeType = 'application/pdf' | 'image/jpeg' | 'image/png';

/**
 * Elemento de GET /api/v1/patients/{patientId}/documents (API Gateway → Atención).
 * Forma según services/clinico/atencion/schemas.py (DocumentOut, camelCase).
 * La respuesta es una lista completa, sin paginar, del más nuevo al más antiguo.
 */
export type PatientDocumentResponse = {
  id: UUID;
  consultationId: UUID;
  patientId: UUID;
  doctorId: UUID;
  originalFilename: string;
  mimeType: PatientDocumentMimeType;
  sizeBytes: number;
  sha256: string;
  createdAt: ISODateTime;
  downloadUrl: string;
};
