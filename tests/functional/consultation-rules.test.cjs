/* global projectRequire */
/** Consultas domiciliarias: reglas de PDF, permisos de modificación/visualización y finalización. */
const test = require('node:test');
const assert = require('node:assert/strict');

const rules = projectRequire('src/modules/consultations/domain/consultation.ts');

const DOCTOR = { userId: 'doc-1', role: 'DOCTOR' };
const OTHER_DOCTOR = { userId: 'doc-2', role: 'DOCTOR' };
const PATIENT = { userId: 'pac-1', role: 'PATIENT' };
const CAREGIVER = { userId: 'cui-1', role: 'CAREGIVER' };

const base = {
  id: 'c1', patientId: 'pac-1', doctorId: 'doc-1', reason: 'Control', clinicalImpression: 'Estable',
  diagnosis: '', instructions: '', prescriptions: [], documents: [],
  createdAt: '2026-11-01T10:00:00Z', finalizedAt: null,
};
const draft = { ...base, status: 'DRAFT' };
const finalized = { ...base, status: 'FINALIZED', finalizedAt: '2026-11-02T10:00:00Z' };

test('se aceptan PDF, JPG y PNG, como el backend', () => {
  assert.equal(rules.isAcceptedAttachment({ name: 'examen.pdf', mimeType: 'application/pdf' }), true);
  assert.equal(rules.isAcceptedAttachment({ name: 'EXAMEN.PDF' }), true);
  assert.equal(rules.isAcceptedAttachment({ name: 'foto.jpg', mimeType: 'image/jpeg' }), true);
  assert.equal(rules.isAcceptedAttachment({ name: 'radiografia.PNG' }), true);
  assert.equal(rules.isAcceptedAttachment({ name: 'informe.pdf', mimeType: 'image/png' }), false);
  assert.equal(rules.isAcceptedAttachment({ name: 'nota.docx' }), false);
  assert.equal(rules.validateAttachmentFile({ name: 'foto.gif' }).valid, false);
});

test('solo el médico tratante modifica, en borrador o finalizada', () => {
  assert.equal(rules.canModifyConsultation(draft, DOCTOR), true);
  assert.equal(rules.canModifyConsultation(finalized, DOCTOR), true);
  assert.equal(rules.canModifyConsultation(finalized, OTHER_DOCTOR), false);
  assert.equal(rules.canModifyConsultation(finalized, PATIENT), false);
  assert.equal(rules.canModifyConsultation(draft, CAREGIVER), false);
});

test('el paciente solo ve consultas finalizadas; el médico ve todas las suyas', () => {
  assert.equal(rules.canViewConsultation(draft, PATIENT), false);
  assert.equal(rules.canViewConsultation(finalized, PATIENT), true);
  assert.equal(rules.canViewConsultation(finalized, { userId: 'pac-2', role: 'PATIENT' }), false);
  assert.equal(rules.canViewConsultation(draft, DOCTOR), true);
  assert.equal(rules.canViewConsultation(finalized, OTHER_DOCTOR), false);
  assert.equal(rules.canViewConsultation(finalized, CAREGIVER), false);
});

test('no se finaliza sin impresión clínica', () => {
  assert.equal(rules.validateFinalization({ status: 'DRAFT', clinicalImpression: '   ' }).valid, false);
  assert.equal(rules.validateFinalization({ status: 'DRAFT', clinicalImpression: 'Afebril' }).valid, true);
  assert.equal(rules.validateFinalization({ status: 'FINALIZED', clinicalImpression: 'Afebril' }).valid, false);
});

test('una prescripción exige medicamento, dosis, frecuencia y duración', () => {
  const complete = { medication: 'Paracetamol', dose: '500 mg', frequency: 'cada 8 h', duration: '5 días' };
  assert.equal(rules.validatePrescription(complete).valid, true);
  for (const field of ['medication', 'dose', 'frequency', 'duration']) {
    assert.equal(rules.validatePrescription({ ...complete, [field]: ' ' }).valid, false, field);
  }
});

test('la atención del paciente lista solo finalizadas, de él, más recientes primero', () => {
  const older = { ...finalized, id: 'old', finalizedAt: '2026-10-01T10:00:00Z' };
  const otherPatient = { ...finalized, id: 'ajena', patientId: 'pac-2' };
  const list = rules.patientVisibleConsultations([older, draft, finalized, otherPatient], 'pac-1');
  assert.deepEqual(list.map((c) => c.id), ['c1', 'old']);
});

test('validación de motivo', () => {
  assert.equal(rules.validateReason('  ').valid, false);
  assert.equal(rules.validateReason('Dolor lumbar').valid, true);
});

test('adjuntos: tamaño máximo de 10 MB, fotos sin extensión y título obligatorio', () => {
  assert.equal(rules.validateAttachmentFile({ name: 'foto.jpg', sizeBytes: 11 * 1024 * 1024 }).valid, false);
  assert.equal(rules.validateAttachmentFile({ name: 'foto.jpg', sizeBytes: 0 }).valid, false);
  assert.equal(rules.validateAttachmentFile({ name: 'foto.jpg', sizeBytes: 2048 }).valid, true);
  assert.equal(rules.attachmentMimeType({ name: 'IMG_0001', mimeType: 'image/jpeg' }), 'image/jpeg');
  assert.equal(rules.validateDocumentTitle('  ').valid, false);
  assert.equal(rules.validateDocumentTitle('Hemograma').valid, true);
  assert.equal(rules.validateReason('ab').valid, false);
});
