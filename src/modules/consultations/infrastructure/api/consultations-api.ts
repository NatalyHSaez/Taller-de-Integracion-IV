/**
 * Endpoints del microservicio de Atención (a través del API Gateway).
 * Contrato: domicilia/services/clinico/atencion (rutas.py y schemas.py).
 *
 *   POST /consultations                         crea el borrador (patientId, reason)
 *   GET  /consultations/{id}                    detalle con prescripciones
 *   PUT  /consultations/{id}                    clinicalImpression, observations, indications
 *   POST /consultations/{id}/prescriptions      reemplaza el lote de prescripciones
 *   POST /consultations/{id}/documents          adjunta un archivo (multipart, campo "file")
 *   GET  /consultations/{id}/documents          documentos de la consulta
 *   POST /consultations/{id}/finalize           cierra la consulta
 *   GET  /patients/{id}/consultations?status=   consultas del paciente (paginadas)
 *
 * Traducción de nombres (backend → app):
 *   observations → diagnosis (el ticket pide "diagnóstico"; el backend lo guarda en observations)
 *   indications  → instructions
 *   medicationName → medication
 */
import * as FileSystem from 'expo-file-system/legacy';

import { API_V1_URL } from '@/src/core/infrastructure/config/api-config';
import { apiClient } from '@/src/core/infrastructure/http/api-client';
import { ApiError } from '@/src/core/infrastructure/http/errors';
import { getAccessToken } from '@/src/core/infrastructure/storage/token-storage';
import type { PatientDocumentResponse } from '@/src/modules/medical-care/infrastructure/dto/document';
import {
  attachmentMimeType,
  PDF_MIME_TYPE,
  type Consultation,
  type ConsultationDocument,
  type ConsultationStatus,
  type Prescription,
} from '@/src/modules/consultations/domain/consultation';

/** PrescriptionOut del backend. */
type PrescriptionResponse = {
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

/** ConsultationOut del backend. */
type ConsultationResponse = {
  id: string;
  patientId: string;
  doctorId: string;
  occurredAt: string;
  reason: string;
  clinicalImpression: string | null;
  observations: string | null;
  indications: string | null;
  status: ConsultationStatus;
  prescriptions: PrescriptionResponse[];
  createdAt: string;
  updatedAt: string;
  finalizedAt: string | null;
};

type ConsultationPageResponse = {
  total: number;
  page: number;
  size: number;
  items: ConsultationResponse[];
};

const text = (value: string | null | undefined) => value ?? '';

/** Texto vacío → null, para que el backend lo guarde como "sin dato". */
const optional = (value: string) => (value.trim() ? value.trim() : null);

export function toPrescription(item: PrescriptionResponse): Prescription {
  return {
    id: item.id,
    medication: text(item.medicationName),
    dose: text(item.dose),
    frequency: text(item.frequency),
    duration: text(item.duration),
  };
}

export function toConsultationDocument(item: PatientDocumentResponse): ConsultationDocument {
  return {
    id: item.id,
    fileName: item.originalFilename,
    mimeType: item.mimeType,
    sizeBytes: item.sizeBytes,
    createdAt: item.createdAt,
  };
}

export function toConsultation(response: ConsultationResponse): Consultation {
  return {
    id: response.id,
    patientId: response.patientId,
    doctorId: response.doctorId,
    status: response.status,
    reason: text(response.reason),
    clinicalImpression: text(response.clinicalImpression),
    diagnosis: text(response.observations),
    instructions: text(response.indications),
    prescriptions: (response.prescriptions ?? []).map(toPrescription),
    documents: [],
    createdAt: response.occurredAt ?? response.createdAt,
    finalizedAt: response.finalizedAt ?? null,
  };
}

/** Cuerpo de POST /consultations/{id}/prescriptions (PrescriptionsBatchIn). */
export function toPrescriptionsBatch(prescriptions: readonly Prescription[]) {
  return {
    prescriptions: prescriptions.map((item) => ({
      medicationName: item.medication.trim(),
      dose: item.dose.trim(),
      frequency: item.frequency.trim(),
      duration: optional(item.duration),
    })),
  };
}

const path = (consultationId: string, suffix = '') =>
  `/consultations/${encodeURIComponent(consultationId)}${suffix}`;

/** POST /consultations: crea el borrador con paciente y motivo. */
export async function createConsultation(input: { patientId: string; reason: string }): Promise<Consultation> {
  const response = await apiClient.post<ConsultationResponse>('/consultations', {
    patientId: input.patientId,
    reason: input.reason.trim(),
  });
  return toConsultation(response);
}

/** GET /consultations/{id}: detalle (los borradores solo los ve su autor). */
export async function getConsultation(consultationId: string): Promise<Consultation> {
  const response = await apiClient.get<ConsultationResponse>(path(consultationId));
  return toConsultation(response);
}

/** PUT /consultations/{id}: impresión clínica, diagnóstico (observations) e indicaciones. */
export async function updateClinicalRecord(
  consultationId: string,
  input: { clinicalImpression: string; diagnosis: string; instructions: string },
): Promise<Consultation> {
  const response = await apiClient.put<ConsultationResponse>(path(consultationId), {
    clinicalImpression: optional(input.clinicalImpression),
    observations: optional(input.diagnosis),
    indications: optional(input.instructions),
  });
  return toConsultation(response);
}

/**
 * POST /consultations/{id}/prescriptions: el backend reemplaza el lote completo,
 * así que siempre se envía la lista entera (una lista vacía borra las anteriores).
 */
export async function savePrescriptions(
  consultationId: string,
  prescriptions: readonly Prescription[],
): Promise<Consultation> {
  const response = await apiClient.post<ConsultationResponse>(
    path(consultationId, '/prescriptions'),
    toPrescriptionsBatch(prescriptions),
  );
  return toConsultation(response);
}

const UPLOAD_MESSAGES: Record<string, string> = {
  FILE_TOO_LARGE: 'Archivo demasiado grande: el máximo es 10 MB.',
  UNSUPPORTED_FILE_TYPE: 'Solo se permiten archivos PDF, JPG o PNG.',
  EMPTY_FILE: 'El archivo está vacío.',
  DOCTOR_NOT_VERIFIED: 'Tu cuenta de médico aún no está verificada.',
  CONSULTATION_FINALIZED: 'La consulta ya está finalizada: no se pueden agregar documentos.',
  CONSULTATION_NOT_FOUND: 'La consulta no existe o fue eliminada.',
  FORBIDDEN: 'Solo profesionales pueden subir documentos.',
};

/** Traduce la respuesta de error del backend ({ detail, errorCode }) a un mensaje para el usuario. */
export function uploadFailure(status: number, body: string): ApiError {
  let code = '';
  let detail = '';
  try {
    const json = JSON.parse(body) as { detail?: unknown; errorCode?: unknown };
    code = typeof json.errorCode === 'string' ? json.errorCode : '';
    detail = typeof json.detail === 'string' ? json.detail : '';
  } catch {
    // Cuerpo que no es JSON: se usa el mensaje genérico.
  }
  let message: string;
  if (status === 413) message = UPLOAD_MESSAGES.FILE_TOO_LARGE;
  else if (status === 401) message = 'Tu sesión expiró. Vuelve a iniciar sesión.';
  else if (code && UPLOAD_MESSAGES[code]) message = UPLOAD_MESSAGES[code];
  else if (status === 403) message = UPLOAD_MESSAGES.FORBIDDEN;
  else if (status === 415) message = UPLOAD_MESSAGES.UNSUPPORTED_FILE_TYPE;
  else if (status === 422) message = detail ? `Datos no válidos: ${detail}` : 'El archivo no es válido.';
  else message = detail || 'No se pudo subir el documento.';
  return new ApiError({ code: code || 'UPLOAD_FAILED', message, status });
}

/**
 * Nombre con el que se sube el archivo. El backend guarda el nombre original
 * (no tiene campo "título"), así que el título que escribe el médico se usa
 * como nombre, con la extensión del tipo real.
 */
export function uploadFileName(title: string, originalName: string, mimeType: string): string {
  const extension =
    mimeType === 'application/pdf' ? '.pdf' : mimeType === 'image/png' ? '.png' : '.jpg';
  const base = (title.trim() || originalName.replace(/\.[a-z0-9]{2,5}$/i, ''))
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return `${base || 'documento'}${extension}`;
}

/**
 * POST /consultations/{id}/documents: sube el archivo como multipart (campo "file") con el
 * token de la sesión. `onProgress` recibe la fracción enviada (0 a 1). El backend valida el
 * tipo real del contenido (firma), no la extensión. Si `title` viene, el archivo se copia
 * con ese nombre antes de subirlo.
 */
export async function uploadConsultationDocument(
  consultationId: string,
  file: { uri: string; name: string; mimeType?: string | null },
  onProgress?: (fraction: number) => void,
  title?: string,
): Promise<ConsultationDocument> {
  const token = await getAccessToken();
  if (!token) {
    throw new ApiError({ code: 'SESSION_EXPIRED', message: 'Tu sesión expiró. Vuelve a iniciar sesión.', status: 401 });
  }
  if (!API_V1_URL) throw new Error('La URL del API Gateway no está configurada.');

  const type = attachmentMimeType(file) ?? PDF_MIME_TYPE;

  // El nombre que recibe el backend sale de la URI del archivo: se copia con el nombre deseado.
  let uploadUri = file.uri;
  let temporary: string | null = null;
  if (title?.trim() && FileSystem.cacheDirectory) {
    temporary = `${FileSystem.cacheDirectory}upload-${Date.now()}/${uploadFileName(title, file.name, type)}`;
    await FileSystem.makeDirectoryAsync(temporary.slice(0, temporary.lastIndexOf('/')), { intermediates: true });
    await FileSystem.copyAsync({ from: file.uri, to: temporary });
    uploadUri = temporary;
  }

  try {
    const task = FileSystem.createUploadTask(
      `${API_V1_URL}/consultations/${encodeURIComponent(consultationId)}/documents`,
      uploadUri,
      {
        httpMethod: 'POST',
        uploadType: FileSystem.FileSystemUploadType.MULTIPART,
        fieldName: 'file',
        mimeType: type,
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      },
      (progress) => {
        if (progress.totalBytesExpectedToSend > 0) {
          onProgress?.(progress.totalBytesSent / progress.totalBytesExpectedToSend);
        }
      },
    );

    const result = await task.uploadAsync();
    if (!result) throw new ApiError({ code: 'UPLOAD_CANCELLED', message: 'La subida se canceló.', status: 0 });
    if (result.status < 200 || result.status >= 300) throw uploadFailure(result.status, result.body);
    onProgress?.(1);
    return toConsultationDocument(JSON.parse(result.body) as PatientDocumentResponse);
  } finally {
    if (temporary) {
      await FileSystem.deleteAsync(temporary.slice(0, temporary.lastIndexOf('/')), { idempotent: true }).catch(() => {});
    }
  }
}

/** GET /consultations/{id}/documents */
export async function listConsultationDocuments(consultationId: string): Promise<ConsultationDocument[]> {
  const response = await apiClient.get<PatientDocumentResponse[]>(path(consultationId, '/documents'));
  return (response ?? []).map(toConsultationDocument);
}

/** POST /consultations/{id}/finalize */
export async function finalizeConsultation(consultationId: string): Promise<Consultation> {
  const response = await apiClient.post<ConsultationResponse>(path(consultationId, '/finalize'));
  return toConsultation(response);
}

/**
 * GET /patients/{id}/consultations. El backend ya aplica la privacidad: el paciente y el
 * cuidador ven solo finalizadas; el médico, además, sus propios borradores.
 * Pide hasta 100 por página (el máximo del backend).
 */
export async function listPatientConsultations(
  patientId: string,
  status?: ConsultationStatus,
): Promise<Consultation[]> {
  const response = await apiClient.get<ConsultationPageResponse>(
    `/patients/${encodeURIComponent(patientId)}/consultations`,
    { query: { status, page: 1, size: 100 } },
  );
  return (response?.items ?? []).map(toConsultation);
}
