const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = p => fs.readFileSync(path.join(__dirname, '../..', p), 'utf8');

test('alertas: textos coherentes en paciente, cuidador y médico sin renombrar estados API', () => {
  const view = read('src/modules/evaluation/presentation/components/alerts-view.tsx');
  assert.match(view, /OPEN: 'No leída'/);
  assert.match(view, /READ: 'Leída'/);
  assert.match(view, /value: 'OPEN', label: 'No leídas'/);
  const patient = read('src/modules/evaluation/presentation/screens/patient-alerts-screen.tsx');
  assert.equal((patient.match(/status === 'OPEN' \? 'No leídas' : 'Leídas'/g) || []).length, 2);
  assert.match(patient, /No hay alertas sin leer\./);
  const doctor = read('src/modules/evaluation/presentation/screens/medical-alerts-screen.tsx');
  assert.match(doctor, /value: 'OPEN', label: 'No leídas'/);
  assert.match(doctor, /value: 'READ', label: 'Leídas'/);
  assert.match(doctor, /alert.status === 'OPEN' \? 'No leída' : 'Leída'/);
  assert.match(doctor, /Alertas no leídas:/);
  assert.match(read('src/modules/medical-care/presentation/screens/clinical-record-screen.tsx'), /Alertas no leídas:/);
  const home = read('src/modules/dashboard/presentation/screens/home-screen.tsx');
  assert.match(home, /Tienes una alerta sin leer/);
  assert.match(home, /accessibilityLabel="Ver alerta sin leer"/);
  assert.match(read('app/(tabs)/_layout.tsx'), /\$\{count\} sin leer/);
  for (const source of [view, patient, doctor, home]) assert.doesNotMatch(source, /Abiertas|alerta activa|Alertas abiertas/);
});
