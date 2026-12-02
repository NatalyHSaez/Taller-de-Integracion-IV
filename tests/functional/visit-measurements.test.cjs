/* global projectRequire */
/** Mediciones en la visita domiciliaria: grupos dinámicos, límites, rango esperado e historial. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { installFakes } = require('../support/fakes.cjs');

installFakes({ role: 'DOCTOR' });
projectRequire('src/modules/monitoring/application/ports/monitoring-port.ts').configureMonitoring({
  ...projectRequire('src/modules/monitoring/infrastructure/api/monitoring-api.ts').monitoringApi,
  listCaregivers: async () => [],
  listDoctors: async () => [],
});
const visit = projectRequire('src/modules/monitoring/application/use-cases/visit-measurements.ts');
const { clinicalParametersService } = projectRequire('src/modules/monitoring/application/use-cases/clinical-parameters.ts');

let catalog;
let groups;
test.before(async () => {
  catalog = await clinicalParametersService.list();
  groups = visit.visitParameterGroups(catalog);
});

const group = (id) => groups.find((item) => item.id === id);
const points = (code, values) =>
  values.map((value, index) => ({ parameterCode: code, value, measuredAt: new Date(2026, 10, 1 + index).toISOString() }));

test('los grupos salen del catálogo: presión (sistólica y diastólica obligatorias), glicemia y peso', () => {
  assert.deepEqual(groups.map((item) => item.id), ['blood_pressure', 'glucose', 'weight']);
  assert.deepEqual(group('blood_pressure').required, ['SBP', 'DBP']);
  assert.equal(group('glucose').needsContext, true);
});

test('un parámetro nuevo del catálogo aparece como formulario propio', () => {
  const extended = { ...catalog, TEMPERATURE: { code: 'TEMPERATURE', name: 'Temperatura', valueType: 'NUMBER', unit: '°C', technicalMin: 30, technicalMax: 45, limitsSource: 'clinical-parameters' } };
  const ids = visit.visitParameterGroups(extended).map((item) => item.id);
  assert.ok(ids.includes('TEMPERATURE'));
});

test('valores vacíos o fuera de los límites técnicos bloquean el guardado', () => {
  const empty = visit.checkVisitValues({ group: group('blood_pressure'), values: { SBP: '120' }, context: null, history: [] });
  assert.ok(empty.errors.DBP);
  // /parameter-limits fija SBP en 60–280 (tiene prioridad sobre el catálogo).
  const high = visit.checkVisitValues({ group: group('blood_pressure'), values: { SBP: '290', DBP: '80' }, context: null, history: [] });
  assert.match(high.errors.SBP, /máximo aceptado es 280/);
});

test('la glucosa exige el momento de la medición', () => {
  const check = visit.checkVisitValues({ group: group('glucose'), values: { GLUCOSE: '110' }, context: null, history: [] });
  assert.ok(check.errors.context);
  const ok = visit.checkVisitValues({ group: group('glucose'), values: { GLUCOSE: '110' }, context: 'PREPRANDIAL', history: [] });
  assert.deepEqual(ok.errors, {});
  assert.deepEqual(ok.codes, ['GLUCOSE']);
});

test('un valor que se aleja >50 % de la mediana de las últimas 5 pide confirmación (como el backend)', () => {
  const history = points('WEIGHT', [70, 71, 70, 72, 71]);
  const usual = visit.checkVisitValues({ group: group('weight'), values: { WEIGHT: '72' }, context: null, history });
  assert.deepEqual(usual.warnings, []);
  const unusual = visit.checkVisitValues({ group: group('weight'), values: { WEIGHT: '120' }, context: null, history });
  assert.equal(unusual.warnings.length, 1);
  assert.deepEqual(unusual.errors, {});
  // Con menos de 5 mediciones previas no hay referencia.
  const short = visit.checkVisitValues({ group: group('weight'), values: { WEIGHT: '120' }, context: null, history: history.slice(0, 4) });
  assert.deepEqual(short.warnings, []);
});

test('sistólica que no supera a la diastólica también pide confirmación', () => {
  const check = visit.checkVisitValues({ group: group('blood_pressure'), values: { SBP: '80', DBP: '90' }, context: null, history: [] });
  assert.equal(check.warnings.length, 1);
  assert.deepEqual(check.codes, ['SBP', 'DBP']);
});

test('historial reciente: los 5 más nuevos, del más reciente al más antiguo', () => {
  const history = points('SBP', [110, 120, 130, 140, 150, 160]);
  const recent = visit.recentHistory(history, 'SBP');
  assert.deepEqual(recent.map((p) => p.value), [160, 150, 140, 130, 120]);
  assert.equal(visit.median([1, 3, 2]), 2);
  assert.equal(visit.median([1, 2, 3, 4]), 2.5);
});

test('resumen y motivos de confirmación legibles', () => {
  assert.equal(visit.visitEntrySummary(group('blood_pressure'), { SBP: '120', DBP: '80', HEART_RATE: '70' }, ['SBP', 'DBP', 'HEART_RATE']), '120/80 mmHg · 70 bpm');
  assert.equal(visit.visitEntrySummary(group('weight'), { WEIGHT: '72.5' }, ['WEIGHT']), '72,5 kg');
  assert.match(visit.confirmationReasonText('UNUSUAL_VALUE:GLUCOSE', catalog), /Glucosa/);
  assert.match(visit.confirmationReasonText('SBP_NOT_GREATER_THAN_DBP', catalog), /sistólica/);
  assert.equal(visit.visitStatusLabel('REQUIRES_CONFIRMATION'), 'Pendiente de confirmación');
});
