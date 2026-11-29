/* global projectRequire, __dirname */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { ApiError } = projectRequire('src/core/domain/errors/index.ts');
const {
  classifyDoctorPatientsError,
  createDoctorPatientsController,
  formatDoctorPatientAge,
  formatDoctorPatientMode,
  formatDoctorPatientSex,
} = projectRequire('src/modules/doctor-patients/application/use-cases/doctor-patients.ts');

function gateway(overrides = {}) {
  const calls = [];
  return {
    calls,
    listLinkedPatients: async () => [
      { patientId: 'p2', fullName: 'Zoe Soto', relationshipId: 'r2', linkedAt: '2026-11-29T12:00:00Z' },
      { patientId: 'p1', fullName: 'Ana Pérez', relationshipId: 'r1', linkedAt: '2026-11-29T11:00:00Z' },
    ],
    getPatientProfile: async (patientId) => {
      calls.push(['profile', patientId]);
      return { id: patientId, fullName: patientId === 'p1' ? 'Ana Pérez' : 'Zoe Soto', age: 65, biologicalSex: 'FEMALE', managementMode: 'autonomo' };
    },
    getActiveConditions: async (patientId) => {
      calls.push(['conditions', patientId]);
      return patientId === 'p1' ? [{ conditionCode: 'HTA', name: 'Hipertensión', status: 'active' }] : [];
    },
    getOpenAlertCount: async (patientId) => {
      calls.push(['alerts', patientId]);
      return patientId === 'p1' ? 2 : 0;
    },
    ...overrides,
  };
}

test('TI4-93 agrega el resumen de todos los pacientes y los ordena por nombre', async () => {
  const api = gateway();
  const controller = createDoctorPatientsController(api);
  await controller.setDoctor('d1');
  const state = controller.getState();
  assert.equal(state.loaded, true);
  assert.deepEqual(state.items.map((item) => item.fullName), ['Ana Pérez', 'Zoe Soto']);
  assert.equal(state.items[0].activeConditions[0].conditionCode, 'HTA');
  assert.equal(state.items[0].openAlerts, 2);
  assert.equal(state.items[1].openAlerts, 0);
  assert.equal(api.calls.length, 6);
});

test('TI4-93 conserva la tarjeta si una parte del resumen no está disponible', async () => {
  const api = gateway({
    getActiveConditions: async (patientId) => {
      if (patientId === 'p1') throw new TypeError('Network request failed');
      return [];
    },
  });
  const controller = createDoctorPatientsController(api);
  await controller.setDoctor('d1');
  const ana = controller.getState().items.find((item) => item.patientId === 'p1');
  assert.equal(ana.activeConditions, null);
  assert.equal(ana.incomplete, true);
  assert.equal(controller.getState().error, null);
});

test('TI4-93 limpia resultados al cambiar de médico y traduce errores', async () => {
  let resolve;
  const api = gateway({
    listLinkedPatients: () => new Promise((done) => { resolve = done; }),
  });
  const controller = createDoctorPatientsController(api);
  const pending = controller.setDoctor('d1');
  await controller.setDoctor(null);
  resolve([]);
  await pending;
  assert.deepEqual(controller.getState().items, []);
  assert.equal(controller.getState().doctorId, null);
  assert.equal(classifyDoctorPatientsError(new ApiError({ code: 'FORBIDDEN', status: 403, message: 'x' })).kind, 'forbidden');
  assert.equal(classifyDoctorPatientsError(new ApiError({ code: 'AUTHENTICATION_REQUIRED', status: 401, message: 'x' })).kind, 'session');
});

test('TI4-93 presenta formatos comprensibles sin inventar datos', () => {
  assert.equal(formatDoctorPatientAge(1), '1 año');
  assert.equal(formatDoctorPatientAge(null), 'Edad no informada');
  assert.equal(formatDoctorPatientSex('FEMALE'), 'Femenino');
  assert.equal(formatDoctorPatientSex(null), 'Sexo no informado');
  assert.equal(formatDoctorPatientMode('autonomo'), 'Autónomo');
  assert.equal(formatDoctorPatientMode(null), 'Gestión no informada');
});

test('TI4-93 expone la pantalla principal, resumen y navegación a la ficha', () => {
  const root = path.resolve(__dirname, '..', '..');
  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
  const route = read('app/mis-pacientes.tsx');
  const screen = read('src/modules/doctor-patients/presentation/screens/doctor-patients-screen.tsx');
  const login = read('src/modules/identity/presentation/screens/login-screen.tsx');
  assert.match(route, /doctor-patients\/presentation\/screens\/doctor-patients-screen/);
  assert.match(screen, /Mis pacientes/);
  assert.match(screen, /Condiciones activas/);
  assert.match(screen, /openAlerts/);
  assert.match(screen, /refreshPatients\(\)/);
  assert.match(screen, /router\.push\('\/paciente-vinculado'/);
  assert.match(login, /"\/mis-pacientes"/);
});
