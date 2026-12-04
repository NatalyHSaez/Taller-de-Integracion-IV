/* global projectRequire */
const test = require('node:test');
const assert = require('node:assert/strict');
const { appState, clinicalRole, configureAppState, checkLinkedPatients } = projectRequire('src/core/application/session/app-state.ts');
const { authSession } = projectRequire('src/core/application/session/auth-session.ts');
const { configureClinicalRecord } = projectRequire('src/modules/medical-care/application/ports/clinical-record-port.ts');
const { parseConsultations, parseTreatment, parseDocuments, listConsultations, getTreatment, downloadClinicalDocument } = projectRequire('src/modules/medical-care/application/use-cases/clinical-record.ts');
const doctor = { id: 'doctor', roles: ['DOCTOR'], doctorStatus: 'VERIFIED', fullName: 'Médico de prueba', email: 'doctor@example.test' };
const tokens = { accessToken:'token', refreshToken:'refresh', tokenType:'bearer', expiresIn:900 };
const link = (id, relationshipType = 'DOCTOR') => ({ patientId:id, fullName:id, relationshipId:`rel-${id}`, relationshipType, permissions:['MEASUREMENT_CREATE'], linkedAt:'2026-11-01T00:00:00Z' });
const stamp = '2026-11-01T00:00:00Z';
const prescription = { id:'rx', consultationId:'c', medicationName:'Medicamento de prueba', dose:'Dosis de prueba', frequency:'Frecuencia de prueba', duration:null, durationDays:null, instructions:null };
const consultation = { id:'c', patientId:'p', doctorId:'doctor', occurredAt:stamp, reason:'Motivo de prueba', clinicalImpression:null, observations:null, indications:null, status:'FINALIZED', prescriptions:[prescription], finalizedAt:stamp };
const page = { page:1, size:20, total:1, items:[consultation] };
const treatment = { patientId:'p', activePrescriptions:[{...prescription, doctorId:'doctor', prescribedAt:stamp, expiresAt:null}], latestIndications:[{consultationId:'c',doctorId:'doctor',indications:'Indicaciones de prueba',finalizedAt:stamp}] };
const document = { id:'doc', patientId:'p', consultationId:'c', doctorId:'doctor', originalFilename:'documento.pdf', mimeType:'application/pdf', sizeBytes:4, createdAt:stamp, sha256:'a'.repeat(64) };
let links, requests;
async function begin(user=doctor) {
  authSession.clear(); authSession.startBackend(tokens,user); links=[link('p'),link('q'),link('other','CAREGIVER')]; requests=[];
  configureAppState({listLinkedPatients:async()=>links,clearClinicalCache() {}});
  configureClinicalRecord({consultations:async(id,p,s)=>{requests.push(['consultations',id,p,s]);return page;},treatment:async(id)=>{requests.push(['treatment',id]);return treatment;},documents:async(id)=>{requests.push(['documents',id]);return [document];},download:async(id)=>{requests.push(['download',id]);return {bytes:new ArrayBuffer(4),mimeType:'application/pdf'};}});
  await appState.loadRealPatients();appState.selectPatient('p');
}
const invalid = e=>e.code==='INVALID_API_RESPONSE';
const denied = e=>e.status===403;
test('TI4-94: solo admite médico verificado, conserva paciente y cuidador',()=>{
  assert.equal(clinicalRole(doctor),'doctor');
  for(const status of [null,'PENDING','REJECTED',undefined]) assert.equal(clinicalRole({...doctor,doctorStatus:status}),null);
  assert.equal(clinicalRole({...doctor,roles:['ADMIN']}),null);
  assert.equal(clinicalRole({...doctor,roles:['PATIENT']}),'patient');
  assert.equal(clinicalRole({...doctor,roles:['CAREGIVER']}),'caregiver');
});
test('TI4-94: filtra vínculos médicos, no concede escritura y rechaza otros pacientes',async()=>{
  await begin();assert.deepEqual(appState.snapshot().patients.map(p=>p.id),['p','q']);
  assert.deepEqual(appState.snapshot().permissions,{alerts:true,read:true,profile:true,write:false});
  appState.selectPatient('other');assert.equal(appState.snapshot().selectedPatient.id,'p');
  assert.throws(()=>checkLinkedPatients([link('p'),link('p')],'DOCTOR'),invalid);
  await assert.rejects(getTreatment('other'),denied);assert.equal(requests.length,0);
});
test('TI4-94: contrato de consultas conserva paginación, prescripciones y nulos',()=>{
  assert.deepEqual(parseConsultations(page,'p',1,20),page);
  for(const raw of [{...page,page:2},{...page,items:[{...consultation,patientId:'q'}]},{...page,items:[{...consultation,prescriptions:[{...prescription,consultationId:'x'}]}]},{...page,items:[{...consultation,status:'BAD'}]},{...page,items:[{...consultation,reason:undefined}]}]) assert.throws(()=>parseConsultations(raw,'p',1,20),invalid);
  assert.deepEqual(parseConsultations({page:1,size:20,total:0,items:[]},'p',1,20).items,[]);
});
test('TI4-94: tratamiento muestra vigencia informada por el servidor y no inventa prescripciones',()=>{
  assert.deepEqual(parseTreatment(treatment,'p'),treatment);
  assert.throws(()=>parseTreatment(treatment,'q'),invalid);
  assert.throws(()=>parseTreatment({...treatment,activePrescriptions:null},'p'),invalid);
  assert.throws(()=>parseTreatment({...treatment,activePrescriptions:[{...treatment.activePrescriptions[0],expiresAt:'bad'}]},'p'),invalid);
});
test('TI4-94: documentos rechazan paciente ajeno, duplicados, tipo y tamaño no permitidos',()=>{
  assert.deepEqual(parseDocuments([{...document,downloadUrl:'https://no-se-utiliza.example'}],'p'),[document]);
  for(const list of [[{...document,patientId:'q'}],[document,document],[{...document,mimeType:'text/html'}],[{...document,sizeBytes:11*1024*1024}],[{...document,sha256:'bad'}]]) assert.throws(()=>parseDocuments(list,'p'),invalid);
});
test('TI4-94: las consultas y descargas consumen el puerto real y solo documentos del listado autorizado',async()=>{
  await begin();assert.deepEqual(await listConsultations('p'),page);assert.deepEqual(await getTreatment('p'),treatment);
  assert.equal((await downloadClinicalDocument('p','doc')).bytes.byteLength,4);
  await assert.rejects(downloadClinicalDocument('p','foreign'),e=>e.status===404);
  assert.deepEqual(requests,[['consultations','p',1,20],['treatment','p'],['documents','p'],['download','doc'],['documents','p']]);
});
test('TI4-94: respuesta tardía tras cambiar paciente o perder vínculo no publica datos',async()=>{
  await begin();let finish;configureClinicalRecord({treatment:()=>new Promise(r=>finish=r)});
  const pending=getTreatment('p');appState.selectPatient('q');finish(treatment);await assert.rejects(pending,denied);
  appState.selectPatient('p');const revoked=getTreatment('p');links=[link('q')];await appState.loadRealPatients();finish(treatment);await assert.rejects(revoked,denied);
});
test('TI4-94: logout o pérdida de verificación descarta descarga pendiente',async()=>{
  await begin();let finish;configureClinicalRecord({documents:async()=>[document],download:()=>new Promise(r=>finish=r)});
  const pending=downloadClinicalDocument('p','doc');await new Promise(r=>setImmediate(r));authSession.clear();finish({bytes:new ArrayBuffer(4),mimeType:'application/pdf'});await assert.rejects(pending,denied);
  await begin();authSession.setUser({...doctor,doctorStatus:'REJECTED'});await assert.rejects(getTreatment('p'),denied);
});
test('TI4-94: no entrega archivo con tamaño o MIME distintos al contrato',async()=>{
  await begin();configureClinicalRecord({documents:async()=>[document],download:async()=>({bytes:new ArrayBuffer(5),mimeType:'application/pdf'})});await assert.rejects(downloadClinicalDocument('p','doc'),invalid);
  configureClinicalRecord({documents:async()=>[document],download:async()=>({bytes:new ArrayBuffer(4),mimeType:'text/html'})});await assert.rejects(downloadClinicalDocument('p','doc'),invalid);
});
test('TI4-94: reutiliza series reales con fechas y unidades, sin inventar puntos',async()=>{
  const { configureReadingQueries } = projectRequire('src/modules/monitoring/application/ports/reading-query-port.ts');
  const { loadClinicalSeries } = projectRequire('src/modules/medical-care/application/use-cases/clinical-record.ts');
  await begin(); const calls=[];
  configureReadingQueries({getPatientMeasurements:async(id,q)=>{calls.push([id,q]);return q.parameterCode==='GLUCOSE'?[{readingId:'r',measuredAt:stamp,parameterCode:'GLUCOSE',value:115,unit:'mg/dL'}]:[];}});
  const data=await loadClinicalSeries('p',30,new Date('2026-11-15T12:00:00Z'));
  assert.equal(calls.length,5);assert.ok(calls.every(([id])=>id==='p'));assert.deepEqual(data.find(x=>x.series.parameterCode==='GLUCOSE').series.points,[{readingId:'r',measuredAt:stamp,value:115}]);
  assert.equal(data.find(x=>x.series.parameterCode==='SBP').series.points.length,0);
});
