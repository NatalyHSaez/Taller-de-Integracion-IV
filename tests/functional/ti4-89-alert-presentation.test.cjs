const test = require('node:test');
const assert = require('node:assert/strict');
const { renderToStaticMarkup } = require('react-dom/server');
const { ClinicalSeverityColors, Colors } = projectRequire('src/shared/presentation/theme.ts');
const { severityOf } = projectRequire('src/modules/evaluation/presentation/components/alerts-view.tsx');
const { evaluationPresentation } = projectRequire('src/modules/monitoring/presentation/components/evaluation-presentation.ts');
const { AlertConditions, activeAlertConditions } = projectRequire('src/modules/evaluation/presentation/components/alert-conditions.tsx');

test('TI4-89: colores diferenciados y coherentes en alertas y evaluaciones', () => {
  assert.equal(new Set(Object.values(ClinicalSeverityColors).map(x=>x.foreground)).size, 4);
  for (const severity of Object.keys(ClinicalSeverityColors)) {
    assert.deepEqual(severityOf(severity).colors, ClinicalSeverityColors[severity]);
    assert.deepEqual(evaluationPresentation({status:'ALERTA', severity}).colors, ClinicalSeverityColors[severity]);
  }
});
test('TI4-89: contexto muestra únicamente condiciones activas del backend y distingue error y ausencia de permiso', () => {
  const items = [{conditionCode:'A',name:'Condición activa',status:'active',startedAt:null},{conditionCode:'B',name:'Condición inactiva',status:'inactive',startedAt:null}];
  assert.deepEqual(activeAlertConditions(items), [items[0]]);
  const view = overrides => renderToStaticMarkup(AlertConditions({items,loading:false,error:null,allowed:true,theme:Colors.light,...overrides}));
  assert.match(view({}), /Condición activa/);
  assert.doesNotMatch(view({}), /Condición inactiva/);
  assert.match(view({allowed:false}), /No tienes permiso/);
  assert.doesNotMatch(view({allowed:false}), /Condición activa/);
  assert.match(view({items:[],error:'Error real'}), /Error real/);
  assert.match(view({items:[]}), /No hay condiciones activas/);
});
