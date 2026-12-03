/** Contrato de atención publicado por el Gateway (camelCase). */
export type Prescription = { id: string; consultationId: string; medicationName: string; dose: string; frequency: string; duration: string | null; durationDays: number | null; instructions: string | null };
export type Consultation = { id: string; patientId: string; doctorId: string; occurredAt: string; reason: string; clinicalImpression: string | null; observations: string | null; indications: string | null; status: 'DRAFT' | 'FINALIZED'; prescriptions: Prescription[]; finalizedAt: string | null };
export type ConsultationPage = { total: number; page: number; size: number; items: Consultation[] };
export type ActivePrescription = Prescription & { doctorId: string; prescribedAt: string; expiresAt: string | null };
export type Indication = { consultationId: string; doctorId: string; indications: string; finalizedAt: string };
export type Treatment = { patientId: string; activePrescriptions: ActivePrescription[]; latestIndications: Indication[] };
export type DocumentMime = 'application/pdf' | 'image/jpeg' | 'image/png';
export type ClinicalAttachment = { id: string; patientId: string; consultationId: string; doctorId: string; originalFilename: string; mimeType: DocumentMime; sizeBytes: number; createdAt: string; sha256: string };
export type DocumentBytes = { bytes: ArrayBuffer; mimeType: string };
