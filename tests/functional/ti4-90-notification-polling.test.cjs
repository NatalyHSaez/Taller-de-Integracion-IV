/* global projectRequire */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createNotificationPolling, NOTIFICATION_POLL_INTERVAL_MS } = projectRequire('src/modules/notifications/application/use-cases/notification-polling.ts');
const { createNotificationsStore } = projectRequire('src/modules/notifications/application/use-cases/notifications.ts');
const { ApiError } = projectRequire('src/core/domain/errors/index.ts');
const tick = () => new Promise(resolve => setImmediate(resolve));
function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; }
const item = (id, status) => ({ id, type:'ALERT', title:'Aviso de prueba', body:'Prueba', status, createdAt:'2026-11-29T00:00:00Z', readAt:null });
function setup(t, initial = [item('a','pending'), item('b','sent'), item('c','read')]) {
  let owner = null, active = true;
  const ownerListeners = new Set(), lifeListeners = new Set(), timers = new Set(), calls = [];
  const rows = [...initial];
  const clock = { schedule(fn, ms) { assert.equal(ms, NOTIFICATION_POLL_INTERVAL_MS); timers.add(fn); return () => timers.delete(fn); } };
  const repository = {
    async list(q) { calls.push({...q}); const list = rows.filter(i => !q.status || i.status === q.status); return { page:q.page, size:q.size, total:list.length, items:list.slice((q.page-1)*q.size,q.page*q.size).map(x=>({...x})) }; },
    async markRead(id) { const row = rows.find(x=>x.id===id); row.status='read'; },
  };
  const store = createNotificationsStore({pageSize:2});
  const controller = createNotificationPolling({owner:()=>owner, subscribeOwner(fn){ownerListeners.add(fn);return()=>ownerListeners.delete(fn);},repository:()=>repository,store,clock});
  const stop = controller.start({isActive:()=>active,subscribe(fn){lifeListeners.add(fn);return()=>lifeListeners.delete(fn);}});
  t.after(stop);
  return { repository, rows, calls, store, controller, stop, timers,
    login(id='user',revision=1){owner={id,revision};ownerListeners.forEach(fn=>fn());},
    logout(){owner=null;ownerListeners.forEach(fn=>fn());},
    visible(value){active=value;lifeListeners.forEach(fn=>fn());},
    fire(){const fn=[...timers][0];assert.ok(fn);timers.delete(fn);fn();},
    count(){return controller.snapshot().count;},
  };
}
test('TI4-90: cuenta global con los totales filtrados, sin cargar la bandeja completa', async t=>{
  const rows = Array.from({length:45},(_,i)=>item(`p${i}`,'pending')).concat(Array.from({length:27},(_,i)=>item(`s${i}`,'sent')),item('r','read'));
  const s=setup(t,rows); await tick(); assert.equal(s.calls.length,0); assert.equal(s.count(),null);
  s.login(); await tick(); assert.equal(s.count(),72);
  assert.deepEqual(s.calls,[{page:1,size:1,status:'pending'},{page:1,size:1,status:'sent'}]);
  assert.equal(s.timers.size,1); assert.equal(s.store.getState().ownerId,null);
});
test('TI4-90: sondea cada intervalo, recupera nuevos avisos y suspende en segundo plano', async t=>{
  const s=setup(t); s.login(); await tick(); assert.equal(s.count(),2);
  s.rows.push(item('n','pending')); s.fire(); await tick(); assert.equal(s.count(),3);
  s.visible(false); assert.equal(s.timers.size,0); const before=s.calls.length; await tick();assert.equal(s.calls.length,before);
  s.rows.push(item('m','sent')); s.visible(true); await tick();assert.equal(s.count(),4);assert.equal(s.timers.size,1);
  s.logout();assert.equal(s.count(),null);assert.equal(s.timers.size,0);
});
test('TI4-90: cambio de sesión durante el GET no inicia segunda consulta de la cuenta anterior', async t=>{
  const s=setup(t); const gate=deferred(); const list=s.repository.list; let first=true;
  s.repository.list=async q=>{if(first){first=false;s.calls.push(q);return gate.promise;}return list(q);};
  s.login('user',1);await tick();s.login('user',2);assert.equal(s.count(),null);await tick();assert.equal(s.calls.length,1);
  gate.resolve({page:1,size:1,total:99,items:[item('old','pending')]});await tick();
  assert.equal(s.count(),2);assert.equal(s.controller.snapshot().owner.revision,2);assert.equal(s.calls.length,3);
});
test('TI4-90: no continúa el ciclo ni publica datos si pasa a segundo plano durante el GET', async t=>{
  const s=setup(t);const gate=deferred();const list=s.repository.list;let first=true;
  s.repository.list=async q=>{if(first){first=false;s.calls.push(q);return gate.promise;}return list(q);};
  s.login();await tick();s.visible(false);gate.resolve({page:1,size:1,total:90,items:[]});await tick();
  assert.equal(s.count(),null);assert.equal(s.calls.length,1);assert.equal(s.timers.size,0);
  s.visible(true);await tick();assert.equal(s.count(),2);
});
test('TI4-90: refresca el listado vinculado al detectar novedades y reconcilia contador tras marcar', async t=>{
  const s=setup(t);s.login();await tick();await s.store.setOwner('user',s.repository,1);assert.equal(s.store.getState().items.length,2);
  s.rows.unshift(item('new','pending'));s.fire();await tick();assert.equal(s.count(),3);assert.ok(s.store.get('new'));
  await s.store.markRead('new');await tick();assert.equal(s.count(),2);assert.equal(s.store.get('new').status,'read');
  s.logout();assert.equal(s.store.get('new'),null);assert.equal(s.store.getState().ownerId,null);
});
test('TI4-90: no interrumpe marcado ni acepta un conteo anterior a la escritura', async t=>{
  const s=setup(t);s.login();await tick();await s.store.setOwner('user',s.repository,1);
  const gate=deferred(), written=deferred(); const list=s.repository.list; const mark=s.repository.markRead;let first=true;
  s.repository.list=async q=>{if(first){first=false;s.calls.push(q);return gate.promise;}return list(q);};
  s.repository.markRead=async id=>{await written.promise;await mark(id);};
  s.fire();await tick();const operation=s.store.markRead('a');await tick();const before=s.calls.length;
  gate.resolve({page:1,size:1,total:50,items:[item('a','pending')]});await tick();assert.equal(s.calls.length,before);assert.equal(s.count(),2);
  written.resolve();await operation;await tick();assert.equal(s.count(),1);assert.equal(s.store.get('a').status,'read');
});
test('TI4-90: fallo de red deja total desconocido, reintenta y distingue cero real', async t=>{
  const s=setup(t);s.login();await tick();const list=s.repository.list;
  s.repository.list=async()=>{throw Error('red');};s.fire();await tick();assert.equal(s.count(),null);assert.equal(s.timers.size,1);
  s.rows.splice(0);s.repository.list=list;s.fire();await tick();assert.equal(s.count(),0);
});
test('TI4-90: 403 elimina contador, lista y detalle cacheado de la sesión', async t=>{
  const s=setup(t);s.login();await tick();await s.store.setOwner('user',s.repository,1);assert.ok(s.store.get('a'));
  s.repository.list=async()=>{throw new ApiError({code:'FORBIDDEN',status:403,message:'No autorizado'});};
  s.fire();await tick();assert.equal(s.count(),null);assert.equal(s.store.get('a'),null);assert.equal(s.store.getState().error.kind,'forbidden');assert.equal(s.timers.size,1);
});
test('TI4-90: desmontaje cancela el timer y descarta una respuesta pendiente',async t=>{
  const s=setup(t);s.login();await tick();const gate=deferred();s.repository.list=()=>gate.promise;s.fire();await tick();s.stop();
  gate.resolve({page:1,size:1,total:3,items:[]});await tick();assert.equal(s.count(),null);assert.equal(s.timers.size,0);
});
test('TI4-90: un conteo estable no reinicia paginación y el retorno a primer plano sí refresca',async t=>{
  const s=setup(t,[item('a','pending'),item('b','sent'),item('c','pending'),item('d','sent')]);s.login();await tick();await s.store.setOwner('user',s.repository,1);await s.store.loadMore();assert.equal(s.store.getState().items.length,4);
  const before=s.calls.length;s.fire();await tick();assert.equal(s.calls.length,before+2);assert.equal(s.store.getState().items.length,4);
  s.visible(false);s.visible(true);await tick();assert.equal(s.count(),4);assert.equal(s.store.getState().items.length,2);
});
test('TI4-90: al suspender un refresco automático multipágina no consulta páginas adicionales',async t=>{
  const s=setup(t,[item('a','pending'),item('b','sent')]);s.login();await tick();await s.store.setOwner('user',s.repository,1);
  s.rows.unshift(item('c','read'),item('d','read'),item('e','pending'));
  const gate=deferred();const list=s.repository.list;let entered=false;
  s.repository.list=async q=>{if(!q.status&&!entered){entered=true;s.calls.push(q);return gate.promise;}return list(q);};
  s.fire();await tick();assert.equal(entered,true);s.visible(false);const before=s.calls.length;
  gate.resolve({page:1,size:2,total:5,items:[item('c','read'),item('d','read')]});await tick();assert.equal(s.calls.length,before);assert.equal(s.store.getState().refreshing,false);assert.equal(s.store.get('e'),null);
});
test('TI4-90: la raíz conecta el polling y todas las entradas usan el contador compartido',()=>{
  const fs=require('node:fs');const path=require('node:path');const root=path.resolve(__dirname,'../..');const read=p=>fs.readFileSync(path.join(root,p),'utf8');
  assert.match(read('app/_layout.tsx'),/useNotificationPolling\(\)/);
  for(const p of ['app/(tabs)/_layout.tsx','src/modules/dashboard/presentation/components/app-header.tsx'])assert.match(read(p),/<NotificationBell /);
  for(const p of ['src/modules/medical-care/presentation/screens/clinical-record-screen.tsx','src/modules/relationships/presentation/screens/select-patient-screen.tsx'])assert.match(read(p),/<NotificationInboxAction /);
  assert.match(read('src/modules/notifications/presentation/components/notification-inbox.tsx'),/useUnreadNotificationCount\(\)/);
  assert.match(read('src/modules/identity/presentation/components/access-boundary.tsx'),/if \(user && sessionMode === "backend" && isOwnInbox\) return children/);
});

test('TI4-90 regresión: bandeja vacía publica identidad y revisión en el snapshot al terminar GET', async t=>{
  const s=setup(t,[]);s.login();await tick();const initial=s.store.getState();
  assert.equal(initial.ownerId,null);assert.equal(initial.ownerRevision,-1);
  await s.store.setOwner('user',s.repository,1);
  const loaded=s.store.getState();assert.notEqual(loaded,initial);
  assert.equal(loaded.ownerId,'user');assert.equal(loaded.ownerRevision,1);
  assert.equal(loaded.loaded,true);assert.equal(loaded.loading,false);assert.deepEqual(loaded.items,[]);
  await s.store.setFilter('read');assert.equal(s.store.getState().loaded,true);assert.equal(s.store.getState().loading,false);
  s.logout();assert.equal(s.store.getState().ownerId,null);assert.equal(s.store.getState().ownerRevision,-1);
});
test('TI4-90 regresión: revisión observable cambia con nueva sesión y se conserva en error 403',async t=>{
  const s=setup(t);s.login();await tick();await s.store.setOwner('user',s.repository,1);
  const prior=s.store.getState();s.login('user',2);await tick();await s.store.setOwner('user',s.repository,2);
  assert.equal(prior.ownerRevision,1);assert.equal(s.store.getState().ownerRevision,2);
  assert.equal(s.store.isOwner('user',1),false);assert.equal(s.store.isOwner('user',2),true);
  s.store.clearUnauthorized({kind:'forbidden',message:'Sin permiso'});
  assert.equal(s.store.getState().ownerRevision,2);assert.equal(s.store.getState().loaded,true);assert.equal(s.store.getState().loading,false);
});
test('TI4-90 regresión: presentación deriva autorización del snapshot y observa caché de detalle',()=>{
  const fs=require('node:fs');const path=require('node:path');const root=path.resolve(__dirname,'../..');const read=p=>fs.readFileSync(path.join(root,p),'utf8');
  const hook=read('src/modules/notifications/presentation/hooks/use-notifications.ts');
  assert.match(hook,/state\.ownerId === ownerId && state\.ownerRevision === sessionRevision/);
  assert.match(hook,/useSyncExternalStore\(authSession\.subscribe, authSession\.generation, authSession\.generation\)/);
  assert.doesNotMatch(hook,/const ownerReady = notificationsStore\.isOwner/);
  assert.match(read('src/modules/notifications/presentation/screens/notification-detail-screen.tsx'),/useSyncExternalStore\(store\.subscribe, getNotification, getNotification\)/);
});
