/**
 * Documentos clínicos (a través del API Gateway, que enruta /api/v1/documents a Atención):
 *   GET /patients/{patientId}/documents   lista completa, sin paginar, más reciente primero
 *   GET /documents/{documentId}/download  contenido del archivo (queda en Auditoría)
 *
 * La paginación se hace en la app: el backend no recibe page/size. Cuando el backend pagine,
 * solo cambia este archivo.
 */
import { apiClient } from '@/src/core/infrastructure/http/api-client';
import type { PatientDocumentResponse } from '@/src/core/infrastructure/http/dto';

import { pageOf, type ClinicalDocument } from '../domain/clinical-document';

export type DocumentsPage = {
  total: number;
  /** Página desde 1. */
  page: number;
  size: number;
  items: ClinicalDocument[];
};

export function toClinicalDocument(response: PatientDocumentResponse): ClinicalDocument {
  return {
    id: response.id,
    fileName: response.originalFilename,
    mimeType: response.mimeType,
    sizeBytes: response.sizeBytes,
    createdAt: response.createdAt,
  };
}

export async function getDocuments(patientId: string, page = 1, size = 20): Promise<DocumentsPage> {
  const response = await apiClient.get<PatientDocumentResponse[]>(
    `/patients/${encodeURIComponent(patientId)}/documents`,
  );
  return {
    total: response.length,
    page,
    size,
    items: pageOf(response, page, size).map(toClinicalDocument),
  };
}

/** Bytes del archivo. El backend exige sesión y el médico/paciente con acceso. */
export async function downloadDocument(documentId: string): Promise<ArrayBuffer> {
  return apiClient.get<ArrayBuffer>(`/documents/${encodeURIComponent(documentId)}/download`, {
    responseType: 'binary',
    headers: { Accept: '*/*' },
  });
}
