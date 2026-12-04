/* global projectRequire, __dirname */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { ApiError } = projectRequire('src/core/domain/errors/index.ts');
const {
  classifyConsultationError,
  createConsultationDetailController,
  createConsultationsController,
  createTreatmentController,
} = projectRequire('src/modules/medical-care/application/use-cases/consultations.ts');

const item = (id, patientId = 'p1', doctorId = 'd1') => ({
  id,
  patientId,
  doctorId,
  occurredAt: '2026-11-20T15:00:00Z',
  reason: `Control ${id}`,
  clinicalImpression: null,
  observations: null,
  indications: null,
  status: 'FINALIZED',
  prescriptions: [],
  createdAt: '2026-11-20T15:00:00Z',
  updatedAt: '2026-11-20T15:00:00Z',
  finalizedAt: '2026-11-20T15:00:00Z',
});
function gateway(overrides = {}) {
  const calls = [];
  return {
    calls,
    getConsultations: async (patientId, page, size) => {
      calls.push({ patientId, page, size });
      const all = [item(`${patientId}-1`, patientId), item(`${patientId}-2`, patientId), item(`${patientId}-3`, patientId)];
      return { total: all.length, page, size, items: all.slice((page - 1) * size, page * size) };
    },
    getConsultationDetail: async (id) => item(id),
    getPatientTreatment: async (patientId) => ({
      patientId,
      activePrescriptions: [{
        id: `${patientId}-rx`, consultationId: `${patientId}-1`, doctorId: 'd1', medicationName: 'Losartán',
        dose: '50 mg', frequency: 'Cada 24 horas', duration: '30 días', durationDays: 30,
        instructions: 'Tomar en la mañana', prescribedAt: '2026-11-20T15:00:00Z', expiresAt: '2026-12-20T15:00:00Z',
      }],
      latestIndications: [{
        consultationId: `${patientId}-1`, doctorId: 'd1', indications: 'Control diario', finalizedAt: '2026-11-20T15:00:00Z',
      }],
    }),
    getDoctors: async () => [{ id: 'd1', fullName: 'Dra. Ana Pérez' }],
    ...overrides,
  };
}

test('lista pagina y resuelve el nombre del profesional', async () => {
  const api = gateway();
  const store = createConsultationsController(api, { pageSize: 2 });
  await store.setPatient('p1');
  assert.deepEqual(store.getState().items.map((row) => row.id), ['p1-1', 'p1-2']);
  assert.equal(store.getState().doctorNames.d1, 'Dra. Ana Pérez');
  assert.equal(store.getState().total, 3);
  await store.loadMore();
  assert.deepEqual(store.getState().items.map((row) => row.id), ['p1-1', 'p1-2', 'p1-3']);
  assert.deepEqual(api.calls, [
    { patientId: 'p1', page: 1, size: 2 },
    { patientId: 'p1', page: 2, size: 2 },
  ]);
});

test('cambiar de paciente limpia resultados e ignora respuestas tardías', async () => {
  const pending = new Map();
  const api = gateway({
    getConsultations: (patientId, page, size) => new Promise((resolve) => pending.set(patientId, () => resolve({ total: 1, page, size, items: [item(`${patientId}-1`, patientId)] }))),
  });
  const store = createConsultationsController(api);
  const first = store.setPatient('p1');
  const second = store.setPatient('p2');
  assert.deepEqual(store.getState().items, []);
  pending.get('p2')();
  await second;
  pending.get('p1')();
  await first;
  assert.equal(store.getState().patientId, 'p2');
  assert.deepEqual(store.getState().items.map((row) => row.id), ['p2-1']);
});

test('403, 404 y red entregan mensajes de la tarea', async () => {
  const forbidden = gateway({
    getConsultations: async () => { throw new ApiError({ code: 'FORBIDDEN', status: 403, message: 'x' }); },
  });
  const store = createConsultationsController(forbidden);
  await store.setPatient('p1');
  assert.equal(store.getState().error.message, 'No tienes acceso a este paciente.');

  assert.equal(classifyConsultationError(new ApiError({ code: 'CONSULTATION_NOT_FOUND', status: 404, message: 'x' })).message, 'Atención no encontrada.');
  assert.equal(classifyConsultationError(new TypeError('Network request failed')).kind, 'network');
});

test('detalle carga la atención, profesional y permite reintentar', async () => {
  let fails = true;
  const api = gateway({
    getConsultationDetail: async (id) => {
      if (fails) throw new ApiError({ code: 'CONSULTATION_NOT_FOUND', status: 404, message: 'x' });
      return item(id);
    },
  });
  const detail = createConsultationDetailController(api);
  await detail.open('c1');
  assert.equal(detail.getState().error.message, 'Atención no encontrada.');
  fails = false;
  await detail.retry();
  assert.equal(detail.getState().item.id, 'c1');
  assert.equal(detail.getState().doctorName, 'Dra. Ana Pérez');
});

test('tratamiento carga prescripciones e indicaciones y conserva datos si falla una actualización', async () => {
  let failRefresh = false;
  const api = gateway({
    getPatientTreatment: async (patientId) => {
      if (failRefresh) throw new TypeError('Network request failed');
      return gateway().getPatientTreatment(patientId);
    },
  });
  const treatmentStore = createTreatmentController(api);
  await treatmentStore.setPatient('p1');
  assert.equal(treatmentStore.getState().treatment.activePrescriptions[0].medicationName, 'Losartán');
  assert.equal(treatmentStore.getState().treatment.latestIndications[0].indications, 'Control diario');
  failRefresh = true;
  await treatmentStore.refresh();
  assert.equal(treatmentStore.getState().treatment.patientId, 'p1');
  assert.equal(treatmentStore.getState().error.kind, 'network');
});

test('tratamiento descarta respuestas tardías al cambiar de paciente', async () => {
  const pending = new Map();
  const api = gateway({
    getPatientTreatment: (patientId) => new Promise((resolve) => pending.set(patientId, () => resolve({
      patientId, activePrescriptions: [], latestIndications: [],
    }))),
  });
  const treatmentStore = createTreatmentController(api);
  const first = treatmentStore.setPatient('p1');
  const second = treatmentStore.setPatient('p2');
  pending.get('p2')();
  await second;
  pending.get('p1')();
  await first;
  assert.equal(treatmentStore.getState().patientId, 'p2');
  assert.equal(treatmentStore.getState().treatment.patientId, 'p2');
});

test('las rutas delegan al módulo real y no muestran el placeholder anterior', () => {
  const root = path.resolve(__dirname, '..', '..');
  const route = fs.readFileSync(path.join(root, 'app', '(tabs)', 'atencion.tsx'), 'utf8');
  const list = fs.readFileSync(path.join(root, 'src', 'modules', 'medical-care', 'presentation', 'screens', 'medical-care-screen.tsx'), 'utf8');
  const detail = fs.readFileSync(path.join(root, 'src', 'modules', 'medical-care', 'presentation', 'screens', 'consultation-detail-screen.tsx'), 'utf8');
  const treatmentScreen = fs.readFileSync(path.join(root, 'src', 'modules', 'medical-care', 'presentation', 'screens', 'treatment-screen.tsx'), 'utf8');
  const documents = fs.readFileSync(path.join(root, 'src', 'modules', 'medical-care', 'presentation', 'screens', 'documents-screen.tsx'), 'utf8');
  const documentsRoute = fs.readFileSync(path.join(root, 'app', '(tabs)', 'documentos', 'index.tsx'), 'utf8');
  assert.match(route, /medical-care\/presentation\/screens\/medical-care-screen/);
  assert.match(list, /createConsultationsController/);
  assert.match(list, /Cargar más/);
  assert.match(detail, /Impresión clínica/);
  assert.match(detail, /Prescripciones/);
  assert.match(list, /RefreshControl/);
  assert.match(treatmentScreen, /createTreatmentController/);
  assert.match(treatmentScreen, /Prescripciones vigentes/);
  // Documentos ya consume el backend real a través del puerto de documentos (sin datos de ejemplo).
  assert.match(documents, /usePatientDocuments/);
  assert.doesNotMatch(documents, /DEMO_DOCUMENTS|demo-documents/);
  assert.match(documentsRoute, /medical-care\/presentation\/screens\/documents-screen/);
  assert.doesNotMatch(documentsRoute, /DEMO_DOCUMENTS|demo-documents/);
  assert.doesNotMatch(list, /Módulo de consultas en desarrollo/);
});

