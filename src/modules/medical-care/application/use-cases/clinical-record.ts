import { appState } from '@/src/core/application/session/app-state';
import { authSession } from '@/src/core/application/session/auth-session';
import { ApiError } from '@/src/core/domain/errors';
import type { ActivePrescription, ClinicalAttachment, Consultation, ConsultationPage, DocumentMime, Indication, Prescription, Treatment } from '../../domain/clinical-record';
import { getPatient } from '@/src/modules/identity/application/ports/identity-port';
import { isPatientProfileResponse } from '@/src/modules/identity/domain/patient-profile';
import { getPatientMeasurements } from '@/src/modules/monitoring/application/ports/reading-query-port';
import { checkMeasurementSeries, toSeries, rangeFor } from '@/src/modules/monitoring/application/use-cases/measurement-series';
import { clinicalRecordRepository } from '../ports/clinical-record-port';

const invalid = (): never => { throw new ApiError({ code: 'INVALID_API_RESPONSE', message: 'El servidor devolvió información clínica inválida.' }); };
function record(value: unknown): Record<string, unknown> { if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid(); return value as Record<string, unknown>; }
function text(value: unknown): string { if (typeof value !== 'string' || !value.trim()) return invalid(); return value; }
function optionalText(value: unknown): string | null { return value === null ? null : typeof value === 'string' ? value : invalid(); }
function date(value: unknown): string { const v = text(value); if (!Number.isFinite(Date.parse(v))) return invalid(); return v; }
function optionalDate(value: unknown): string | null { return value === null ? null : date(value); }
function integer(value: unknown, min: number): number { if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min) return invalid(); return value; }
function list<T>(value: unknown, parse: (item: unknown) => T): T[] { if (!Array.isArray(value)) return invalid(); return value.map(parse); }
function unique<T>(items: T[], key: (item: T) => string): T[] { if (new Set(items.map(key)).size !== items.length) return invalid(); return items; }
function prescription(raw: unknown): Prescription {
  const r = record(raw);
  return { id: text(r.id), consultationId: text(r.consultationId), medicationName: text(r.medicationName), dose: text(r.dose), frequency: text(r.frequency), duration: optionalText(r.duration), durationDays: r.durationDays === null ? null : integer(r.durationDays, 1), instructions: optionalText(r.instructions) };
}
function consultation(raw: unknown, patientId: string): Consultation {
  const r = record(raw); const id = text(r.id);
  if (r.patientId !== patientId || (r.status !== 'DRAFT' && r.status !== 'FINALIZED')) return invalid();
  const prescriptions = unique(list(r.prescriptions, prescription), p => p.id);
  if (prescriptions.some(p => p.consultationId !== id)) return invalid();
  return { id, patientId, doctorId: text(r.doctorId), occurredAt: date(r.occurredAt), reason: text(r.reason), clinicalImpression: optionalText(r.clinicalImpression), observations: optionalText(r.observations), indications: optionalText(r.indications), status: r.status, prescriptions, finalizedAt: optionalDate(r.finalizedAt) };
}
export function parseConsultations(raw: unknown, patientId: string, page: number, size: number): ConsultationPage {
  const r = record(raw); const total = integer(r.total, 0);
  const items = unique(list(r.items, item => consultation(item, patientId)), item => item.id);
  if (r.page !== page || r.size !== size || items.length > size || items.length > total) return invalid();
  return { page, size, total, items };
}
export function parseTreatment(raw: unknown, patientId: string): Treatment {
  const r = record(raw); if (r.patientId !== patientId) return invalid();
  const activePrescriptions = unique(list(r.activePrescriptions, item => {
    const p = record(item);
    return { ...prescription(p), doctorId: text(p.doctorId), prescribedAt: date(p.prescribedAt), expiresAt: optionalDate(p.expiresAt) } satisfies ActivePrescription;
  }), p => p.id);
  const latestIndications = unique(list(r.latestIndications, item => {
    const p = record(item);
    return { consultationId: text(p.consultationId), doctorId: text(p.doctorId), indications: text(p.indications), finalizedAt: date(p.finalizedAt) } satisfies Indication;
  }), p => p.consultationId);
  return { patientId, activePrescriptions, latestIndications };
}
const MIME = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export function parseDocuments(raw: unknown, patientId: string): ClinicalAttachment[] {
  return unique(list(raw, item => {
    const r = record(item); const mime = text(r.mimeType); const sizeBytes = integer(r.sizeBytes, 1);
    if (r.patientId !== patientId || !MIME.some(x => x === mime) || sizeBytes > 10 * 1024 * 1024) return invalid();
    const sha256 = text(r.sha256); if (!/^[a-f0-9]{64}$/i.test(sha256)) return invalid();
    return { id: text(r.id), patientId, consultationId: text(r.consultationId), doctorId: text(r.doctorId), originalFilename: text(r.originalFilename), mimeType: mime as DocumentMime, sizeBytes, createdAt: date(r.createdAt), sha256 };
  }), item => item.id);
}
/** Captura sesión y paciente; comprueba antes y después de cada operación. */
export function recordScope(patientId: string): () => void {
  const generation = authSession.generation(); const userId = authSession.user()?.id;
  return () => {
    const s = appState.snapshot();
    if (!userId || s.sessionMode !== 'backend' || authSession.generation() !== generation || s.user?.id !== userId || s.user.role !== 'doctor' || !s.permissions.profile || s.selectedPatient?.id !== patientId) {
      throw new ApiError({ code: 'FORBIDDEN', status: 403, message: 'La sesión o el vínculo médico ya no permite acceder a esta ficha.' });
    }
  };
}
export async function listConsultations(patientId: string, page = 1, size = 20): Promise<ConsultationPage> {
  const check = recordScope(patientId); check();
  const raw = await clinicalRecordRepository().consultations(patientId, page, size); check();
  return parseConsultations(raw, patientId, page, size);
}
export async function getTreatment(patientId: string): Promise<Treatment> {
  const check = recordScope(patientId); check(); const raw = await clinicalRecordRepository().treatment(patientId); check(); return parseTreatment(raw, patientId);
}
export async function listClinicalDocuments(patientId: string): Promise<ClinicalAttachment[]> {
  const check = recordScope(patientId); check(); const raw = await clinicalRecordRepository().documents(patientId); check(); return parseDocuments(raw, patientId);
}
export async function downloadClinicalDocument(patientId: string, documentId: string) {
  const check = recordScope(patientId); check();
  // Revalidar el documento contra la lista autorizada; jamás usar downloadUrl arbitraria.
  const document = (await listClinicalDocuments(patientId)).find(d => d.id === documentId); check();
  if (!document) throw new ApiError({ code: 'DOCUMENT_NOT_FOUND', status: 404, message: 'El documento ya no está disponible.' });
  const result = await clinicalRecordRepository().download(document.id); check();
  if (result.mimeType !== document.mimeType || result.bytes.byteLength !== document.sizeBytes) return invalid();
  return { document, bytes: result.bytes };
}

/** Reutiliza los puertos de identidad y seguimiento; no vuelve a definir sus contratos. */
export async function loadClinicalProfile(patientId: string) {
  const check = recordScope(patientId); check(); const profile = await getPatient(patientId); check();
  if (!isPatientProfileResponse(profile) || profile.id !== patientId) return invalid();
  return profile;
}
const SERIES = [{ code: 'SBP', label: 'Presión sistólica' }, { code: 'DBP', label: 'Presión diastólica' }, { code: 'GLUCOSE', label: 'Glucosa' }, { code: 'WEIGHT', label: 'Peso' }, { code: 'HEART_RATE', label: 'Frecuencia cardíaca' }];
export async function loadClinicalSeries(patientId: string, days: number, now = new Date()) {
  const check = recordScope(patientId); check(); const range = rangeFor(days, now);
  const all = await Promise.all(SERIES.map(async ({ code, label }) => {
    const points = checkMeasurementSeries(await getPatientMeasurements(patientId, { parameterCode: code, from: range.from ?? undefined, to: range.to }), code);
    if (new Set(points.map(p => p.unit)).size > 1 || points.some(p => Date.parse(p.measuredAt) > Date.parse(range.to) || (range.from && Date.parse(p.measuredAt) < Date.parse(range.from)))) return invalid();
    return { label, series: toSeries(code, points) };
  }));
  check(); return all;
}
