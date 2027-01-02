import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TOOLS,callTool as scopedCallTool,validClaims,decodeClaims,rpc as scopedRpc,ALL_PERMISSIONS,toolsFor,normalizePermissions} from '../supabase/functions/sema-chatgpt/core.mjs';
const callTool=(db,user,name,args={})=>scopedCallTool(db,user,name,args,ALL_PERMISSIONS);
const rpc=(body,db,user)=>scopedRpc(body,db,user,ALL_PERMISSIONS);
const user={id:'11111111-1111-1111-1111-111111111111'};
const makeDb=(rows=[])=>{const queries=[];return {queries,db:async(t,p)=>{queries.push({t,p});return rows}}};
test('la interfaz contiene seis consultas y solo tres ediciones acotadas',()=>{assert.equal(TOOLS.length,9);assert.equal(TOOLS.filter(t=>t.annotations.readOnlyHint).length,6);assert.deepEqual(TOOLS.filter(t=>!t.annotations.readOnlyHint).map(t=>t.name),['crear_comentario','completar_tarea','anadir_nota_tarea']);assert.ok(TOOLS.every(t=>t.annotations.destructiveHint===false&&t.inputSchema.additionalProperties===false));});
test('búsqueda de próximas aperturas y paginación',async()=>{const {db,queries}=makeDb([{sub:'SUB-JA-2026-1234'},{}]);const r=await callTool(db,user,'buscar_subastas',{estado:'proximas',provincia:'Sevilla',tipo:'Garaje',limit:1});assert.equal(queries[0].t,'vista_activas');assert.equal(queries[0].p.situacion,'eq.Próxima apertura');assert.equal(queries[0].p.provincia,'ilike.Sevilla');assert.equal(r.siguiente_offset,1);assert.match(r.resultados[0].url_sema,/#ficha-SUB/);});
test('las tareas siempre se filtran por el usuario autenticado',async()=>{const {db,queries}=makeDb();await callTool(db,user,'mis_tareas',{});assert.equal(queries[0].p.responsable,'eq.'+user.id);await assert.rejects(callTool(db,user,'mis_tareas',{responsable:'otro'}),/Argumento no permitido/);});
test('no acepta inyecciones, límites extremos ni llamadas de escritura',async()=>{const {db,queries}=makeDb();for(const args of [{provincia:'*,or(1=1)'},{limit:999},{offset:-1},{estado:'todo'},{valor_max:Infinity}])await assert.rejects(callTool(db,user,'buscar_subastas',args));await assert.rejects(callTool(db,user,'actualizar_subasta',{}));assert.equal(queries.length,0);});
test('no transforma una puja en vivo ni inventa un valor',async()=>{const {db}=makeDb([{sub:'SUB-JA-2026-1234',ultima_puja:null}]);const r=await callTool(db,user,'buscar_subastas',{});assert.equal(r.resultados[0].ultima_puja,null);});
test('las proformas sacan solo los campos previstos',async()=>{const {db}=makeDb([{id:'SUB-JA-2026-1234--0',sub:'SUB-JA-2026-1234',datos:{proforma:{precio:10},tablas:[],interno:'no'}}]);const r=await callTool(db,user,'mis_pujas',{});assert.equal(r.resultados[0].proforma.precio,10);assert.ok(!('datos' in r.resultados[0]));});
test('JWT: exige identidad, audiencia, cliente, rol y expiración',()=>{const cfg={issuer:'https://test/auth/v1',audience:'https://test/mcp',clientId:'client'};const token={sub:user.id,iss:cfg.issuer,role:'authenticated',aud:cfg.audience,client_id:cfg.clientId,exp:Math.floor(Date.now()/1000)+60};assert.ok(validClaims(token,user,cfg));for(const bad of [{aud:'authenticated'},{client_id:'other'},{role:'service_role'},{exp:0},{is_anonymous:true},{sub:'otro'},{iss:'https://evil'}])assert.ok(!validClaims({...token,...bad},user,cfg));assert.equal(decodeClaims('bad'),null);});
test('RPC negocia versión, enumera herramientas, distingue errores y notificaciones',async()=>{const {db}=makeDb();assert.equal((await rpc({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18'}},db,user)).result.protocolVersion,'2025-06-18');assert.equal((await rpc({jsonrpc:'2.0',id:2,method:'tools/list'},db,user)).result.tools.length,9);assert.equal((await rpc({jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'borrar'}},db,user)).result.isError,true);assert.equal(await rpc({jsonrpc:'2.0',method:'notifications/initialized'},db,user),null);});

test('la función Edge deniega acceso sin cliente configurado o bearer y sirve solo metadatos públicos',async()=>{
 let handler;globalThis.Deno={env:{get:k=>({SUPABASE_URL:'https://test.local',SUPABASE_ANON_KEY:'test-public-key'})[k]},serve:f=>{handler=f;}};
 await import('../supabase/functions/sema-chatgpt/index.ts');
 const endpoint='https://test.local/functions/v1/sema-chatgpt';
 const noAuth=await handler(new Request(endpoint,{method:'POST',body:'{}'}));assert.equal(noAuth.status,401);assert.match(noAuth.headers.get('www-authenticate'),/resource_metadata=/);
 const meta=await handler(new Request(endpoint+'/oauth-protected-resource'));assert.equal(meta.status,200);assert.equal((await meta.json()).resource,endpoint);
 assert.equal((await handler(new Request(endpoint))).status,405);delete globalThis.Deno;
});

import {createDemoDb,labelDemoResponse} from '../supabase/functions/sema-chatgpt/demo.mjs';
test('la cuenta de revisión usa únicamente las subastas sintéticas y los filtros correctos',async()=>{const db=createDemoDb(user.id);const r=await callTool(db,user,'buscar_subastas',{estado:'proximas',provincia:'Sevilla',tipo:'Garaje'});assert.equal(r.resultados.length,1);assert.equal(r.resultados[0].sub,'SUB-JA-2026-TEST1');assert.equal(r.resultados[0].fecha_conclusion,null);assert.equal((await callTool(db,user,'buscar_subastas',{provincia:'Barcelona'})).resultados.length,0);});
test('proformas, comentarios y tareas de la demo son aislados',async()=>{const db=createDemoDb(user.id);const r=await callTool(db,user,'mis_pujas',{});assert.equal(r.resultados.length,1);const c=await callTool(db,user,'comentarios_subasta',{id:'SUB-JA-2026-TEST1--0'});assert.equal(c.resultados.length,1);const tareas=await callTool(db,user,'mis_tareas',{});assert.equal(tareas.resultados.length,1);assert.equal((await callTool(db,{id:'other'},'mis_tareas',{})).resultados.length,0);});
test('la respuesta de revisión está marcada como ficticia y no contiene enlaces a fichas reales',async()=>{const result=await rpc({jsonrpc:'2.0',id:10,method:'tools/call',params:{name:'detalle_subasta',arguments:{sub:'SUB-JA-2026-TEST1'}}},createDemoDb(user.id),user);const labelled=JSON.parse(labelDemoResponse(result).result.content[0].text);assert.equal(labelled.entorno_demostracion,true);assert.ok(!JSON.stringify(labelled).includes('github.io/sema-web'));assert.equal(labelled.bienes.length,1);});

test('una sesión OAuth válida no basta: lista vacía, autorización y revocación en cada llamada',async()=>{
 let handler,permissions=[],authCalls=0,dbCalls=[];const previousFetch=globalThis.fetch;
 const endpoint='https://test.local/functions/v1/sema-chatgpt',issuer='https://test.local/auth/v1';
 globalThis.Deno={env:{get:k=>({SUPABASE_URL:'https://test.local',SUPABASE_ANON_KEY:'test-public-key',SEMA_MCP_PUBLIC_ORIGIN:'https://test.local',SEMA_MCP_OAUTH_CLIENT_ID:'client'}[k])},serve:f=>{handler=f;}};
 const claims={sub:user.id,iss:issuer,aud:endpoint,role:'authenticated',client_id:'client',exp:Math.floor(Date.now()/1000)+3600};
 const jwt='header.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.signature';
 globalThis.fetch=async(url)=>{const u=new URL(String(url));if(u.pathname==='/auth/v1/user'){authCalls++;return Response.json(user);}if(u.pathname.endsWith('/sema_mcp_autorizados')){dbCalls.push('allowlist');assert.equal(u.searchParams.get('user_id'),'eq.'+user.id);return Response.json(permissions.length?[{user_id:user.id,permisos:permissions}]:[]);}if(u.pathname.endsWith('/perfiles')){dbCalls.push('profiles');return Response.json([{user_id:user.id}]);}throw Error('unexpected path');};
 try{
  await import('../supabase/functions/sema-chatgpt/index.ts?allowlist-test');
  const post=()=>handler(new Request(endpoint,{method:'POST',headers:{Authorization:'Bearer '+jwt},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})}));
  assert.equal((await post()).status,403);assert.deepEqual(dbCalls,['allowlist']);
  permissions=['catalogo'];const ok=await post();assert.equal(ok.status,200);assert.equal((await ok.json()).result.tools.length,3);
  permissions=['tareas'];const changed=await post();assert.deepEqual((await changed.json()).result.tools.map(t=>t.name),['mis_tareas']);
  permissions=[];assert.equal((await post()).status,403);assert.equal(authCalls,4);assert.deepEqual(dbCalls,['allowlist','allowlist','profiles','allowlist','profiles','allowlist']);
 }finally{globalThis.fetch=previousFetch;delete globalThis.Deno;}
});

test('cada categoría concede solo sus herramientas; por defecto no hay ninguna',()=>{
 assert.deepEqual(toolsFor(['catalogo']).map(t=>t.name),['buscar_subastas','detalle_subasta','historico_subastas']);
 assert.deepEqual(toolsFor(['inversiones']).map(t=>t.name),['mis_pujas']);
 assert.deepEqual(toolsFor(['comentarios']).map(t=>t.name),['comentarios_subasta']);
 assert.deepEqual(toolsFor(['tareas']).map(t=>t.name),['mis_tareas']);
 assert.deepEqual(toolsFor([]),[]);assert.deepEqual(normalizePermissions(['admin','tareas','tareas',null]),['tareas']);
});
test('prohíbe llamar directamente a herramientas no concedidas antes de consultar la base',async()=>{
 const {db,queries}=makeDb();
 await assert.rejects(scopedCallTool(db,user,'mis_pujas',{},['catalogo']),/permiso/);
 await assert.rejects(scopedCallTool(db,user,'mis_tareas',{},[]),/permiso/);
 await assert.rejects(scopedCallTool(db,user,'buscar_subastas',{estado:'revision'},['catalogo']),/seguimiento/);
 assert.equal(queries.length,0);
});
test('sin inversiones no se seleccionan indicadores internos en búsqueda ni detalle',async()=>{
 const {db,queries}=makeDb();
 await scopedCallTool(db,user,'buscar_subastas',{},['catalogo']);
 await scopedCallTool(db,user,'detalle_subasta',{sub:'SUB-JA-2026-1234'},['catalogo']);
 for(const q of queries)assert.doesNotMatch(q.p.select,/mi_subasta|n_revision|n_descartados/);
});
test('RPC bloquea una herramienta de un conjunto anterior tras cambiar los permisos',async()=>{
 const {db,queries}=makeDb();
 const body={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'mis_pujas',arguments:{}}};
 const result=await scopedRpc(body,db,user,['tareas']);assert.equal(result.result.isError,true);assert.equal(queries.length,0);
});

test('las tres ediciones requieren permiso específico más lectura correspondiente',()=>{
 assert.deepEqual(toolsFor(['crear_comentarios','completar_tareas','anadir_notas']),[]);
 assert.deepEqual(toolsFor(['tareas','completar_tareas']).map(t=>t.name),['mis_tareas','completar_tarea']);
 assert.deepEqual(toolsFor(['comentarios','crear_comentarios']).map(t=>t.name),['comentarios_subasta','crear_comentario']);
});
test('RPC escribe únicamente con argumentos estrictos en las tres operaciones permitidas',async()=>{
 const {db,queries}=makeDb(), calls=[], mutate=async(action,params)=>{calls.push({action,params});return {guardado:true};};
 const task='11111111-2222-4333-8444-555555555555';
 await scopedCallTool(db,user,'crear_comentario',{id:'SUB-JA-2026-1234_0',texto:'  Comprobado: nota y carga.  '},['comentarios','crear_comentarios'],mutate);
 await scopedCallTool(db,user,'completar_tarea',{tarea_id:task},['tareas','completar_tareas'],mutate);
 await scopedCallTool(db,user,'anadir_nota_tarea',{tarea_id:task,nota:'Nota nueva.'},['tareas','anadir_notas'],mutate);
 assert.deepEqual(calls,[{action:'sema_mcp_crear_comentario',params:{p_subasta:'SUB-JA-2026-1234_0',p_texto:'Comprobado: nota y carga.'}},{action:'sema_mcp_completar_tarea',params:{p_id:task}},{action:'sema_mcp_anadir_nota',params:{p_id:task,p_nota:'Nota nueva.'}}]);assert.equal(queries.length,0);
});
test('impide escritura sin permiso, cambio de estados de subastas o notas que sustituyan campos',async()=>{
 const {db}=makeDb(), calls=[], mutate=async(...a)=>calls.push(a), task='11111111-2222-4333-8444-555555555555';
 for(const [name,args,scope] of [['completar_tarea',{tarea_id:task},['tareas']],['completar_tarea',{tarea_id:task,estado:'pendiente'},ALL_PERMISSIONS],['anadir_nota_tarea',{tarea_id:task,nota:'x',responsable:'otro'},ALL_PERMISSIONS],['anadir_nota_tarea',{tarea_id:'otro',nota:'x'},ALL_PERMISSIONS],['crear_comentario',{id:'SUB-JA-2026-1234_0',texto:''},ALL_PERMISSIONS],['actualizar_subasta',{estado:'ganada'},ALL_PERMISSIONS]])await assert.rejects(scopedCallTool(db,user,name,args,scope,mutate));
 assert.equal(calls.length,0);
});
test('no comunica éxito de una edición si no hay servicio de escritura',async()=>{
 const {db}=makeDb();const body={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'completar_tarea',arguments:{tarea_id:'11111111-2222-4333-8444-555555555555'}}};const r=await scopedRpc(body,db,user,ALL_PERMISSIONS);assert.equal(r.result.isError,true);
});
