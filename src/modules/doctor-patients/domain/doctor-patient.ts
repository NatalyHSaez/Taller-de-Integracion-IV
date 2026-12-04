export type DoctorPatientLink = {
  patientId: string;
  fullName: string;
  relationshipId: string;
  linkedAt: string;
};

export type DoctorPatientProfile = {
  id: string;
  fullName: string;
  age: number | null;
  biologicalSex: string | null;
  managementMode: string | null;
};

export type DoctorPatientCondition = {
  conditionCode: string;
  name: string;
  status: string;
};

export type DoctorPatientSummary = {
  patientId: string;
  fullName: string;
  age: number | null;
  biologicalSex: string | null;
  managementMode: string | null;
  activeConditions: DoctorPatientCondition[] | null;
  openAlerts: number | null;
  incomplete: boolean;
};
