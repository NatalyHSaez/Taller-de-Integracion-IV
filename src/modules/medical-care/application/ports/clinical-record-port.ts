import type { DocumentBytes } from '../../domain/clinical-record';
export interface ClinicalRecordRepository {
  consultations(patientId: string, page: number, size: number): Promise<unknown>;
  treatment(patientId: string): Promise<unknown>;
  documents(patientId: string): Promise<unknown>;
  download(documentId: string): Promise<DocumentBytes>;
}
let repository: ClinicalRecordRepository | undefined;
export function configureClinicalRecord(value: ClinicalRecordRepository) { repository = value; }
export function clinicalRecordRepository(): ClinicalRecordRepository {
  if (!repository) throw new Error('La atención médica no está configurada.');
  return repository;
}
