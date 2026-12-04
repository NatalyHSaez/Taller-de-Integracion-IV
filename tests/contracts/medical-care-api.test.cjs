/* global mockModule, projectRequire */
const test = require('node:test');
const assert = require('node:assert/strict');

const calls = [];
let reply;
mockModule('src/core/infrastructure/http/api-client.ts', {
  apiClient: {
    get: async (path, options) => {
      calls.push({ path, options });
      return typeof reply === 'function' ? reply(path, options) : reply;
    },
    post: async (path, body) => {
      calls.push({ method: 'POST', path, body });
      return typeof reply === 'function' ? reply(path, body) : reply;
    },
    put: async (path, body) => {
      calls.push({ method: 'PUT', path, body });
      return typeof reply === 'function' ? reply(path, body) : reply;
    },
  },
});
const { medicalCareApi, parseConsultation, parseConsultationPage, parsePatientTreatment } = projectRequire(
  'src/modules/medical-care/infrastructure/api/medical-care-api.ts',
);

const consultation = (overrides = {}) => ({
  id: '11111111-1111-4111-8111-111111111111',
  patientId: '22222222-2222-4222-8222-222222222222',
  doctorId: '33333333-3333-4333-8333-333333333333',
  occurredAt: '2026-11-20T15:00:00Z',
  reason: 'Control de salud',
  clinicalImpression: 'Paciente estable',
  observations: null,
  indications: 'Mantener tratamiento',
  status: 'FINALIZED',
  prescriptions: [{
    id: '44444444-4444-4444-8444-444444444444',
    consultationId: '11111111-1111-4111-8111-111111111111',
    medicationName: 'Losartán',
    dose: '50 mg',
    frequency: 'Cada 24 horas',
    duration: '30 días',
    durationDays: 30,
    instructions: 'Tomar en la mañana',
    createdAt: '2026-11-20T15:10:00Z',
  }],
  createdAt: '2026-11-20T15:00:00Z',
  updatedAt: '2026-11-20T15:10:00Z',
  finalizedAt: '2026-11-20T15:10:00Z',
  ...overrides,
});

const treatment = (overrides = {}) => ({
  patientId: '22222222-2222-4222-8222-222222222222',
  activePrescriptions: [{
    id: '55555555-5555-4555-8555-555555555555',
    consultationId: '11111111-1111-4111-8111-111111111111',
    doctorId: '33333333-3333-4333-8333-333333333333',
    medicationName: 'Losartán',
    dose: '50 mg',
    frequency: 'Cada 24 horas',
    duration: '30 días',
    durationDays: 30,
    instructions: 'Tomar en la mañana',
    prescribedAt: '2026-11-20T15:10:00Z',
    expiresAt: '2026-12-20T15:10:00Z',
  }],
  latestIndications: [{
    consultationId: '11111111-1111-4111-8111-111111111111',
    doctorId: '33333333-3333-4333-8333-333333333333',
    indications: 'Controlar presión cada mañana',
    finalizedAt: '2026-11-20T15:10:00Z',
  }],
  ...overrides,
});

test('consulta lista paginada y detalle por las rutas reales del Gateway', async () => {
  calls.length = 0;
  reply = { total: 1, page: 2, size: 5, items: [consultation()] };
  const page = await medicalCareApi.getConsultations('paciente con espacio', 2, 5);
  assert.equal(page.items[0].reason, 'Control de salud');
  assert.deepEqual(calls[0], {
    path: '/patients/paciente%20con%20espacio/consultations',
    options: { query: { page: 2, size: 5 } },
  });

  reply = consultation();
  const detail = await medicalCareApi.getConsultationDetail('consulta/extraña');
  assert.equal(detail.prescriptions[0].medicationName, 'Losartán');
  assert.equal(calls[1].path, '/consultations/consulta%2Fextra%C3%B1a');
});

test('crea, edita, prescribe y finaliza por los endpoints reales', async () => {
  calls.length = 0;
  reply = consultation({ status: 'DRAFT', finalizedAt: null });
  const createBody = {
    patientId: '22222222-2222-4222-8222-222222222222',
    reason: 'Control clínico',
    occurredAt: '2026-11-28T14:30:00Z',
  };
  await medicalCareApi.createConsultation(createBody);
  assert.deepEqual(calls[0], { method: 'POST', path: '/consultations', body: createBody });

  const updateBody = {
    reason: 'Control clínico',
    occurredAt: '2026-11-28T14:30:00Z',
    clinicalImpression: 'Evolución estable',
    observations: null,
    indications: 'Continuar controles',
  };
  await medicalCareApi.updateConsultation('consulta/extraña', updateBody);
  assert.deepEqual(calls[1], {
    method: 'PUT', path: '/consultations/consulta%2Fextra%C3%B1a', body: updateBody,
  });

  const prescriptionsBody = {
    prescriptions: [{
      medicationName: 'Losartán', dose: '50 mg', frequency: 'Cada 24 horas',
      duration: '30 días', instructions: 'Tomar en la mañana',
    }],
    indications: 'Control diario',
  };
  await medicalCareApi.savePrescriptions('c1', prescriptionsBody);
  assert.deepEqual(calls[2], {
    method: 'POST', path: '/consultations/c1/prescriptions', body: prescriptionsBody,
  });

  reply = consultation();
  const finalized = await medicalCareApi.finalizeConsultation('c1');
  assert.equal(finalized.status, 'FINALIZED');
  assert.deepEqual(calls[3], {
    method: 'POST', path: '/consultations/c1/finalize', body: undefined,
  });
});

test('rechaza estados, fechas, páginas y prescripciones inconsistentes', () => {
  assert.throws(() => parseConsultation(consultation({ status: 'finalized' })), /atención médica inválida/);
  assert.throws(() => parseConsultation(consultation({ occurredAt: 'ayer' })), /atención médica inválida/);
  assert.throws(() => parseConsultation(consultation({ prescriptions: [
    { ...consultation().prescriptions[0], consultationId: 'otra-consulta' },
  ] })), /otra atención/);
  assert.throws(
    () => parseConsultationPage({ total: 1, page: 3, size: 5, items: [consultation()] }, 2, 5),
    /página de atenciones inválida/,
  );
});

test('consulta y valida el tratamiento activo del paciente', async () => {
  calls.length = 0;
  reply = treatment();
  const result = await medicalCareApi.getPatientTreatment('22222222-2222-4222-8222-222222222222');
  assert.equal(result.activePrescriptions[0].medicationName, 'Losartán');
  assert.equal(result.latestIndications[0].indications, 'Controlar presión cada mañana');
  assert.equal(calls[0].path, '/patients/22222222-2222-4222-8222-222222222222/treatment');
});

test('rechaza tratamientos ajenos, fechas inválidas y prescripciones duplicadas', async () => {
  assert.throws(
    () => parsePatientTreatment(treatment({ activePrescriptions: [
      { ...treatment().activePrescriptions[0], expiresAt: 'mañana' },
    ] })),
    /prescripción activa inválida/,
  );
  const duplicated = treatment().activePrescriptions[0];
  assert.throws(
    () => parsePatientTreatment(treatment({ activePrescriptions: [duplicated, duplicated] })),
    /duplicadas/,
  );
  reply = treatment({ patientId: 'otro-paciente' });
  await assert.rejects(
    medicalCareApi.getPatientTreatment('22222222-2222-4222-8222-222222222222'),
    /tratamiento de otro paciente/,
  );
});

