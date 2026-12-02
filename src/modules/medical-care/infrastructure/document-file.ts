import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

import { ApiError } from '@/src/core/infrastructure/http/errors';
import { getAccessToken } from '@/src/core/infrastructure/storage/token-storage';

import { documentDownloadUrl } from './api/documents-api';

/**
 * Descarga el documento con el token de la sesión (Authorization) a la caché del dispositivo.
 * `onProgress` recibe la fracción descargada (0 a 1). Devuelve la URI local del archivo.
 * El enlace de descarga no es público: sin token el backend responde 401.
 */
export async function fetchDocumentFile(
  documentId: string,
  fileName: string,
  onProgress?: (fraction: number) => void,
): Promise<string> {
  const token = await getAccessToken();
  if (!token) {
    throw new ApiError({ code: 'SESSION_EXPIRED', message: 'Tu sesión expiró. Vuelve a iniciar sesión.', status: 401 });
  }

  const safeName = fileName.replace(/[^\w.-]+/g, '_');
  const target = `${FileSystem.cacheDirectory}${documentId}-${safeName}`;
  await FileSystem.deleteAsync(target, { idempotent: true });

  const download = FileSystem.createDownloadResumable(
    documentDownloadUrl(documentId),
    target,
    { headers: { Authorization: `Bearer ${token}`, Accept: '*/*' } },
    (progress) => {
      if (progress.totalBytesExpectedToWrite > 0) {
        onProgress?.(progress.totalBytesWritten / progress.totalBytesExpectedToWrite);
      }
    },
  );

  const result = await download.downloadAsync();
  if (!result || result.status !== 200) {
    await FileSystem.deleteAsync(target, { idempotent: true });
    throw new ApiError({
      code: result?.status === 403 ? 'FORBIDDEN' : result?.status === 404 ? 'DOCUMENT_NOT_FOUND' : 'DOCUMENT_DOWNLOAD_FAILED',
      message: 'No se pudo descargar el documento.',
      status: result?.status ?? 0,
    });
  }
  return result.uri;
}

/** Abre la hoja de compartir del sistema, desde donde se puede abrir o guardar el archivo. */
export async function shareDocumentFile(uri: string, mimeType: string, title: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Abrir archivos no está disponible en este dispositivo.');
  }
  await Sharing.shareAsync(uri, {
    mimeType,
    UTI: mimeType === 'application/pdf' ? 'com.adobe.pdf' : mimeType === 'image/png' ? 'public.png' : 'public.jpeg',
    dialogTitle: title,
  });
}
