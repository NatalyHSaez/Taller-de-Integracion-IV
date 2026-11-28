import type {
  ConsultationPage,
  MedicalConsultation,
  MedicalProfessional,
} from '../../domain/consultation';

export type MedicalCareGateway = {
  getConsultations(patientId: string, page: number, size: number): Promise<ConsultationPage>;
  getConsultationDetail(consultationId: string): Promise<MedicalConsultation>;
  getDoctors(patientId: string): Promise<MedicalProfessional[]>;
};

let gateway: MedicalCareGateway | undefined;

export function configureMedicalCare(value: MedicalCareGateway): void {
  gateway = value;
}

export function medicalCareGateway(): MedicalCareGateway {
  if (!gateway) throw new Error('El módulo de atención médica no está configurado.');
  return gateway;
}

