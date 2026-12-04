import { Platform } from 'react-native';
import * as Sharing from 'expo-sharing';
import type { ClinicalAttachment } from '../../domain/clinical-record';

/** Exportación explícita: no persistir documentos clínicos en la caché de consultas. */
export async function saveAttachment(documentInfo: ClinicalAttachment, bytes: ArrayBuffer, check: () => void) {
  const extension = documentInfo.mimeType === 'application/pdf' ? 'pdf' : documentInfo.mimeType === 'image/png' ? 'png' : 'jpg';
  const name = (documentInfo.originalFilename.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'documento') + '.' + extension;
  check();
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([bytes], { type: documentInfo.mimeType }));
    const link = document.createElement('a');
    try { link.href = url; link.download = name; check(); document.body.appendChild(link); link.click(); }
    finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
    return;
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error('El dispositivo no permite exportar archivos.');
  const { File, Paths } = await import('expo-file-system');
  check();
  const file = new File(Paths.cache, `${Date.now()}-${Math.random().toString(36).slice(2)}-${name}`);
  try {
    await file.create();
    const writer = file.writableStream().getWriter();
    try { await writer.write(new Uint8Array(bytes)); await writer.close(); }
    finally { writer.releaseLock(); }
    check();
    await Sharing.shareAsync(file.uri, { mimeType: documentInfo.mimeType, dialogTitle: 'Guardar documento clínico' });
  } finally { if (file.exists) await file.delete(); }
}
