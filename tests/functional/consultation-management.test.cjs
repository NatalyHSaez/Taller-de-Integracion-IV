/* global projectRequire, __dirname */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { ApiError } = projectRequire('src/core/domain/errors/index.ts');
const {
  createConsultationManagementController,
  describeManagementError,
} = projectRequire('src/modules/medical-care/application/use-cases/consultation-management.ts');

const draft = (overrides = {}) => ({
  id: 'c1', patientId: 'p1', doctorId: 'd1', occurredAt: '2026-11-28T14:30:00Z',
  reason: 'Control clínico', clinicalImpression: null, observations: null, indications: null,
  status: 'DRAFT', prescriptions: [], createdAt: '2026-11-28T14:30:00Z',
  updatedAt: '2026-11-28T14:30:00Z', finalizedAt: null, ...overrides,
});

function gateway(overrides = {}) {
  const calls = [];
  return {
    calls,
    getConsultationDetail: async (id) => draft({ id }),
    createConsultation: async (body) => { calls.push(['create', body]); return draft(); },
    updateConsultation: async (id, body) => { calls.push(['update', id, body]); return draft({ ...body, id }); },
    savePrescriptions: async (id, body) => { calls.push(['prescriptions', id, body]); return draft({ id }); },
    finalizeConsultation: async (id) => { calls.push(['finalize', id]); return draft({ id, status: 'FINALIZED', finalizedAt: '2026-11-28T15:00:00Z' }); },
    ...overrides,
  };
}

test('el flujo crea el borrador una sola vez incluso con doble envío', async () => {
  let resolve;
  const api = gateway({
    createConsultation: (body) => new Promise((done) => {
      api.calls.push(['create', body]);
      resolve = () => done(draft());
    }),
  });
  const controller = createConsultationManagementController(api);
  const body = { patientId: 'p1', reason: '  Control clínico  ', occurredAt: '2026-11-28T14:30:00Z' };
  const first = controller.create(body);
  const second = controller.create(body);
  assert.equal(first, second);
  assert.equal(api.calls.length, 1);
  assert.equal(controller.getState().action, 'create');
  resolve();
  const item = await first;
  assert.equal(item.status, 'DRAFT');
  assert.equal(api.calls[0][1].reason, 'Control clínico');
  assert.equal(controller.getState().success, 'Atención creada como borrador.');
});

test('edita datos, reemplaza prescripciones y finaliza el borrador', async () => {
  const api = gateway();
  const controller = createConsultationManagementController(api);
  await controller.open('c1');
  await controller.update({
    reason: 'Control clínico', occurredAt: '2026-11-28T14:30:00Z',
    clinicalImpression: 'Estable', observations: 'Sin novedad', indications: 'Control diario',
  });
  await controller.savePrescriptions({
    prescriptions: [{ medicationName: 'Losartán', dose: '50 mg', frequency: 'Diaria', duration: '30 días', instructions: null }],
    indications: 'Control diario',
  });
  const finalized = await controller.finalize();
  assert.equal(finalized.status, 'FINALIZED');
  assert.deepEqual(api.calls.map((call) => call[0]), ['update', 'prescriptions', 'finalize']);
  assert.equal(controller.getState().item.status, 'FINALIZED');
});

test('valida el formulario y traduce los errores esperados por TI4-80', async () => {
  const api = gateway();
  const controller = createConsultationManagementController(api);
  assert.equal((await controller.create({ patientId: 'p1', reason: 'x', occurredAt: 'fecha' })), null);
  assert.match(controller.getState().error.message, /motivo/i);
  assert.equal(api.calls.length, 0);

  assert.equal(describeManagementError(new ApiError({ code: 'FORBIDDEN', status: 403, message: 'x' })).message,
    'No tienes permiso para esta acción.');
  assert.equal(describeManagementError(new ApiError({ code: 'VALIDATION_ERROR', status: 422, message: 'x' })).kind,
    'validation');
  assert.equal(describeManagementError(new ApiError({ code: 'CONSULTATION_NOT_FOUND', status: 404, message: 'x' })).message,
    'Atención no encontrada.');
  assert.equal(describeManagementError(new ApiError({ code: 'CONSULTATION_FINALIZED', status: 409, message: 'x' })).kind,
    'conflict');
});

test('las rutas y pantallas exponen el flujo profesional completo', () => {
  const root = path.resolve(__dirname, '..', '..');
  const editor = fs.readFileSync(path.join(root, 'src', 'modules', 'medical-care', 'presentation', 'screens', 'consultation-editor-screen.tsx'), 'utf8');
  const list = fs.readFileSync(path.join(root, 'src', 'modules', 'medical-care', 'presentation', 'screens', 'medical-care-screen.tsx'), 'utf8');
  const detail = fs.readFileSync(path.join(root, 'src', 'modules', 'medical-care', 'presentation', 'screens', 'consultation-detail-screen.tsx'), 'utf8');
  const createRoute = fs.readFileSync(path.join(root, 'app', 'atencion', 'nueva.tsx'), 'utf8');
  const editRoute = fs.readFileSync(path.join(root, 'app', 'atencion', '[consultationId]', 'editar.tsx'), 'utf8');
  assert.match(editor, /user\?\.role !== 'doctor'/);
  assert.match(editor, /Crear borrador/);
  assert.match(editor, /Guardar datos clínicos/);
  assert.match(editor, /Guardar prescripciones/);
  assert.match(editor, /Finalizar atención/);
  assert.match(list, /Nueva atención/);
  assert.match(detail, /Editar atención/);
  assert.match(createRoute, /consultation-editor-screen/);
  assert.match(editRoute, /consultation-editor-screen/);
});
