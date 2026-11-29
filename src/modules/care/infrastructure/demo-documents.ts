import type { ClinicalDocument } from '@/src/modules/care/domain/clinical-document';

// Solo para la sesión de demostración (sin servidor). Con sesión real la lista viene de
// GET /api/v1/patients/{id}/documents.
export const DEMO_DOCUMENTS: readonly ClinicalDocument[] = [
  {
    id: 'receta-medica',
    fileName: 'Receta médica.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 184_320,
    createdAt: '2026-11-20T15:30:00-03:00',
  },
  {
    id: 'orden-examenes',
    fileName: 'Orden de exámenes.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 92_160,
    createdAt: '2026-11-20T15:32:00-03:00',
  },
];
