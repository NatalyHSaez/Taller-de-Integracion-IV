const test = require('node:test');
const assert = require('node:assert/strict');
const { buildReportHtml } = projectRequire('src/modules/dashboard/infrastructure/pdf-report-builder.ts');
const { readingsToMeasurements } = projectRequire('src/modules/monitoring/domain/reading-to-measurements.ts');
const date = '2026-11-29T12:00:00Z';

test('presión sin pulso se conserva sin inventar HEART_RATE', () => {
  const [bp] = readingsToMeasurements([{ readingId: 'bp', measuredAt: date, measurements: [{ parameterCode: 'SBP', value: 120 }, { parameterCode: 'DBP', value: 80 }] }]);
  assert.equal(bp.type, 'blood_pressure');
  assert.equal(bp.systolic, 120);
  assert.equal(bp.diastolic, 80);
  assert.equal(bp.heartRate, undefined);
});
test('un valor aislado no se convierte en una presión compuesta ficticia', () => {
  const [value] = readingsToMeasurements([{ readingId: 'bp', measuredAt: date, measurements: [{ parameterCode: 'SBP', value: 120 }] }]);
  assert.equal(value.type, 'single_pressure');
  assert.equal(value.parameter, 'SBP');
  assert.equal(value.value, 120);
});
test('reporte: paciente y explicación escapados, sin tratamientos ni pulso inventado', () => {
  const html = buildReportHtml({ patientName: '<script>alert(1)</script>', measurements: [{ id:'bp', type:'blood_pressure', systolic:120, diastolic:80, measuredAt:date }], priorityAlert: {id:'a', readingId:'bp', ruleCode:'r', severity:'ALTA', explanation:'<img src=x onerror=alert(1)>', status:'OPEN', createdAt:date, readAt:null}, generatedAt:new Date(date) });
  assert.match(html, /120 mmHg/);
  assert.match(html, /80 mmHg/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<script>|<img src=x|undefined|NaN|Losartán|<th[^>]*>Pulso/);
});
