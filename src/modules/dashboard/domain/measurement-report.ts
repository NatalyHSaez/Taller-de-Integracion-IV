import type { Measurement } from '../../monitoring/domain/measurement';
import type { PatientAlert } from '../../evaluation/domain/alert';

/** Snapshot of real, authorized measurements; no fabricated clinical fields. */
export type MeasurementReport = {
  patientName: string;
  measurements: Measurement[];
  priorityAlert: PatientAlert | null;
};
