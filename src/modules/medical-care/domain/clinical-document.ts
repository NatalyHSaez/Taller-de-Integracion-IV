/**
 * Documento clínico del paciente, tal como lo muestra la app. Se llena desde
 * GET /api/v1/patients/{patientId}/documents (ver infrastructure/documents-service.ts).
 */
export type DocumentMimeType = 'application/pdf' | 'image/jpeg' | 'image/png';

const DOCUMENT_MIME_TYPES: readonly DocumentMimeType[] = ['application/pdf', 'image/jpeg', 'image/png'];

export function isDocumentMimeType(value: string): value is DocumentMimeType {
  return (DOCUMENT_MIME_TYPES as readonly string[]).includes(value);
}

export type ClinicalDocument = {
  id: string;
  /** Nombre original del archivo, con su extensión. */
  fileName: string;
  mimeType: DocumentMimeType;
  sizeBytes: number;
  /** ISO 8601. */
  createdAt: string;
  /** URL de descarga del documento, si está disponible. */
  url?: string;
};

const MIME_LABELS: Record<DocumentMimeType, string> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
};

/** Etiqueta corta del tipo real del archivo: "PDF", "JPG" o "PNG". */
export function mimeLabel(mimeType: DocumentMimeType): string {
  return MIME_LABELS[mimeType];
}

/** Nombre sin la extensión: "Receta médica.pdf" → "Receta médica". */
export function documentTitle(fileName: string): string {
  return fileName.replace(/\.[a-z0-9]{2,5}$/i, '');
}

const SIZE_FORMAT = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 });

/** Tamaño legible: "512 B", "180 KB", "2 MB". */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${SIZE_FORMAT.format(bytes)} B`;
  if (bytes < 1024 * 1024) return `${SIZE_FORMAT.format(bytes / 1024)} KB`;
  return `${SIZE_FORMAT.format(bytes / (1024 * 1024))} MB`;
}

const DATE_FORMAT = new Intl.DateTimeFormat('es-CL', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** Fecha de subida en español; cadena vacía si la fecha no es válida. */
export function formatDocumentDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : DATE_FORMAT.format(date);
}

/** Página `page` (desde 1) de `size` elementos. Fuera de rango, lista vacía. */
export function pageOf<T>(items: readonly T[], page: number, size: number): T[] {
  const start = (page - 1) * size;
  return items.slice(start, start + size);
}

/** Página de documentos del paciente (la página parte en 1). */
export type DocumentsPage = {
  total: number;
  page: number;
  size: number;
  items: ClinicalDocument[];
};
