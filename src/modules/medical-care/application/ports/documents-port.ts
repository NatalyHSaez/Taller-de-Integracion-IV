import type { DocumentsPage } from '../../domain/clinical-document';

/**
 * Documentos clínicos del paciente (microservicio clínico, vía API Gateway).
 * La composición conecta los adaptadores reales de infrastructure/.
 */
export interface DocumentsGateway {
  /** Página `page` (desde 1) de `size` documentos del paciente. */
  getDocuments(patientId: string, page?: number, size?: number): Promise<DocumentsPage>;
  /** Descarga el archivo con el token de la sesión y devuelve su URI local. */
  fetchDocumentFile(documentId: string, fileName: string, onProgress?: (fraction: number) => void): Promise<string>;
  /** Abre la hoja de compartir del sistema para abrir o guardar el archivo. */
  shareDocumentFile(uri: string, mimeType: string, title: string): Promise<void>;
}

let gateway: DocumentsGateway | undefined;

export function configureDocuments(value: DocumentsGateway): void {
  gateway = value;
}

export function documentsGateway(): DocumentsGateway {
  if (!gateway) throw new Error('El módulo de documentos no está configurado.');
  return gateway;
}
