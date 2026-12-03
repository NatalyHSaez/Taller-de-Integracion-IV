/* global projectRequire, mockModule */
const test = require('node:test');
const assert = require('node:assert/strict');
const {createNotificationBannerDetector} = projectRequire('src/modules/notifications/domain/notification-banner.ts');
const {createNotificationPolling} = projectRequire('src/modules/notifications/application/use-cases/notification-polling.ts');
const {createNotificationsStore} = projectRequire('src/modules/notifications/application/use-cases/notifications.ts');
const {notificationAlertDestination} = projectRequire('src/modules/notifications/application/use-cases/notification-destination.ts');
mockModule("src/core/infrastructure/http/api-client.ts", {apiClient:{}});
const {toAppNotification} = projectRequire('src/modules/notifications/infrastructure/api/notifications-api.ts');
const {ApiError} = projectRequire('src/core/domain/errors/index.ts');
const tick = () => new Promise(resolve=>setImmediate(resolve));
const item = (id, seconds=0, status='pending', type='ALERT') => ({id, type, status, title:'Aviso',body:'Contenido',createdAt:new Date(Date.UTC(2026,10,29,0,0,seconds)).toISOString(),readAt:null,patientId:'p1'});
function setup(t) {
  let owner={id:'u1',revision:1}, active=true;
  const owners=new Set(),life=new Set(),timers=new Set(),rows=[],marks=[];
  const repo={async list(q){const results=rows.filter(n=>!q.status||n.status===q.status).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));return {total:results.length,page:q.page,size:q.size,items:results.slice((q.page-1)*q.size,q.page*q.size).map(n=>({...n}))};},async markRead(id){marks.push(id);rows.find(n=>n.id===id).status='read';}};
  const store=createNotificationsStore();
  const polling=createNotificationPolling({owner:()=>owner,subscribeOwner(fn){owners.add(fn);return()=>owners.delete(fn);},repository:()=>repo,store,clock:{schedule(fn){timers.add(fn);return()=>timers.delete(fn);}}});
  t.after(polling.start({isActive:()=>active,subscribe(fn){life.add(fn);return()=>life.delete(fn);}}));
  return {rows,marks,repo,store,polling,banner:()=>polling.snapshot().banner,change(id,revision){owner=id?{id,revision}:null;owners.forEach(fn=>fn());},active(value){active=value;life.forEach(fn=>fn());},async signal(){polling.signal();await tick();}};
}
test('TI4-91: establece línea base y no repite avisos ni anuncia cambio pending a sent',()=>{
  const d=createNotificationBannerDetector();assert.equal(d.observe([item('old',1)]),null);
  assert.equal(d.observe([item('new',2),item('old',1,'sent')]).id,'new');
  assert.equal(d.observe([item('new',2,'sent')]),null);assert.equal(d.observe([item('old',1)]),null);
  assert.equal(d.observe([item('welcome',3,'pending','WELCOME')]),null);
});
test('TI4-91: sondeo detecta alerta nueva, cerrar no marca y no vuelve a aparecer',async t=>{
  const s=setup(t);s.rows.push(item('old',1));await tick();assert.equal(s.banner(),null);
  s.rows.push(item('new',2));await s.signal();assert.equal(s.banner().id,'new');
  s.polling.dismiss('new','u1',1);assert.equal(s.banner(),null);await s.signal();assert.equal(s.banner(),null);assert.deepEqual(s.marks,[]);
});
test('TI4-91: banner abre detalle real sin bandeja previa y el marcado reconcilia el contador',async t=>{
  const s=setup(t);await tick();s.rows.push(item('new',1));await s.signal();
  assert.equal(s.store.getState().ownerId,null);assert.equal(await s.polling.openBanner('new','u1',1),true);
  assert.equal(s.store.get('new').patientId,'p1');assert.equal(s.banner(),null);
  await s.store.markRead('new');await tick();assert.deepEqual(s.marks,['new']);assert.equal(s.polling.snapshot().count,0);
});
test('TI4-91: otra sesión, segundo plano y respuesta tardía no muestran banner',async t=>{
  const s=setup(t);await tick();s.rows.push(item('new',1));await s.signal();assert.ok(s.banner());
  s.active(false);assert.equal(s.banner(),null);await s.signal();assert.equal(s.banner(),null);
  s.active(true);await tick();assert.equal(s.banner(),null);s.change('u2',2);await tick();assert.equal(s.banner(),null);
  assert.equal(await s.polling.openBanner('new','u1',1),false);
  const original=s.repo.list;let resolve; s.repo.list=()=>new Promise(r=>{resolve=r;});s.polling.signal();await tick();s.change(null,3);resolve({page:1,size:1,total:1,items:[item('late',2)]});s.repo.list=original;await tick();assert.equal(s.banner(),null);
});
test('TI4-91: rechazo 403 elimina banner y no permite abrir el dato cacheado',async t=>{
  const s=setup(t);await tick();s.rows.push(item('new',1));await s.signal();assert.ok(s.banner());
  s.repo.list=async()=>{throw new ApiError({code:'FORBIDDEN',status:403,message:'No autorizado'});};await s.signal();assert.equal(s.banner(),null);assert.equal(await s.polling.openBanner('new','u1',1),false);
});
test('TI4-91: contrato conserva patientId real y no fabrica referencias',()=>{
  const raw=item('a');assert.deepEqual(toAppNotification(raw),raw);assert.equal(toAppNotification({...raw,patientId:null}).patientId,null);assert.equal(toAppNotification({...raw,patientId:123}),null);assert.equal(toAppNotification(raw).alertId,undefined);
});
test('TI4-91: destino exige paciente seleccionado y permisos; WELCOME no abre alertas',()=>{
  const state={user:{id:'u',role:'caregiver'},sessionMode:'backend',selectedPatient:{id:'p1'},permissions:{alerts:true,profile:true,read:true}};
  assert.equal(notificationAlertDestination(item('a'),state),'/(tabs)/alertas');
  assert.equal(notificationAlertDestination(item('a'),{...state,selectedPatient:{id:'p2'}}),null);
  assert.equal(notificationAlertDestination(item('a'),{...state,permissions:{alerts:false}}),null);
  assert.equal(notificationAlertDestination(item('a'),{...state,user:{role:'doctor'}}),'/alertas-medicas');
  assert.equal(notificationAlertDestination(item('a',0,'pending','WELCOME'),state),null);
  assert.equal(notificationAlertDestination({...item('a'),patientId:null},state),null);
});
test('TI4-91: detalle enfocado marca una vez y la ruta médica transporta patientId',()=>{
  const fs=require('node:fs');const path=require('node:path');const read=p=>fs.readFileSync(path.join(__dirname,'../..',p),'utf8');
  const screen=read('src/modules/notifications/presentation/screens/notification-detail-screen.tsx');
  assert.match(screen,/useFocusEffect\(useCallback/);assert.match(screen,/attempted\.current === key/);assert.match(screen,/void markRead\(\)/);assert.match(screen,/params: \{ patientId: notification\.patientId \}/);
  const root=read('app/_layout.tsx');assert.match(root,/<NotificationBanner \/>/);assert.match(root,/startPushReception\(\(\) => notificationPolling\.signal\(\)\)/);
});

test('TI4-91 regresión: cerrar detalle publica selección nula incluso durante marcado y al terminar', async () => {
  const {createPatientAlerts} = projectRequire('src/modules/evaluation/application/use-cases/patient-alerts.ts');
  const a = {id:'a', readingId:'r', ruleCode:'HTA_ALERT', severity:'ALTA', explanation:'Prueba', status:'OPEN', createdAt:'2026-11-29T12:00:00Z', readAt:null};
  let resolve; const pending = new Promise(r=>{resolve=r;});
  const c = createPatientAlerts({list:async()=>[a],markRead:()=>pending},{initialFilter:'OPEN'});
  await c.setPatient('p'); c.open('a');
  const before = c.getState(); assert.equal(before.selectedAlert.id,'a'); assert.equal(before.selectedAlert.status,'READ'); assert.equal(before.items.length,0);
  const mark = c.markRead('a'); c.close();
  assert.equal(c.getState().selectedAlert,null); assert.equal(c.getState().selectedId,null); assert.equal(before.selectedAlert.id,'a');
  resolve(); await mark; assert.equal(c.getState().selectedAlert,null);
  c.open('a'); assert.equal(c.getState().selectedAlert.id,'a');
  await c.setPatient(null); assert.equal(c.getState().selectedAlert,null);
});

test('TI4-91 regresión: detalle médico y de paciente se derivan del snapshot y se cierran al salir', () => {
  const fs=require('node:fs'); const path=require('node:path'); const read=p=>fs.readFileSync(path.join(__dirname,'../..',p),'utf8');
  for(const name of ['patient-alerts-screen','medical-alerts-screen']) {
    const screen=read(`src/modules/evaluation/presentation/screens/${name}.tsx`);
    assert.match(screen,/state\.selectedAlert : null/); assert.doesNotMatch(screen,/controller\.selected\(\)/);
  }
  const screen=read('src/modules/evaluation/presentation/screens/patient-alerts-screen.tsx');
  assert.match(screen,/return \(\) => controller\.close\(\)/); assert.match(screen,/onClose=\{\(\) => controller\.close\(\)\}/);
});

test('TI4-91 regresión: banner acotado y cierre explícito sin marcar notificación', () => {
  const fs=require('node:fs'); const path=require('node:path');
  const source=fs.readFileSync(path.join(__dirname,'../../src/modules/notifications/presentation/components/notification-banner.tsx'),'utf8');
  assert.match(source,/Math\.min\(420,/); assert.match(source,/bottom: insets\.bottom \+ 76/);
  assert.match(source,/accessibilityLabel="Cerrar aviso" onPress=\{\(\) => notificationPolling\.dismiss\(banner\.id, owner\.id, revision\)\}/);
  assert.match(source,/accessibilityLabel="Ver notificación"/);
});
