import { doctorAlertScope } from '@/src/modules/identity/application/use-cases/doctor-patient-access';
import { getPatientReading } from '../ports/reading-query-port';
import { checkReadingDetail } from './reading-detail';
import { ApiError } from '@/src/core/domain/errors';

/** No infiere el parámetro causal ni un rango clínico: devuelve la lectura real completa. */
export function createDoctorAlertReading(patientId: string) {
  const scope = doctorAlertScope(patientId);
  return async (requestedPatientId: string, readingId: string) => {
    scope.check();
    if (requestedPatientId !== patientId || !readingId.trim()) throw new ApiError({ code: 'FORBIDDEN', status: 403, message: 'La lectura solicitada no corresponde al paciente activo.' });
    await scope.verify();
    const raw = await getPatientReading(patientId, readingId);
    scope.check();
    return checkReadingDetail(raw, patientId, readingId);
  };
}
