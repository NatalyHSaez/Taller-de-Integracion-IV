import { apiClient, fetchWithAuth } from '@/src/core/infrastructure/http/api-client';
import { ApiError } from '@/src/core/domain/errors';
const patient = (id: string) => `/patients/${encodeURIComponent(id)}`;
export const clinicalRecordApi = {
  consultations: (id: string, page: number, size: number) => apiClient.get<unknown>(`${patient(id)}/consultations`, { query: { page, size } }),
  treatment: (id: string) => apiClient.get<unknown>(`${patient(id)}/treatment`),
  documents: (id: string) => apiClient.get<unknown>(`${patient(id)}/documents`),
  async download(id: string) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    try {
      const response = await fetchWithAuth(`/documents/${encodeURIComponent(id)}/download`, { signal: controller.signal, headers: { Accept: 'application/pdf, image/jpeg, image/png' } });
      if (!response.ok) throw new ApiError({ code: 'DOCUMENT_DOWNLOAD_FAILED', status: response.status, message: 'No se pudo descargar el documento autorizado.' });
      const mimeType = response.headers.get('content-type')?.split(';')[0].trim() ?? '';
      if (!['application/pdf','image/jpeg','image/png'].includes(mimeType)) throw new ApiError({ code: 'INVALID_API_RESPONSE', message: 'Tipo de archivo no admitido.' });
      const length = response.headers.get('content-length');
      if (length && Number(length) > 10 * 1024 * 1024) throw new ApiError({ code: 'INVALID_API_RESPONSE', message: 'El documento supera el tamaño permitido.' });
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength > 10 * 1024 * 1024) throw new ApiError({ code: 'INVALID_API_RESPONSE', message: 'El documento supera el tamaño permitido.' });
      return { bytes, mimeType };
    } finally { clearTimeout(timeout); }
  },
};
