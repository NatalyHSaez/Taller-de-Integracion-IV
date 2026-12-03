import { configureClinicalRecord } from '@/src/modules/medical-care/application/ports/clinical-record-port';
import { clinicalRecordApi } from '@/src/modules/medical-care/infrastructure/api/clinical-record-api';
configureClinicalRecord(clinicalRecordApi);
