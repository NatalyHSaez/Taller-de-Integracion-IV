import type {
  DoctorPatientCondition,
  DoctorPatientLink,
  DoctorPatientProfile,
} from '../../domain/doctor-patient';

export interface DoctorPatientsGateway {
  listLinkedPatients(): Promise<DoctorPatientLink[]>;
  getPatientProfile(patientId: string): Promise<DoctorPatientProfile>;
  getActiveConditions(patientId: string): Promise<DoctorPatientCondition[]>;
  getOpenAlertCount(patientId: string): Promise<number>;
}

let gateway: DoctorPatientsGateway | undefined;

export function configureDoctorPatients(value: DoctorPatientsGateway): void {
  gateway = value;
}

export function doctorPatientsGateway(): DoctorPatientsGateway {
  if (!gateway) throw new Error('El módulo Mis pacientes no está configurado.');
  return gateway;
}
