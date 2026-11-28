import { configureMedicalCare } from '../../src/modules/medical-care/application/ports/medical-care-port';
import { medicalCareApi } from '../../src/modules/medical-care/infrastructure/api/medical-care-api';
import { getPatientDoctors } from '../../src/modules/relationships/application/use-cases/relationship-actions';

configureMedicalCare({
  ...medicalCareApi,
  async getDoctors(patientId) {
    const doctors = await getPatientDoctors(patientId);
    return doctors.map((doctor) => ({ id: doctor.userId, fullName: doctor.fullName }));
  },
});

