export type ConsultationStatus = 'DRAFT' | 'FINALIZED';

export type Prescription = {
  id: string;
  consultationId: string;
  medicationName: string;
  dose: string;
  frequency: string;
  duration: string | null;
  durationDays: number | null;
  instructions: string | null;
  createdAt: string;
};

export type MedicalConsultation = {
  id: string;
  patientId: string;
  doctorId: string;
  occurredAt: string;
  reason: string;
  clinicalImpression: string | null;
  observations: string | null;
  indications: string | null;
  status: ConsultationStatus;
  prescriptions: Prescription[];
  createdAt: string;
  updatedAt: string;
  finalizedAt: string | null;
};

export type ConsultationPage = {
  total: number;
  page: number;
  size: number;
  items: MedicalConsultation[];
};

export type MedicalProfessional = {
  id: string;
  fullName: string;
};

