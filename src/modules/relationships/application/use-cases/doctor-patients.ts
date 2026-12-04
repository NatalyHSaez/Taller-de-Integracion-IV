/**
 * Listado de pacientes del médico: filtro por nombre y paginación.
 * Función pura: la pantalla le entrega los pacientes ya cargados.
 */

export const DOCTOR_PAGE_SIZE = 10;

export type DoctorPatientItem = {
  patientId: string;
  fullName: string;
  relationshipType: 'CAREGIVER' | 'DOCTOR';
};

/** Solo los vínculos del médico (los de cuidador no aplican). */
export function doctorPatients<T extends { relationshipType: string }>(items: readonly T[]): T[] {
  return items.filter((item) => item.relationshipType === 'DOCTOR');
}

/** Normaliza para comparar: sin mayúsculas ni tildes. */
function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export function filterPatientsByName<T extends { fullName: string }>(items: readonly T[], query: string): T[] {
  const needle = normalize(query);
  if (!needle) return [...items];
  return items.filter((item) => normalize(item.fullName).includes(needle));
}

export type PatientPage<T> = {
  items: T[];
  page: number;
  totalPages: number;
  total: number;
};

/** Página solicitada; si se pide una fuera de rango, se ajusta al límite válido. */
export function paginate<T>(items: readonly T[], page: number, pageSize: number = DOCTOR_PAGE_SIZE): PatientPage<T> {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, Math.floor(page) || 1), totalPages);
  const start = (safePage - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), page: safePage, totalPages, total };
}
