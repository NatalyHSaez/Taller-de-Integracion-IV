import type { ISODateTime, UUID } from './common';
import type { PatientDocumentResponse } from './document';

export type ConsultationStatus = 'DRAFT' | 'FINALIZED';

export type PrescriptionResponse = {
  prescriptionId: UUID;
  consultationId: UUID;
  medicationName: string;
  dose: string;
  frequency: string;
  duration: string | null;
  instructions: string | null;
  createdAt: ISODateTime;
};

/** Documento adjunto, con la misma forma que devuelve el backend (ver document.ts). */
export type ClinicalDocumentResponse = PatientDocumentResponse;

export type ConsultationAddendumResponse = {
  addendumId: UUID;
  consultationId: UUID;
  doctorId: UUID;
  content: string;
  createdAt: ISODateTime;
};

export type MedicalConsultationResponse = {
  consultationId: UUID;
  patientId: UUID;
  doctorId: UUID;
  occurredAt: ISODateTime;
  reason: string;
  clinicalImpression: string | null;
  observations: string | null;
  indications: string | null;
  status: ConsultationStatus;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  finalizedAt: ISODateTime | null;
  prescriptions?: PrescriptionResponse[];
  documents?: ClinicalDocumentResponse[];
  addenda?: ConsultationAddendumResponse[];
};
