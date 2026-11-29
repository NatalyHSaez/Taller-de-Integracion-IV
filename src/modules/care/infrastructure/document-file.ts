import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { downloadDocument } from './documents-service';

/**
 * Descarga el documento con la sesión actual y lo guarda en la caché del dispositivo.
 * Devuelve la URI local del archivo.
 */
export async function fetchDocumentFile(documentId: string, fileName: string): Promise<string> {
  const bytes = await downloadDocument(documentId);
  const safeName = fileName.replace(/[^\w.-]+/g, '_');
  const file = new File(Paths.cache, `${documentId}-${safeName}`);
  try {
    file.delete();
  } catch {
    // Todavía no existía en la caché.
  }
  file.write(new Uint8Array(bytes));
  return file.uri;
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
