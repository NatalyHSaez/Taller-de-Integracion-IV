/* global mockModule, projectRequire */
const test = require('node:test');
const assert = require('node:assert/strict');

const calls = [];
let replies = new Map();
mockModule('src/core/infrastructure/http/api-client.ts', {
  apiClient: {
    get: async (path, options) => {
      calls.push({ path, options });
      return replies.get(path);
    },
  },
});

const {
  doctorPatientsApi,
  parseActiveConditions,
  parseDoctorPatientLinks,
  parseDoctorPatientProfile,
  parseOpenAlertCount,
} = projectRequire('src/modules/doctor-patients/infrastructure/api/doctor-patients-api.ts');

const patientId = '11111111-1111-4111-8111-111111111111';
const doctorLink = {
  patientId,
  fullName: 'Ana Pérez',
  relationshipId: '22222222-2222-4222-8222-222222222222',
  relationshipType: 'DOCTOR',
  permissions: [],
  linkedAt: '2026-11-29T12:00:00Z',
};

test('TI4-93 consume los cuatro endpoints con filtros e ids codificados', async () => {
  calls.length = 0;
  replies = new Map([
    ['/me/patients', [doctorLink]],
    [`/patients/${patientId}`, { id: patientId, fullName: 'Ana Pérez', age: 67, biologicalSex: 'FEMALE', managementMode: 'autonomo' }],
    [`/patients/${patientId}/conditions`, [{ conditionCode: 'HTA', name: 'Hipertensión arterial', startedAt: null, status: 'active' }]],
    [`/patients/${patientId}/alerts`, [
      { id: 'a1', readingId: 'rd1', ruleCode: 'HTA', severity: 'ALTA', explanation: '', status: 'OPEN', createdAt: '2026-11-29T12:00:00Z', readAt: null },
      { id: 'a2', readingId: 'rd2', ruleCode: 'DM2', severity: 'MEDIA', explanation: '', status: 'OPEN', createdAt: '2026-11-29T11:00:00Z', readAt: null },
    ]],
  ]);

  assert.equal((await doctorPatientsApi.listLinkedPatients())[0].patientId, patientId);
  assert.equal((await doctorPatientsApi.getPatientProfile(patientId)).age, 67);
  assert.equal((await doctorPatientsApi.getActiveConditions(patientId))[0].conditionCode, 'HTA');
  assert.equal(await doctorPatientsApi.getOpenAlertCount(patientId), 2);
  assert.deepEqual(calls, [
    { path: '/me/patients', options: undefined },
    { path: `/patients/${patientId}`, options: undefined },
    { path: `/patients/${patientId}/conditions`, options: undefined },
    { path: `/patients/${patientId}/alerts`, options: { query: { status: 'OPEN' } } },
  ]);
});

test('TI4-93 conserva solo vínculos médicos y condiciones activas', () => {
  const caregiverLink = { ...doctorLink, patientId: 'p2', relationshipType: 'CAREGIVER' };
  assert.deepEqual(parseDoctorPatientLinks([caregiverLink, doctorLink]).map((link) => link.patientId), [patientId]);
  assert.deepEqual(parseActiveConditions([
    { conditionCode: 'HTA', name: 'Hipertensión', startedAt: null, status: 'active' },
    { conditionCode: 'DM2', name: 'Diabetes', startedAt: null, status: 'inactive' },
  ]).map((condition) => condition.conditionCode), ['HTA']);
});

test('TI4-93 rechaza fichas ajenas, duplicados y alertas que no estén OPEN', () => {
  assert.throws(() => parseDoctorPatientProfile({
    id: 'otro', fullName: 'Otra persona', age: 40, biologicalSex: null, managementMode: null,
  }, patientId), { code: 'INVALID_API_RESPONSE' });
  assert.throws(() => parseDoctorPatientLinks([doctorLink, doctorLink]), { code: 'INVALID_API_RESPONSE' });
  const alert = { id: 'a1', readingId: 'rd1', ruleCode: 'HTA', severity: 'ALTA', explanation: '', status: 'OPEN', createdAt: '2026-11-29T12:00:00Z', readAt: null };
  assert.throws(() => parseOpenAlertCount([{ ...alert, status: 'READ' }]), { code: 'INVALID_API_RESPONSE' });
  assert.throws(() => parseOpenAlertCount([alert, alert]),
    { code: 'INVALID_API_RESPONSE' });
});
