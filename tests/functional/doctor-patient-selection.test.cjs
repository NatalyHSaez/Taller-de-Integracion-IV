/* global projectRequire, mockModule */
/**
 * El médico con sesión real ve y elige sus pacientes vinculados (GET /me/patients).
 * Antes su sesión quedaba sin modo backend y sin pacientes: Documentos mostraba datos demo.
 */
const test = require('node:test');
const assert = require('node:assert/strict');

let myPatients = [];
mockModule('src/core/infrastructure/http/api-client.ts', {
  setApiAccessTokenProvider() {},
  invalidateApiSession() {},
});

const { authSession } = projectRequire('src/core/application/session/auth-session.ts');
const { appState, configureAppState } = projectRequire('src/core/application/session/app-state.ts');

// Igual que composition/configure/configure-app-state.ts, pero con GET /me/patients controlado.
configureAppState({
  listLinkedPatients: async () => myPatients.map((p) => ({ ...p })),
  clearClinicalCache() {},
});

const doctor = { id: 'doc-1', email: 'doc@x.cl', fullName: 'Dra. Ruiz', roles: ['DOCTOR'], doctorStatus: 'VERIFIED', status: 'active' };
const link = (patientId) => ({
  patientId, fullName: `Paciente ${patientId}`, relationshipId: `rel-${patientId}`,
  relationshipType: 'DOCTOR', permissions: ['DOCUMENT_VIEW'], linkedAt: '',
});

async function loginAsDoctor() {
  authSession.startBackend({ accessToken: 'a', refreshToken: 'r', tokenType: 'bearer', expiresIn: 3600 });
  authSession.setUser(doctor);
  await appState.loadRealPatients();
}

test('médico con varios pacientes: sesión backend, lista completa y elección explícita', async () => {
  myPatients = [link('pia'), link('rosa')];
  await loginAsDoctor();

  let state = appState.snapshot();
  assert.equal(state.sessionMode, 'backend');
  assert.deepEqual(state.patients.map((p) => p.id), ['pia', 'rosa']);
  assert.equal(state.selectedPatient, null, 'con varios pacientes no se elige uno solo');

  appState.selectPatient('rosa');
  state = appState.snapshot();
  assert.equal(state.selectedPatient.id, 'rosa');
});

test('médico con un solo paciente: se selecciona automáticamente', async () => {
  myPatients = [link('pia')];
  await loginAsDoctor();

  const state = appState.snapshot();
  assert.equal(state.sessionMode, 'backend');
  assert.equal(state.selectedPatient.id, 'pia');
});
