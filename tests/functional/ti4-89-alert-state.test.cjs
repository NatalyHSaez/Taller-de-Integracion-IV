const test = require('node:test');
const assert = require('node:assert/strict');
const { createPatientAlerts, scopeAlertsService } = projectRequire('src/modules/evaluation/application/use-cases/patient-alerts.ts');
const alert = (id) => ({ id, readingId: 'r', ruleCode: 'R', severity: 'ALTA', explanation: 'Resultado de prueba', status: 'OPEN', createdAt: '2026-11-29T12:00:00Z', readAt: null });
function deferred() { let resolve, reject; const promise = new Promise((a,b) => { resolve=a; reject=b; }); return { promise, resolve, reject }; }

test('TI4-89: actualización optimista comparte contador y lista, revierte ante fallo y permite reintentar', async () => {
  let gate = deferred(), calls = 0;
  const controller = createPatientAlerts({ list: async () => [alert('a'), alert('b')], markRead: () => { calls++; return gate.promise; } }, {initialFilter:'OPEN'});
  await controller.setPatient('p');
  controller.open('a');
  const pending = controller.markRead('a');
  assert.equal(calls, 1);
  assert.deepEqual(controller.getState().counts, {all:2,open:1,read:1});
  assert.deepEqual(controller.getState().items.map(x=>x.id), ['b']);
  assert.equal(controller.selected().status, 'READ');
  assert.equal(controller.selected().readAt, null);
  gate.reject(new Error('network')); await pending;
  assert.equal(controller.getState().counts.open, 2);
  assert.equal(controller.selected().status, 'OPEN');
  assert.equal(controller.getState().markError.kind, 'network');
  gate = deferred();
  const again = controller.markRead('a');
  gate.resolve(); await again;
  assert.equal(controller.getState().counts.open, 1);
  assert.equal(controller.selected().readAt, null);
});

test('TI4-89: revocación durante marcado elimina alertas y contador en lugar de restaurarlos', async () => {
  const gate = deferred();
  const controller = createPatientAlerts({ list: async () => [alert('a')], markRead: () => gate.promise });
  await controller.setPatient('p');
  const pending = controller.markRead('a');
  gate.reject({status:403}); await pending;
  assert.deepEqual(controller.getState().items, []);
  assert.equal(controller.getState().counts, null);
  assert.equal(controller.getState().error.kind, 'forbidden');
});

test('TI4-89: cambio de sesión, paciente o permiso bloquea callbacks antiguos antes y después de consultar', async () => {
  let allowed = true, calls = 0;
  const gate = deferred();
  const service = scopeAlertsService({ list: () => { calls++; return gate.promise; }, markRead: async () => { calls++; } }, id => allowed && id === 'p');
  await assert.rejects(service.list('other'), {status:403});
  const pending = service.list('p');
  allowed = false; gate.resolve([alert('a')]);
  await assert.rejects(pending, {status:403});
  await assert.rejects(service.markRead('p','a'), {status:403});
  assert.equal(calls, 1);
});
