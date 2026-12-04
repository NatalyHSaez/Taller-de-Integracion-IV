import type {
  ConsultationPage,
  CreateConsultationRequest,
  MedicalConsultation,
  MedicalProfessional,
  PatientTreatment,
  SavePrescriptionsRequest,
  UpdateConsultationRequest,
} from '../../domain/consultation';
import type { ClinicalDocument } from '../../domain/clinical-document';

export type ConsultationAttachment = { uri: string; name: string; mimeType?: string | null };

export type MedicalCareGateway = {
  getConsultations(patientId: string, page: number, size: number): Promise<ConsultationPage>;
  getConsultationDetail(consultationId: string): Promise<MedicalConsultation>;
  getPatientTreatment(patientId: string): Promise<PatientTreatment>;
  createConsultation(body: CreateConsultationRequest): Promise<MedicalConsultation>;
  updateConsultation(consultationId: string, body: UpdateConsultationRequest): Promise<MedicalConsultation>;
  savePrescriptions(consultationId: string, body: SavePrescriptionsRequest): Promise<MedicalConsultation>;
  finalizeConsultation(consultationId: string): Promise<MedicalConsultation>;
  getDoctors(patientId: string): Promise<MedicalProfessional[]>;
  listConsultationDocuments(consultationId: string): Promise<ClinicalDocument[]>;
  uploadConsultationDocument(
    consultationId: string,
    file: ConsultationAttachment,
    onProgress?: (fraction: number) => void,
  ): Promise<ClinicalDocument>;
};

let gateway: MedicalCareGateway | undefined;

export function configureMedicalCare(value: MedicalCareGateway): void {
  gateway = value;
}
export function medicalCareGateway(): MedicalCareGateway {
  if (!gateway) throw new Error('El módulo de atención médica no está configurado.');
  return gateway;
}

