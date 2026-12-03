
import type { ReadingResponse } from "./reading-query";
import type { Measurement } from "@/src/modules/monitoring/domain/measurement";

export function readingsToMeasurements(
  readings: (Pick<ReadingResponse, "readingId" | "measuredAt"> & { measurements: Pick<ReadingResponse["measurements"][number], "parameterCode" | "value">[] })[],
): Measurement[] {
  const result: Measurement[] = [];

  for (const reading of readings) {
    const values = new Map(
      reading.measurements.map((item) => [
        item.parameterCode,
        item.value,
      ]),
    );

    const systolic = values.get("SBP");
    const diastolic = values.get("DBP");
    const heartRate = values.get("HEART_RATE");
    const glucose = values.get("GLUCOSE");
    const weight = values.get("WEIGHT");

    if (
      systolic !== undefined &&
      diastolic !== undefined
    ) {
      result.push({
        id: reading.readingId,
        readingId: reading.readingId,
        type: "blood_pressure",
        measuredAt: reading.measuredAt,
        systolic,
        diastolic,
        ...(heartRate !== undefined ? { heartRate } : {}),
      });
    }

    if (systolic === undefined || diastolic === undefined) {
      for (const [parameter, value] of [['SBP', systolic], ['DBP', diastolic]] as const) {
        if (value !== undefined) result.push({ id: `${reading.readingId}-${parameter}`, readingId: reading.readingId, measuredAt: reading.measuredAt, type: 'single_pressure', parameter, value, unit: 'mmHg' });
      }
      if (heartRate !== undefined) result.push({ id: `${reading.readingId}-hr`, readingId: reading.readingId, measuredAt: reading.measuredAt, type: 'heart_rate', value: heartRate, unit: 'bpm' });
    }
    if (glucose !== undefined) {
      result.push({
        id: `${reading.readingId}-glucose`,
        readingId: reading.readingId,
        type: "glucose",
        measuredAt: reading.measuredAt,
        value: glucose,
        unit: "mg/dL",
      });
    }

    if (weight !== undefined) {
      result.push({
        id: `${reading.readingId}-weight`,
        readingId: reading.readingId,
        type: "weight",
        measuredAt: reading.measuredAt,
        value: weight,
        unit: "kg",
      });
    }
  }

  return result;
}
