/**
 * Generación de PDF para recetas médicas y órdenes de examen.
 * Utiliza expo-print para convertir HTML a PDF y luego sube el archivo
 * como documento de la consulta.
 */
import * as Print from 'expo-print';

import { medicalCareGateway } from '../../../application/ports/medical-care-port';
import type { ClinicalDocument } from '../../../domain/clinical-document';

export type PrescriptionPdfItem = {
  medicationName: string;
  dose: string;
  frequency: string;
  duration: string | null;
  instructions: string | null;
};

export type ExamOrderItem = {
  examName: string;
  indication: string;
};

function todayFormatted(): string {
  return new Intl.DateTimeFormat('es-CL', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());
}

function baseStyles(): string {
  return `
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: Helvetica, Arial, sans-serif; padding: 40px; color: #1a1a1a; font-size: 13px; line-height: 1.5; }
    .header { text-align: center; border-bottom: 2px solid #0066cc; padding-bottom: 16px; margin-bottom: 24px; }
    .header h1 { font-size: 20px; color: #0066cc; margin-bottom: 4px; }
    .header p { font-size: 12px; color: #555; }
    .info-row { display: flex; justify-content: space-between; margin-bottom: 20px; font-size: 12px; }
    .info-row .label { font-weight: bold; color: #333; }
    .info-row .value { color: #555; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
    th { background: #0066cc; color: white; padding: 10px 12px; text-align: left; font-size: 12px; font-weight: 600; }
    td { padding: 10px 12px; border-bottom: 1px solid #e0e0e0; font-size: 12px; vertical-align: top; }
    tr:nth-child(even) td { background: #f8f9fa; }
    .footer { margin-top: 40px; padding-top: 16px; border-top: 1px solid #ccc; font-size: 11px; color: #888; text-align: center; }
    .signature { margin-top: 60px; text-align: center; }
    .signature .line { width: 250px; border-top: 1px solid #333; margin: 0 auto 6px; }
    .signature .name { font-weight: bold; font-size: 13px; }
  `;
}

function prescriptionHtml(
  items: PrescriptionPdfItem[],
  patientName: string,
  doctorName: string,
): string {
  const rows = items
    .map(
      (item, i) => `
    <tr>
      <td>${i + 1}</td>
      <td><strong>${esc(item.medicationName)}</strong></td>
      <td>${esc(item.dose)}</td>
      <td>${esc(item.frequency)}</td>
      <td>${esc(item.duration ?? '—')}</td>
      <td>${esc(item.instructions ?? '—')}</td>
    </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>${baseStyles()}</style></head>
<body>
  <div class="header">
    <h1>Receta Médica</h1>
    <p>Domicilia · Atención Domiciliaria</p>
  </div>
  <div class="info-row">
    <div><span class="label">Paciente:</span> <span class="value">${esc(patientName)}</span></div>
    <div><span class="label">Fecha:</span> <span class="value">${todayFormatted()}</span></div>
  </div>
  <table>
    <thead><tr><th>#</th><th>Medicamento</th><th>Dosis</th><th>Frecuencia</th><th>Duración</th><th>Instrucciones</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="signature">
    <div class="line"></div>
    <div class="name">${esc(doctorName)}</div>
    <div>Profesional de salud</div>
  </div>
  <div class="footer">Documento generado automáticamente por Domicilia · ${todayFormatted()}</div>
</body></html>`;
}

function examOrderHtml(
  items: ExamOrderItem[],
  patientName: string,
  doctorName: string,
): string {
  const rows = items
    .map(
      (item, i) => `
    <tr>
      <td>${i + 1}</td>
      <td><strong>${esc(item.examName)}</strong></td>
      <td>${esc(item.indication || '—')}</td>
    </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>${baseStyles()}</style></head>
<body>
  <div class="header">
    <h1>Orden de Examen</h1>
    <p>Domicilia · Atención Domiciliaria</p>
  </div>
  <div class="info-row">
    <div><span class="label">Paciente:</span> <span class="value">${esc(patientName)}</span></div>
    <div><span class="label">Fecha:</span> <span class="value">${todayFormatted()}</span></div>
  </div>
  <table>
    <thead><tr><th>#</th><th>Examen</th><th>Indicación clínica</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="signature">
    <div class="line"></div>
    <div class="name">${esc(doctorName)}</div>
    <div>Profesional de salud</div>
  </div>
  <div class="footer">Documento generado automáticamente por Domicilia · ${todayFormatted()}</div>
</body></html>`;
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Genera un PDF de receta médica y lo sube como documento de la consulta.
 */
export async function generatePrescriptionPdf(
  consultationId: string,
  items: PrescriptionPdfItem[],
  patientName: string,
  doctorName: string,
  onProgress?: (fraction: number) => void,
): Promise<ClinicalDocument> {
  const html = prescriptionHtml(items, patientName, doctorName);
  const { uri } = await Print.printToFileAsync({ html, width: 612, height: 792 });
  const fileName = `Receta_${new Date().toISOString().slice(0, 10)}.pdf`;
  return medicalCareGateway().uploadConsultationDocument(
    consultationId,
    { uri, name: fileName, mimeType: 'application/pdf' },
    onProgress,
  );
}

/**
 * Genera un PDF de orden de examen y lo sube como documento de la consulta.
 */
export async function generateExamOrderPdf(
  consultationId: string,
  items: ExamOrderItem[],
  patientName: string,
  doctorName: string,
  onProgress?: (fraction: number) => void,
): Promise<ClinicalDocument> {
  const html = examOrderHtml(items, patientName, doctorName);
  const { uri } = await Print.printToFileAsync({ html, width: 612, height: 792 });
  const fileName = `Orden_Examen_${new Date().toISOString().slice(0, 10)}.pdf`;
  return medicalCareGateway().uploadConsultationDocument(
    consultationId,
    { uri, name: fileName, mimeType: 'application/pdf' },
    onProgress,
  );
}
