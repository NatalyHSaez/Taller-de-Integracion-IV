import { ApiError } from '../../../../core/domain/errors';
import { apiClient } from '../../../../core/infrastructure/http/api-client';
import type {
  DoctorPatientCondition,
  DoctorPatientLink,
  DoctorPatientProfile,
} from '../../domain/doctor-patient';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function nullableText(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isoDateTime(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
}

function dateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function invalid(message: string): ApiError {
  return new ApiError({ code: 'INVALID_API_RESPONSE', status: 502, message });
}

export function parseDoctorPatientLinks(raw: unknown): DoctorPatientLink[] {
  if (!Array.isArray(raw)) throw invalid('El servidor devolvió una lista de pacientes inválida.');
  const patientIds = new Set<string>();
  const links: DoctorPatientLink[] = [];
  for (const item of raw) {
    if (!isRecord(item) ||
        !nonEmpty(item.patientId) ||
        !nonEmpty(item.fullName) ||
        !nonEmpty(item.relationshipId) ||
        (item.relationshipType !== 'DOCTOR' && item.relationshipType !== 'CAREGIVER') ||
        !Array.isArray(item.permissions) ||
        !item.permissions.every((permission) => typeof permission === 'string') ||
        !isoDateTime(item.linkedAt)) {
      throw invalid('El servidor devolvió un vínculo de paciente inválido.');
    }
    if (item.relationshipType !== 'DOCTOR') continue;
    if (patientIds.has(item.patientId)) throw invalid('El servidor devolvió pacientes duplicados.');
    patientIds.add(item.patientId);
    links.push({
      patientId: item.patientId,
      fullName: item.fullName.trim(),
      relationshipId: item.relationshipId,
      linkedAt: item.linkedAt,
    });
  }
  return links;
}

export function parseDoctorPatientProfile(raw: unknown, expectedPatientId: string): DoctorPatientProfile {
  if (!isRecord(raw) ||
      raw.id !== expectedPatientId ||
      !nonEmpty(raw.fullName) ||
      !(raw.age === null || (Number.isSafeInteger(raw.age) && Number(raw.age) >= 0)) ||
      !nullableText(raw.biologicalSex) ||
      !nullableText(raw.managementMode)) {
    throw invalid('El servidor devolvió una ficha de paciente inválida.');
  }
  return {
    id: expectedPatientId,
    fullName: raw.fullName.trim(),
    age: raw.age === null ? null : Number(raw.age),
    biologicalSex: raw.biologicalSex,
    managementMode: raw.managementMode,
  };
}

export function parseActiveConditions(raw: unknown): DoctorPatientCondition[] {
  if (!Array.isArray(raw)) throw invalid('El servidor devolvió condiciones clínicas inválidas.');
  const codes = new Set<string>();
  const conditions: DoctorPatientCondition[] = [];
  for (const item of raw) {
    if (!isRecord(item) ||
        !nonEmpty(item.conditionCode) ||
        !nonEmpty(item.name) ||
        !nonEmpty(item.status) ||
        !(item.startedAt === null || dateOnly(item.startedAt)) ||
        codes.has(item.conditionCode)) {
      throw invalid('El servidor devolvió una condición clínica inválida.');
    }
    codes.add(item.conditionCode);
    if (item.status.toLowerCase() === 'active') {
      conditions.push({
        conditionCode: item.conditionCode,
        name: item.name.trim(),
        status: item.status,
      });
    }
  }
  return conditions;
}

export function parseOpenAlertCount(raw: unknown): number {
  if (!Array.isArray(raw)) throw invalid('El servidor devolvió alertas clínicas inválidas.');
  const ids = new Set<string>();
  for (const item of raw) {
    if (!isRecord(item) ||
        !nonEmpty(item.id) ||
        !nonEmpty(item.readingId) ||
        !nonEmpty(item.ruleCode) ||
        !nonEmpty(item.severity) ||
        typeof item.explanation !== 'string' ||
        item.status !== 'OPEN' ||
        !isoDateTime(item.createdAt) ||
        !(item.readAt === null || isoDateTime(item.readAt)) ||
        ids.has(item.id)) {
      throw invalid('El servidor devolvió una alerta clínica inválida.');
    }
    ids.add(item.id);
  }
  return ids.size;
}

export const doctorPatientsApi = {
  async listLinkedPatients() {
    return parseDoctorPatientLinks(await apiClient.get<unknown>('/me/patients'));
  },
  async getPatientProfile(patientId: string) {
    const path = `/patients/${encodeURIComponent(patientId)}`;
    return parseDoctorPatientProfile(await apiClient.get<unknown>(path), patientId);
  },
  async getActiveConditions(patientId: string) {
    const path = `/patients/${encodeURIComponent(patientId)}/conditions`;
    return parseActiveConditions(await apiClient.get<unknown>(path));
  },
  async getOpenAlertCount(patientId: string) {
    const path = `/patients/${encodeURIComponent(patientId)}/alerts`;
    return parseOpenAlertCount(await apiClient.get<unknown>(path, { query: { status: 'OPEN' } }));
  },
};
