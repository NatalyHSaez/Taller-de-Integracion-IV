/* global projectRequire */
const test = require('node:test');
const assert = require('node:assert/strict');
const { authSession } = projectRequire('src/core/application/session/auth-session.ts');
const { appState, configureAppState } = projectRequire('src/core/application/session/app-state.ts');
const tokens = { accessToken: 'token', refreshToken: 'refresh', tokenType: 'bearer', expiresIn: 900 };
const doctor = id => ({ id, fullName: id, email: id+'@example.test', roles: ['DOCTOR'], doctorStatus: 'VERIFIED' });
const link = id => ({ patientId: id, fullName: id, relationshipId: 'rel-'+id, relationshipType: 'DOCTOR', permissions: [], linkedAt: '2026-11-01' });
test('recuerda por cuenta, valida vínculo, no restaura ante error ni para otro médico', async () => {
  const stored = new Map(); let links = [link('a'),link('b')]; let fail = false;
  configureAppState({ listLinkedPatients: async () => { if(fail) throw Error('red'); return links; }, clearClinicalCache() {}, readLastPatient: async id => stored.get(id) ?? null, saveLastPatient: async (id,p) => { stored.set(id,p); } });
  authSession.startBackend(tokens, doctor('one')); await appState.loadRealPatients();
  assert.equal(appState.snapshot().selectedPatient,null);
  appState.selectPatient('b'); authSession.clear();
  assert.equal(appState.snapshot().selectedPatient,null);
  authSession.startBackend(tokens,doctor('one')); await appState.loadRealPatients();
  assert.equal(appState.snapshot().selectedPatient.id,'b');
  authSession.startBackend(tokens,doctor('two')); await appState.loadRealPatients();
  assert.equal(appState.snapshot().selectedPatient,null);
  links = [link('a'),link('c')]; authSession.startBackend(tokens,doctor('one')); await appState.loadRealPatients();
  assert.equal(appState.snapshot().selectedPatient,null);
  fail = true; await assert.rejects(appState.loadRealPatients());
  assert.equal(appState.snapshot().selectedPatient,null); authSession.clear();
});
