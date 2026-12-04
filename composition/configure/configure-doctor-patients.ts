import { configureDoctorPatients } from '../../src/modules/doctor-patients/application/ports/doctor-patients-port';
import { doctorPatientsApi } from '../../src/modules/doctor-patients/infrastructure/api/doctor-patients-api';

configureDoctorPatients(doctorPatientsApi);
