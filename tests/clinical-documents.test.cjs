/* global projectRequire */
/** Documentos clínicos del paciente: nombre, tipo, tamaño, fecha, paginación y datos de ejemplo. */
const test = require('node:test');
const assert = require('node:assert/strict');

const docs = projectRequire('src/modules/care/domain/clinical-document.ts');
const { DEMO_DOCUMENTS } = projectRequire('src/modules/care/infrastructure/demo-documents.ts');

test('título y etiqueta de tipo a partir del archivo', () => {
  assert.equal(docs.documentTitle('Receta médica.pdf'), 'Receta médica');
  assert.equal(docs.documentTitle('informe'), 'informe');
  assert.equal(docs.mimeLabel('application/pdf'), 'PDF');
  assert.equal(docs.mimeLabel('image/jpeg'), 'JPG');
  assert.equal(docs.mimeLabel('image/png'), 'PNG');
});

test('solo acepta los tipos que devuelve el backend', () => {
  assert.equal(docs.isDocumentMimeType('image/png'), true);
  assert.equal(docs.isDocumentMimeType('text/plain'), false);
  assert.equal(docs.isDocumentMimeType('application/msword'), false);
});

test('tamaño legible', () => {
  assert.equal(docs.formatFileSize(512), '512 B');
  assert.equal(docs.formatFileSize(1536), '1,5 KB');
  assert.equal(docs.formatFileSize(184320), '180 KB');
  assert.equal(docs.formatFileSize(2 * 1024 * 1024), '2 MB');
});

test('fecha: válida en español o vacía si no lo es', () => {
  assert.notEqual(docs.formatDocumentDate('2026-11-20T15:30:00-03:00'), '');
  assert.equal(docs.formatDocumentDate('no es una fecha'), '');
});

test('paginación: página, última página y fuera de rango', () => {
  const all = [1, 2, 3, 4, 5];
  assert.deepEqual(docs.pageOf(all, 1, 2), [1, 2]);
  assert.deepEqual(docs.pageOf(all, 3, 2), [5]);
  assert.deepEqual(docs.pageOf(all, 4, 2), []);
});

test('datos de ejemplo tienen la forma del modelo real', () => {
  assert.equal(DEMO_DOCUMENTS.length, 2);
  for (const doc of DEMO_DOCUMENTS) {
    assert.ok(docs.isDocumentMimeType(doc.mimeType));
    assert.ok(doc.sizeBytes > 0);
  }
});
