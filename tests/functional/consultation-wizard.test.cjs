/* global projectRequire */
/** Asistente de consulta: orden de pasos y validación antes de avanzar. */
const test = require('node:test');
const assert = require('node:assert/strict');

const wizard = projectRequire('src/modules/consultations/application/use-cases/consultation-wizard.ts');

test('los cinco pasos en orden, con navegación adelante y atrás', () => {
  assert.deepEqual([...wizard.WIZARD_STEPS], ['patient', 'clinical', 'prescriptions', 'documents', 'review']);
  assert.equal(wizard.nextStep('patient'), 'clinical');
  assert.equal(wizard.nextStep('review'), null);
  assert.equal(wizard.previousStep('patient'), null);
  assert.equal(wizard.previousStep('documents'), 'prescriptions');
  assert.equal(wizard.stepNumber('review'), 5);
});

test('el paso de paciente exige paciente y motivo', () => {
  const draft = wizard.createWizardDraft();
  assert.equal(wizard.validateStep('patient', draft).valid, false);
  draft.patientId = 'pac-1';
  assert.equal(wizard.validateStep('patient', draft).valid, false);
  draft.reason = 'Control de presión';
  assert.equal(wizard.validateStep('patient', draft).valid, true);
});

test('guardar el registro clínico no exige impresión; finalizar sí', () => {
  const draft = { ...wizard.createWizardDraft('pac-1'), reason: 'Control' };
  assert.equal(wizard.validateStep('clinical', draft).valid, true);
  assert.equal(wizard.validateStep('review', draft).valid, false);
  draft.clinicalImpression = 'Sin hallazgos';
  assert.equal(wizard.validateStep('review', draft).valid, true);
});

test('las prescripciones incompletas bloquean el avance', () => {
  const draft = wizard.createWizardDraft('pac-1');
  draft.prescriptions = [{ medication: 'Ibuprofeno', dose: '400 mg', frequency: '', duration: '3 días' }];
  assert.equal(wizard.validateStep('prescriptions', draft).valid, false);
  draft.prescriptions[0].frequency = 'cada 8 h';
  assert.equal(wizard.validateStep('prescriptions', draft).valid, true);
});

test('adjuntos: PDF, JPG o PNG, como el backend', () => {
  assert.equal(wizard.validateAttachment({ name: 'orden.pdf' }).valid, true);
  assert.equal(wizard.validateAttachment({ name: 'radiografia.jpg', mimeType: 'image/jpeg' }).valid, true);
  assert.equal(wizard.validateAttachment({ name: 'escaner.png' }).valid, true);
  assert.equal(wizard.validateAttachment({ name: 'nota.docx' }).valid, false);
});
