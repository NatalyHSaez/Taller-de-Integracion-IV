/* global projectRequire, mockModule */
/** Adaptador de Atención: traduce el contrato del backend (domicilia) al modelo de la app. */
const test = require('node:test');
const assert = require('node:assert/strict');

const calls = [];
const replies = [];
mockModule('src/core/infrastructure/http/api-client.ts', {
  apiClient: {
    get: async (path, options) => {
      calls.push({ method: 'GET', path, options });
      return replies.shift();
    },
    post: async (path, body) => {
      calls.push({ method: 'POST', path, body });
      return replies.shift();
    },
    put: async (path, body) => {
      calls.push({ method: 'PUT', path, body });
      return replies.shift();
    },
  },
});

const api = projectRequire('src/modules/consultations/infrastructure/api/consultations-api.ts');

/** ConsultationOut tal como lo responde services/clinico/atencion. */
const CONSULTATION_OUT = {
  id: 'c-1',
  patientId: 'p-1',
  doctorId: 'd-1',
  occurredAt: '2026-11-30T14:00:00Z',
  reason: 'Control de presión',
  clinicalImpression: 'Paciente estable',
  observations: 'HTA controlada',
  indications: 'Dieta hiposódica',
  status: 'DRAFT',
  prescriptions: [
    {
      id: 'rx-1', consultationId: 'c-1', medicationName: 'Losartán', dose: '50 mg', frequency: 'cada 24 h',
      duration: '30 días', durationDays: 30, instructions: null, createdAt: '2026-11-30T14:05:00Z',
    },
  ],
  createdAt: '2026-11-30T14:00:00Z',
  updatedAt: '2026-11-30T14:05:00Z',
  finalizedAt: null,
};

test.beforeEach(() => {
  calls.length = 0;
  replies.length = 0;
});

test('ConsultationOut se traduce: observations → diagnóstico, indications → indicaciones', () => {
  const consultation = api.toConsultation(CONSULTATION_OUT);
  assert.equal(consultation.diagnosis, 'HTA controlada');
  assert.equal(consultation.instructions, 'Dieta hiposódica');
  assert.equal(consultation.status, 'DRAFT');
  assert.deepEqual(consultation.prescriptions[0], {
    id: 'rx-1', medication: 'Losartán', dose: '50 mg', frequency: 'cada 24 h', duration: '30 días',
  });
});

test('el registro clínico se envía con los nombres del backend y vacíos como null', async () => {
  replies.push(CONSULTATION_OUT);
  await api.updateClinicalRecord('c-1', { clinicalImpression: ' Estable ', diagnosis: '', instructions: 'Reposo' });
  assert.equal(calls[0].method, 'PUT');
  assert.equal(calls[0].path, '/consultations/c-1');
  assert.deepEqual(calls[0].body, { clinicalImpression: 'Estable', observations: null, indications: 'Reposo' });
});

test('las prescripciones se guardan como lote (PrescriptionsBatchIn)', async () => {
  replies.push(CONSULTATION_OUT);
  const result = await api.savePrescriptions('c-1', [
    { medication: ' Losartán ', dose: '50 mg', frequency: 'cada 24 h', duration: '30 días' },
  ]);
  assert.equal(calls[0].path, '/consultations/c-1/prescriptions');
  assert.deepEqual(calls[0].body, {
    prescriptions: [{ medicationName: 'Losartán', dose: '50 mg', frequency: 'cada 24 h', duration: '30 días' }],
  });
  assert.equal(result.prescriptions.length, 1);
});

test('las consultas del paciente salen de GET /patients/{id}/consultations paginado', async () => {
  replies.push({ total: 1, page: 1, size: 100, items: [{ ...CONSULTATION_OUT, status: 'FINALIZED', finalizedAt: '2026-11-30T15:00:00Z' }] });
  const items = await api.listPatientConsultations('p-1', 'FINALIZED');
  assert.equal(calls[0].path, '/patients/p-1/consultations');
  assert.deepEqual(calls[0].options.query, { status: 'FINALIZED', page: 1, size: 100 });
  assert.equal(items[0].status, 'FINALIZED');
});

test('errores de subida: 403, 413, 415 y 422 con mensajes claros', () => {
  assert.equal(api.uploadFailure(403, '{"detail":"x","errorCode":"FORBIDDEN"}').message, 'Solo profesionales pueden subir documentos.');
  assert.match(api.uploadFailure(413, '').message, /demasiado grande/);
  assert.match(api.uploadFailure(415, '{"errorCode":"UNSUPPORTED_FILE_TYPE","detail":"x"}').message, /PDF, JPG o PNG/);
  assert.match(api.uploadFailure(422, '{"detail":"campo file requerido"}').message, /campo file requerido/);
  assert.match(api.uploadFailure(409, '{"errorCode":"CONSULTATION_FINALIZED","detail":"x"}').message, /finalizada/);
});

test('el título se usa como nombre de archivo, con la extensión del tipo real', () => {
  assert.equal(api.uploadFileName('Orden de examen', 'IMG_001.jpg', 'image/jpeg'), 'Orden de examen.jpg');
  assert.equal(api.uploadFileName('  Receta: control/1 ', 'x.pdf', 'application/pdf'), 'Receta control 1.pdf');
  assert.equal(api.uploadFileName('', 'escaner.png', 'image/png'), 'escaner.png');
});
