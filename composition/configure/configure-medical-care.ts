import { configureMedicalCare } from '../../src/modules/medical-care/application/ports/medical-care-port';
import { configureDocuments } from '../../src/modules/medical-care/application/ports/documents-port';
import { medicalCareApi } from '../../src/modules/medical-care/infrastructure/api/medical-care-api';
import { getDocuments } from '../../src/modules/medical-care/infrastructure/api/documents-api';
import { fetchDocumentFile, shareDocumentFile } from '../../src/modules/medical-care/infrastructure/document-file';
import { getPatientDoctors } from '../../src/modules/relationships/application/use-cases/relationship-actions';

configureMedicalCare({
  ...medicalCareApi,
  async getDoctors(patientId) {
    const doctors = await getPatientDoctors(patientId);
    return doctors.map((doctor) => ({ id: doctor.userId, fullName: doctor.fullName }));
  },
});

configureDocuments({ getDocuments, fetchDocumentFile, shareDocumentFile });
