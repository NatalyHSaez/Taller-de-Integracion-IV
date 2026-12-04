import type {
  Consultation,
  ConsultationDocument,
  ConsultationStatus,
  Prescription,
} from '../../domain/consultation';

/** Archivo elegido en el dispositivo para adjuntarlo a una consulta. */
export type ConsultationAttachment = { uri: string; name: string; mimeType?: string | null };

/**
 * Consultas domiciliarias (microservicio clínico, vía API Gateway).
 * La composición conecta el adaptador real (infrastructure/api/consultations-api.ts).
 */
export interface ConsultationsGateway {
  createConsultation(input: { patientId: string; reason: string }): Promise<Consultation>;
  getConsultation(consultationId: string): Promise<Consultation>;
  updateClinicalRecord(
    consultationId: string,
    input: { clinicalImpression: string; diagnosis: string; instructions: string },
  ): Promise<Consultation>;
  savePrescriptions(consultationId: string, prescriptions: readonly Prescription[]): Promise<Consultation>;
  uploadConsultationDocument(
    consultationId: string,
    file: ConsultationAttachment,
    onProgress?: (fraction: number) => void,
    title?: string,
  ): Promise<ConsultationDocument>;
  listConsultationDocuments(consultationId: string): Promise<ConsultationDocument[]>;
  finalizeConsultation(consultationId: string): Promise<Consultation>;
  listPatientConsultations(patientId: string, status?: ConsultationStatus): Promise<Consultation[]>;
}

let gateway: ConsultationsGateway | undefined;

export function configureConsultations(value: ConsultationsGateway): void {
  gateway = value;
}

export function consultationsGateway(): ConsultationsGateway {
  if (!gateway) throw new Error('El módulo de consultas no está configurado.');
  return gateway;
}
