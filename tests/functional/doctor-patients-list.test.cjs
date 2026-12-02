/* global projectRequire */
/** Listado de pacientes del médico: solo vínculos de médico, filtro por nombre y paginación. */
const test = require('node:test');
const assert = require('node:assert/strict');

const dp = projectRequire('src/modules/relationships/application/use-cases/doctor-patients.ts');

const patients = [
  { patientId: '1', fullName: 'María Pérez', relationshipType: 'DOCTOR' },
  { patientId: '2', fullName: 'José Muñoz', relationshipType: 'CAREGIVER' },
  { patientId: '3', fullName: 'Ana Rojas', relationshipType: 'DOCTOR' },
  { patientId: '4', fullName: 'Pedro Pérez', relationshipType: 'DOCTOR' },
];

test('solo se listan los pacientes con vínculo de médico', () => {
  assert.deepEqual(dp.doctorPatients(patients).map((p) => p.patientId), ['1', '3', '4']);
});

test('el filtro ignora mayúsculas y tildes', () => {
  assert.deepEqual(dp.filterPatientsByName(patients, 'maria').map((p) => p.patientId), ['1']);
  assert.deepEqual(dp.filterPatientsByName(patients, 'PÉREZ').map((p) => p.patientId), ['1', '4']);
  assert.equal(dp.filterPatientsByName(patients, '  ').length, patients.length);
});

test('paginación: tamaño, total y páginas', () => {
  const page = dp.paginate(Array.from({ length: 25 }, (_, i) => i), 2, 10);
  assert.deepEqual(page.items, [10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
  assert.equal(page.totalPages, 3);
  assert.equal(page.total, 25);
});

test('paginación: página fuera de rango se ajusta; lista vacía tiene una página', () => {
  assert.equal(dp.paginate([1, 2, 3], 9, 2).page, 2);
  assert.equal(dp.paginate([1, 2, 3], 0, 2).page, 1);
  const empty = dp.paginate([], 1, 10);
  assert.equal(empty.totalPages, 1);
  assert.deepEqual(empty.items, []);
});
