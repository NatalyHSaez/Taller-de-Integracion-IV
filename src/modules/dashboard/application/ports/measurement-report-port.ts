import type { MeasurementReport } from '../../domain/measurement-report';

type Generator = (report: MeasurementReport) => Promise<void>;
let generator: Generator | undefined;
export function configureMeasurementReport(value: Generator) { generator = value; }
export async function generateMeasurementReport(report: MeasurementReport): Promise<void> {
  if (!generator) throw new Error('El generador de reportes no está configurado.');
  await generator(report);
}
