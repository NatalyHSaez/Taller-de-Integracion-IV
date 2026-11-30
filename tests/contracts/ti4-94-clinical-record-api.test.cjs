/* global mockModule, projectRequire */
const test = require('node:test');const assert=require('node:assert/strict');
const calls=[];let response;
mockModule('src/core/infrastructure/http/api-client.ts',{apiClient:{get:async(path,options)=>{calls.push([path,options]);return []; }},fetchWithAuth:async(path,options)=>{calls.push([path,options]);return response;}});
const {clinicalRecordApi}=projectRequire('src/modules/medical-care/infrastructure/api/clinical-record-api.ts');
test('TI4-94: adaptador usa rutas reales, paginación y descarga autenticada',async()=>{
  await clinicalRecordApi.consultations('p/a',2,20);await clinicalRecordApi.treatment('p/a');await clinicalRecordApi.documents('p/a');
  response=new Response(new Uint8Array([37,80,68,70]),{headers:{'content-type':'application/pdf'}});
  const file=await clinicalRecordApi.download('d/a');assert.equal(file.bytes.byteLength,4);assert.equal(file.mimeType,'application/pdf');
  assert.deepEqual(calls.slice(0,3),[['/patients/p%2Fa/consultations',{query:{page:2,size:20}}],['/patients/p%2Fa/treatment',undefined],['/patients/p%2Fa/documents',undefined]]);
  assert.equal(calls[3][0],'/documents/d%2Fa/download');assert.ok(calls[3][1].signal instanceof AbortSignal);
});
test('TI4-94: descarga no interpreta error HTTP ni HTML como documento',async()=>{
  response=new Response('Forbidden',{status:403});await assert.rejects(clinicalRecordApi.download('d'),e=>e.status===403);
  response=new Response('<html>',{headers:{'content-type':'text/html'}});await assert.rejects(clinicalRecordApi.download('d'),e=>e.code==='INVALID_API_RESPONSE');
});
