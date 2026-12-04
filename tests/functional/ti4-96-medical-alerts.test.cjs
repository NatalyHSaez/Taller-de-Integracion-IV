/* global projectRequire */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createPatientAlerts } = projectRequire('src/modules/evaluation/application/use-cases/patient-alerts.ts');
const { authSession } = projectRequire('src/core/application/session/auth-session.ts');
const { appState, configureAppState } = projectRequire('src/core/application/session/app-state.ts');
const { configureIdentity } = projectRequire('src/modules/identity/application/ports/identity-port.ts');
const { doctorAlertScope } = projectRequire('src/modules/identity/application/use-cases/doctor-patient-access.ts');
const { configureReadingQueries } = projectRequire('src/modules/monitoring/application/ports/reading-query-port.ts');
const { createDoctorAlertReading } = projectRequire('src/modules/monitoring/application/use-cases/doctor-alert-reading.ts');
const stamp = '2026-11-29T12:00:00Z';
const doctor = { id:'00000000-0000-4000-8000-000000000001', email:'doctor@example.test', fullName:'Doctor de prueba', roles:['DOCTOR'], doctorStatus:'VERIFIED' };
const tokens = { accessToken:'token', refreshToken:'refresh', tokenType:'bearer', expiresIn:900 };
const link = id => ({ patientId:id, fullName:id, relationshipId:`rel-${id}`, relationshipType:'DOCTOR', permissions:[], linkedAt:stamp });
const reading = { readingId:'r', patientId:'p', status:'EVALUATED', measuredAt:stamp, confirmationReasons:[], measurements:[{measurementId:'m1',parameterCode:'SBP',value:162,unit:'mmHg',confirmedByUser:true},{measurementId:'m2',parameterCode:'DBP',value:88,unit:'mmHg',confirmedByUser:true}], evaluation:null };
const alert = (id,status='OPEN') => ({id,readingId:'r',ruleCode:'RULE',severity:'ALTA',explanation:'Resultado de prueba',status,createdAt:stamp,readAt:status==='READ'?stamp:null});
const denied = e => e.status===403;
let links, remote, calls;
async function begin() {
  authSession.clear(); authSession.startBackend(tokens,doctor); links=[link('p'),link('q')]; remote=doctor; calls=[];
  configureIdentity({ revision:authSession.generation, getMe:async()=>{calls.push('me');return remote;},clearCache(){},clearTokens:async()=>{},revoke:async()=>{} });
  configureAppState({ listLinkedPatients:async()=>{calls.push('links');return links;},clearClinicalCache(){} });
  configureReadingQueries({getPatientReading:async(id,r)=>{calls.push([id,r]);return reading;}});
  await appState.loadRealPatients(); appState.selectPatient('p'); calls=[];
}
test('TI4-96: el médico revisa antes de marcar y el resumen es independiente del filtro',async()=>{
  let marks=0; let rows=[alert('a'),alert('b','READ')];
  const c=createPatientAlerts({list:async(_,status)=>rows.filter(a=>!status||a.status===status),markRead:async(_,id)=>{marks++;rows=rows.map(a=>a.id===id?{...a,status:'READ',readAt:stamp}:a);}}, {initialFilter:'OPEN'});
  await c.setPatient('p'); c.open('a',{markAsRead:false}); assert.equal(marks,0);assert.equal(c.selected().status,'OPEN'); assert.equal(c.getState().counts.open,1);
  c.close(); await c.setFilter('READ'); assert.deepEqual(c.openAlerts().map(a=>a.id),['a']);
  await c.setFilter('ALL');c.open('a',{markAsRead:false});await c.markRead('a');assert.equal(marks,1);assert.equal(c.getState().counts.open,0);assert.equal(c.selected().readAt,null);
  await c.refresh();assert.equal(c.selected().readAt,stamp);assert.deepEqual(c.openAlerts(),[]);
});
test('TI4-96: conserva el marcado automático anterior y rechaza alertas inexistentes',async()=>{
  let marks=0;const c=createPatientAlerts({list:async()=>[alert('a')],markRead:async()=>{marks++;}});
  await c.setPatient('p');c.open('missing');assert.equal(c.selected(),null);assert.equal(marks,0);c.open('a');await c.markRead('a');assert.equal(marks,1);
});
test('TI4-96: consulta exacta con identidad y vínculo renovados, conserva todas las mediciones',async()=>{
  await begin();const get=createDoctorAlertReading('p');assert.deepEqual(await get('p','r'),reading);assert.deepEqual(calls,['me','links',['p','r']]);
  await assert.rejects(get('q','r'),denied);assert.equal(calls.length,3);
});
test('TI4-96: no consulta lecturas si el vínculo fue revocado en el servidor',async()=>{
  await begin();links=[link('q')];await assert.rejects(createDoctorAlertReading('p')('p','r'),denied);assert.deepEqual(calls,['me','links']);
});
test('TI4-96: descarta respuestas de otra lectura o paciente y errores del backend',async()=>{
  await begin();for(const row of [{...reading,patientId:'q'},{...reading,readingId:'other'}]){
    configureReadingQueries({getPatientReading:async()=>row});await assert.rejects(createDoctorAlertReading('p')('p','r'),e=>e.status===404);
  }
  configureReadingQueries({getPatientReading:async()=>{throw Object.assign(new Error('FORBIDDEN'),{status:403});}});await assert.rejects(createDoctorAlertReading('p')('p','r'),denied);
});
test('TI4-96: una lectura tardía no se publica tras cambio de paciente o nueva sesión',async()=>{
  for(const change of [()=>appState.selectPatient('q'),()=>authSession.startBackend(tokens,doctor)]){
    await begin();let finish;configureReadingQueries({getPatientReading:()=>new Promise(r=>finish=r)});
    const pending=createDoctorAlertReading('p')('p','r');await new Promise(r=>setImmediate(r));change();finish(reading);await assert.rejects(pending,denied);
  }
});
test('TI4-96: pérdida de verificación impide consultar y un callback viejo no reutiliza otra sesión',async()=>{
  await begin();const old=doctorAlertScope('p');remote={...doctor,doctorStatus:'REJECTED'};await assert.rejects(old.verify());assert.equal(authSession.mode(),null);assert.deepEqual(calls,['me']);
  await begin();await assert.rejects(old.verify(),denied);assert.deepEqual(calls,[]);
});
