import * as FileSystem from 'expo-file-system/legacy';

import { API_V1_URL } from '../../../../core/infrastructure/config/api-config';
import { ApiError } from '../../../../core/domain/errors';
import { apiClient } from '../../../../core/infrastructure/http/api-client';
import { getAccessToken } from '../../../../core/infrastructure/storage/token-storage';
import type { PatientDocumentResponse } from '../dto/document';
import type { ClinicalDocument } from '../../domain/clinical-document';
import { isDocumentMimeType } from '../../domain/clinical-document';
import type {
  ConsultationPage,
  CreateConsultationRequest,
  MedicalConsultation,
  PatientTreatment,
  Prescription,
  SavePrescriptionsRequest,
  UpdateConsultationRequest,
} from '../../domain/consultation';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
}

function invalidResponse(message: string): ApiError {
  return new ApiError({ code: 'INVALID_API_RESPONSE', status: 502, message });
}

export function parsePrescription(raw: unknown): Prescription {
  if (!isRecord(raw) ||
      !isNonEmptyString(raw.id) ||
      !isNonEmptyString(raw.consultationId) ||
      !isNonEmptyString(raw.medicationName) ||
      !isNonEmptyString(raw.dose) ||
      !isNonEmptyString(raw.frequency) ||
      !isNullableString(raw.duration) ||
      !(raw.durationDays === null || (Number.isSafeInteger(raw.durationDays) && Number(raw.durationDays) > 0)) ||
      !isNullableString(raw.instructions) ||
      !isIsoDate(raw.createdAt)) {
    throw invalidResponse('El servidor devolvió una prescripción inválida.');
  }
  return raw as Prescription;
}

export function parseConsultation(raw: unknown): MedicalConsultation {
  if (!isRecord(raw) ||
      !isNonEmptyString(raw.id) ||
      !isNonEmptyString(raw.patientId) ||
      !isNonEmptyString(raw.doctorId) ||
      !isIsoDate(raw.occurredAt) ||
      !isNonEmptyString(raw.reason) ||
      !isNullableString(raw.clinicalImpression) ||
      !isNullableString(raw.observations) ||
      !isNullableString(raw.indications) ||
      (raw.status !== 'DRAFT' && raw.status !== 'FINALIZED') ||
      !Array.isArray(raw.prescriptions) ||
      !isIsoDate(raw.createdAt) ||
      !isIsoDate(raw.updatedAt) ||
      !(raw.finalizedAt === null || isIsoDate(raw.finalizedAt))) {
    throw invalidResponse('El servidor devolvió una atención médica inválida.');
  }
  const prescriptions = raw.prescriptions.map(parsePrescription);
  if (prescriptions.some((item) => item.consultationId !== raw.id)) {
    throw invalidResponse('El servidor relacionó una prescripción con otra atención.');
  }
  return { ...raw, prescriptions } as MedicalConsultation;
}

export function parseConsultationPage(raw: unknown, expectedPage: number, expectedSize: number): ConsultationPage {
  if (!isRecord(raw) ||
      !Number.isSafeInteger(raw.total) || Number(raw.total) < 0 ||
      raw.page !== expectedPage ||
      raw.size !== expectedSize ||
      !Array.isArray(raw.items)) {
    throw invalidResponse('El servidor devolvió una página de atenciones inválida.');
  }
  const items = raw.items.map(parseConsultation);
  const ids = new Set(items.map((item) => item.id));
  if (ids.size !== items.length || items.length > expectedSize || items.length > Number(raw.total)) {
    throw invalidResponse('El servidor devolvió una página de atenciones inconsistente.');
  }
  return { total: Number(raw.total), page: expectedPage, size: expectedSize, items };
}

export function parsePatientTreatment(raw: unknown): PatientTreatment {
  if (!isRecord(raw) ||
      !isNonEmptyString(raw.patientId) ||
      !Array.isArray(raw.activePrescriptions) ||
      !Array.isArray(raw.latestIndications)) {
    throw invalidResponse('El servidor devolvió un tratamiento inválido.');
  }

  const activePrescriptions = raw.activePrescriptions.map((item) => {
    if (!isRecord(item) ||
        !isNonEmptyString(item.id) ||
        !isNonEmptyString(item.consultationId) ||
        !isNonEmptyString(item.doctorId) ||
        !isNonEmptyString(item.medicationName) ||
        !isNonEmptyString(item.dose) ||
        !isNonEmptyString(item.frequency) ||
        !isNullableString(item.duration) ||
        !(item.durationDays === null || (Number.isSafeInteger(item.durationDays) && Number(item.durationDays) > 0)) ||
        !isNullableString(item.instructions) ||
        !isIsoDate(item.prescribedAt) ||
        !(item.expiresAt === null || isIsoDate(item.expiresAt))) {
      throw invalidResponse('El servidor devolvió una prescripción activa inválida.');
    }
    return item;
  });

  const latestIndications = raw.latestIndications.map((item) => {
    if (!isRecord(item) ||
        !isNonEmptyString(item.consultationId) ||
        !isNonEmptyString(item.doctorId) ||
        !isNonEmptyString(item.indications) ||
        !isIsoDate(item.finalizedAt)) {
      throw invalidResponse('El servidor devolvió una indicación clínica inválida.');
    }
    return item;
  });

  const prescriptionIds = new Set(activePrescriptions.map((item) => item.id));
  if (prescriptionIds.size !== activePrescriptions.length) {
    throw invalidResponse('El servidor devolvió prescripciones activas duplicadas.');
  }
  return { patientId: raw.patientId, activePrescriptions, latestIndications } as PatientTreatment;
}

export const medicalCareApi = {
  async getConsultations(patientId: string, page: number, size: number): Promise<ConsultationPage> {
    const raw = await apiClient.get<unknown>(
      `/patients/${encodeURIComponent(patientId)}/consultations`,
      { query: { page, size } },
    );
    return parseConsultationPage(raw, page, size);
  },

  async getConsultationDetail(consultationId: string): Promise<MedicalConsultation> {
    const raw = await apiClient.get<unknown>(`/consultations/${encodeURIComponent(consultationId)}`);
    return parseConsultation(raw);
  },

  async getPatientTreatment(patientId: string): Promise<PatientTreatment> {
    const raw = await apiClient.get<unknown>(`/patients/${encodeURIComponent(patientId)}/treatment`);
    const treatment = parsePatientTreatment(raw);
    if (treatment.patientId !== patientId) {
      throw invalidResponse('El servidor devolvió el tratamiento de otro paciente.');
    }
    return treatment;
  },

  async createConsultation(body: CreateConsultationRequest): Promise<MedicalConsultation> {
    const raw = await apiClient.post<unknown>('/consultations', body);
    return parseConsultation(raw);
  },

  async updateConsultation(
    consultationId: string,
    body: UpdateConsultationRequest,
  ): Promise<MedicalConsultation> {
    const raw = await apiClient.put<unknown>(
      `/consultations/${encodeURIComponent(consultationId)}`,
      body,
    );
    return parseConsultation(raw);
  },

  async savePrescriptions(
    consultationId: string,
    body: SavePrescriptionsRequest,
  ): Promise<MedicalConsultation> {
    const raw = await apiClient.post<unknown>(
      `/consultations/${encodeURIComponent(consultationId)}/prescriptions`,
      body,
    );
    return parseConsultation(raw);
  },

  async finalizeConsultation(consultationId: string): Promise<MedicalConsultation> {
    const raw = await apiClient.post<unknown>(
      `/consultations/${encodeURIComponent(consultationId)}/finalize`,
    );
    return parseConsultation(raw);
  },

  async listConsultationDocuments(consultationId: string): Promise<ClinicalDocument[]> {
    const response = await apiClient.get<PatientDocumentResponse[]>(
      `/consultations/${encodeURIComponent(consultationId)}/documents`,
    );
    return (response ?? []).map(toDocument);
  },

  async uploadConsultationDocument(
    consultationId: string,
    file: { uri: string; name: string; mimeType?: string | null },
    onProgress?: (fraction: number) => void,
  ): Promise<ClinicalDocument> {
    const token = await getAccessToken();
    if (!token) throw new ApiError({ code: 'UNAUTHORIZED', status: 401, message: 'No autenticado.' });

    const type = file.mimeType ?? 'application/octet-stream';
    const task = FileSystem.createUploadTask(
      `${API_V1_URL}/consultations/${encodeURIComponent(consultationId)}/documents`,
      file.uri,
      {
        uploadType: FileSystem.FileSystemUploadType.MULTIPART,
        fieldName: 'file',
        mimeType: type,
        parameters: {},
        headers: { Authorization: `Bearer ${token}` },
      },
      (data) => {
        if (data.totalByteSent > 0 && data.totalBytesExpectedToSend > 0) {
          onProgress?.(data.totalByteSent / data.totalBytesExpectedToSend);
        }
      },
    );

    const result = await task.uploadAsync();
    if (!result || result.status < 200 || result.status >= 300) {
      throw new ApiError({
        code: 'UPLOAD_FAILED',
        status: result?.status ?? 500,
        message: 'No se pudo subir el documento.',
      });
    }
    return toDocument(JSON.parse(result.body) as PatientDocumentResponse);
  },
};

function toDocument(raw: PatientDocumentResponse): ClinicalDocument {
  return {
    id: raw.id,
    fileName: raw.originalFilename,
    mimeType: isDocumentMimeType(raw.mimeType) ? raw.mimeType : 'application/pdf',
    sizeBytes: raw.sizeBytes,
    createdAt: raw.createdAt,
    url: raw.downloadUrl,
  };
}
