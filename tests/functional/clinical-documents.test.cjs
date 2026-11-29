/* global projectRequire */
/** Documentos clínicos: nombre, formato, filtros y conteos de la pantalla Documentos. */
const test = require('node:test');
const assert = require('node:assert/strict');

const docs = projectRequire('src/modules/care/domain/clinical-document.ts');
const DEMO_DOCUMENTS = [{ id: 'receta-medica', fileName: 'Receta médica.pdf', kind: 'prescription' }, { id: 'orden-examenes', fileName: 'Orden de exámenes.pdf', kind: 'exam_order' }];

test('título y formato a partir del nombre del archivo', () => {
  assert.equal(docs.documentTitle('Receta médica.pdf'), 'Receta médica');
  assert.equal(docs.documentFormat('Receta médica.pdf'), 'PDF');
  assert.equal(docs.documentTitle('informe'), 'informe');
  assert.equal(docs.documentFormat('informe'), null);
});

test('filtros y conteos por tipo', () => {
  const counts = docs.countByKind(DEMO_DOCUMENTS);
  assert.deepEqual(counts, { ALL: 2, prescription: 1, exam_order: 1, other: 0 });
  assert.deepEqual(docs.filterDocuments(DEMO_DOCUMENTS, 'prescription').map((d) => d.id), ['receta-medica']);
  assert.equal(docs.filterDocuments(DEMO_DOCUMENTS, 'ALL').length, 2);
  assert.equal(docs.filterDocuments(DEMO_DOCUMENTS, 'other').length, 0);
});

