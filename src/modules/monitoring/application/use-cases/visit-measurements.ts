/**
 * Mediciones durante la visita domiciliaria (médico).
 *
 * Reglas puras, sin React ni HTTP, alineadas con el backend
 * (domicilia/services/clinico/seguimiento/servicios.py):
 * - Límites técnicos (GET /parameter-limits, respaldo GET /clinical-parameters):
 *   fuera de ellos el valor no es posible y el backend responde 422 OUT_OF_RANGE.
 *   Aquí se bloquea antes de enviar.
 * - Rango esperado del paciente: si un valor se aleja más de un 50 % de la mediana
 *   de sus últimas 5 mediciones del parámetro, o la sistólica no supera a la
 *   diastólica, el backend deja la lectura en REQUIRES_CONFIRMATION. La app avisa
 *   antes de guardar y pide confirmación; luego confirma con
 *   POST /patients/{id}/readings/{readingId}/confirm.
 */
import type {
  ClinicalParameterCode,
  ReadingContext,
} from '@/src/modules/monitoring/domain/contracts';

import {
  type ClinicalParameterCatalog,
  type EffectiveParameter,
  parseNumericInput,
  validateAgainstParameter,
} from './clinical-parameters';

/** Mediciones previas que usa el backend para calcular la mediana. */
export const RECENT_READINGS_FOR_MEDIAN = 5;
/** Desvío máximo respecto de la mediana antes de pedir confirmación (50 %). */
export const MAX_MEDIAN_DEVIATION = 0.5;

/** Grupo de parámetros que se registran juntos en una lectura. */
export type VisitParameterGroup = {
  id: string;
  label: string;
  icon: 'heart-pulse' | 'water-outline' | 'scale-bathroom' | 'clipboard-pulse-outline';
  /** Parámetros del grupo, en orden de captura. */
  parameters: EffectiveParameter[];
  /** Códigos que deben venir con valor. */
  required: ClinicalParameterCode[];
  /** La glucosa exige indicar si fue antes o después de comer. */
  needsContext: boolean;
};

const GROUP_DEFINITIONS: {
  id: string;
  label: string;
  icon: VisitParameterGroup['icon'];
  codes: ClinicalParameterCode[];
  required: ClinicalParameterCode[];
}[] = [
  { id: 'blood_pressure', label: 'Presión arterial', icon: 'heart-pulse', codes: ['SBP', 'DBP', 'HEART_RATE'], required: ['SBP', 'DBP'] },
  { id: 'glucose', label: 'Glicemia', icon: 'water-outline', codes: ['GLUCOSE'], required: ['GLUCOSE'] },
  { id: 'weight', label: 'Peso', icon: 'scale-bathroom', codes: ['WEIGHT'], required: ['WEIGHT'] },
];

/**
 * Grupos disponibles según el catálogo del backend. Un parámetro del catálogo
 * que no pertenece a ningún grupo conocido se ofrece solo (formulario genérico),
 * así un parámetro nuevo aparece sin cambiar la app.
 */
export function visitParameterGroups(catalog: ClinicalParameterCatalog): VisitParameterGroup[] {
  const used = new Set<string>();
  const groups: VisitParameterGroup[] = [];

  for (const definition of GROUP_DEFINITIONS) {
    const parameters = definition.codes
      .map((code) => catalog[code])
      .filter((parameter): parameter is EffectiveParameter => Boolean(parameter));
    const required = definition.required.filter((code) => catalog[code]);
    // La presión sin sistólica o diastólica no se puede registrar.
    if (parameters.length === 0 || required.length !== definition.required.length) continue;
    parameters.forEach((parameter) => used.add(parameter.code));
    groups.push({
      id: definition.id,
      label: definition.label,
      icon: definition.icon,
      parameters,
      required,
      needsContext: definition.codes.includes('GLUCOSE'),
    });
  }

  for (const parameter of Object.values(catalog)) {
    if (!parameter || used.has(parameter.code)) continue;
    groups.push({
      id: parameter.code,
      label: parameter.name,
      icon: 'clipboard-pulse-outline',
      parameters: [parameter],
      required: [parameter.code],
      needsContext: false,
    });
  }
  return groups;
}

/** Texto de los límites técnicos: "40–300 mmHg". */
export function limitsText(parameter: EffectiveParameter): string {
  const { technicalMin: min, technicalMax: max, unit } = parameter;
  const format = (n: number) => String(n).replace('.', ',');
  // El catálogo vigente admite parámetros sin unidad (unit: null).
  const suffix = unit ? ` ${unit}` : '';
  if (min !== null && max !== null) return `${format(min)}–${format(max)}${suffix}`;
  if (min !== null) return `mín. ${format(min)}${suffix}`;
  if (max !== null) return `máx. ${format(max)}${suffix}`;
  return unit ?? '';
}

/** Punto del historial (GET /patients/{id}/measurements). */
export type HistoryPoint = {
  parameterCode: string;
  value: number;
  measuredAt: string;
};

/** Últimos `limit` valores del parámetro, del más reciente al más antiguo. */
export function recentHistory(points: readonly HistoryPoint[], code: string, limit = RECENT_READINGS_FOR_MEDIAN): HistoryPoint[] {
  return points
    .filter((point) => point.parameterCode === code)
    .slice()
    .sort((a, b) => new Date(b.measuredAt).getTime() - new Date(a.measuredAt).getTime())
    .slice(0, limit);
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Igual que es_desvio_de_mediana del backend: exige 5 mediciones previas. */
export function deviatesFromMedian(value: number, previous: readonly number[]): boolean {
  if (previous.length < RECENT_READINGS_FOR_MEDIAN) return false;
  const reference = median(previous);
  return reference !== null && reference > 0 && Math.abs(value - reference) / reference > MAX_MEDIAN_DEVIATION;
}

export type VisitCheck = {
  /** Bloquean el guardado (vacíos, no numéricos o fuera de límites técnicos). */
  errors: Partial<Record<ClinicalParameterCode | 'context', string>>;
  /** Permiten guardar solo con confirmación explícita del médico. */
  warnings: string[];
  /** Códigos con valor, en el orden del grupo. */
  codes: ClinicalParameterCode[];
};

/**
 * Revisa los valores de un grupo antes de enviarlos.
 * `history` son las mediciones previas del paciente (para el rango esperado).
 */
export function checkVisitValues(input: {
  group: VisitParameterGroup;
  values: Partial<Record<ClinicalParameterCode, string>>;
  context: ReadingContext | null;
  history: readonly HistoryPoint[];
}): VisitCheck {
  const result: VisitCheck = { errors: {}, warnings: [], codes: [] };
  const numbers: Partial<Record<ClinicalParameterCode, number>> = {};

  for (const parameter of input.group.parameters) {
    const raw = input.values[parameter.code] ?? '';
    if (!raw.trim()) {
      if (input.group.required.includes(parameter.code)) result.errors[parameter.code] = 'Ingresa este valor.';
      continue;
    }
    const problem = validateAgainstParameter(parameter, raw);
    const value = parseNumericInput(raw);
    if (problem || value === null) {
      result.errors[parameter.code] = problem ?? 'Valor no válido.';
      continue;
    }
    numbers[parameter.code] = value;
    result.codes.push(parameter.code);

    const previous = recentHistory(input.history, parameter.code).map((point) => point.value);
    if (deviatesFromMedian(value, previous)) {
      const reference = median(previous) ?? 0;
      result.warnings.push(
        `${parameter.name}: ${String(value).replace('.', ',')} ${parameter.unit} se aleja más de un 50 % de lo habitual del paciente (mediana ${String(reference).replace('.', ',')} ${parameter.unit}).`,
      );
    }
  }

  if (numbers.SBP !== undefined && numbers.DBP !== undefined && numbers.SBP <= numbers.DBP) {
    result.warnings.push('La presión sistólica no es mayor que la diastólica. Revisa que no estén invertidas.');
  }

  if (input.group.needsContext && !input.context) {
    result.errors.context = 'Indica si la glucosa se midió antes o después de comer.';
  }
  return result;
}

/** Texto para los motivos de confirmación que envía el backend (UNUSUAL_VALUE:SBP, ...). */
export function confirmationReasonText(reason: string, catalog: ClinicalParameterCatalog): string {
  if (reason === 'SBP_NOT_GREATER_THAN_DBP') return 'La sistólica no es mayor que la diastólica.';
  const [kind, code] = reason.split(':');
  if (kind === 'UNUSUAL_VALUE' && code) {
    const name = catalog[code as ClinicalParameterCode]?.name ?? code;
    return `${name}: valor inusual respecto de las mediciones anteriores.`;
  }
  return reason;
}

/** Lectura guardada durante la visita (para el resumen en pantalla). */
export type VisitEntry = {
  readingId: string;
  groupLabel: string;
  summary: string;
  status: string;
  savedAt: string;
};

/** "120/80 mmHg · 72 bpm" o "105 mg/dL". */
export function visitEntrySummary(
  group: VisitParameterGroup,
  values: Partial<Record<ClinicalParameterCode, string>>,
  codes: readonly ClinicalParameterCode[],
): string {
  const value = (code: ClinicalParameterCode) => (values[code] ?? '').trim().replace('.', ',');
  if (codes.includes('SBP') && codes.includes('DBP')) {
    const pressure = `${value('SBP')}/${value('DBP')} mmHg`;
    return codes.includes('HEART_RATE') ? `${pressure} · ${value('HEART_RATE')} bpm` : pressure;
  }
  return codes
    .map((code) => {
      const parameter = group.parameters.find((item) => item.code === code);
      return `${value(code)} ${parameter?.unit ?? ''}`.trim();
    })
    .join(' · ');
}

/** Estado de la lectura en palabras del médico. */
export function visitStatusLabel(status: string): string {
  switch (status) {
    case 'REQUIRES_CONFIRMATION':
      return 'Pendiente de confirmación';
    case 'PENDING':
      return 'Registrada · en evaluación';
    case 'EVALUATED':
      return 'Registrada y evaluada';
    default:
      return 'Registrada';
  }
}
