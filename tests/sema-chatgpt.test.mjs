import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TOOLS,callTool,validClaims,decodeClaims,rpc} from '../supabase/functions/sema-chatgpt/core.mjs';
const user={id:'11111111-1111-1111-1111-111111111111'};
const makeDb=(rows=[])=>{const queries=[];return {queries,db:async(t,p)=>{queries.push({t,p});return rows}}};
test('la interfaz contiene únicamente herramientas de lectura',()=>{assert.equal(TOOLS.length,6);assert.ok(TOOLS.every(t=>t.annotations.readOnlyHint&&t.annotations.destructiveHint===false&&t.inputSchema.additionalProperties===false));});
test('búsqueda de próximas aperturas y paginación',async()=>{const {db,queries}=makeDb([{sub:'SUB-JA-2026-1234'},{}]);const r=await callTool(db,user,'buscar_subastas',{estado:'proximas',provincia:'Sevilla',tipo:'Garaje',limit:1});assert.equal(queries[0].t,'vista_activas');assert.equal(queries[0].p.situacion,'eq.Próxima apertura');assert.equal(queries[0].p.provincia,'ilike.Sevilla');assert.equal(r.siguiente_offset,1);assert.match(r.resultados[0].url_sema,/#ficha-SUB/);});
test('las tareas siempre se filtran por el usuario autenticado',async()=>{const {db,queries}=makeDb();await callTool(db,user,'mis_tareas',{});assert.equal(queries[0].p.responsable,'eq.'+user.id);await assert.rejects(callTool(db,user,'mis_tareas',{responsable:'otro'}),/Argumento no permitido/);});
test('no acepta inyecciones, límites extremos ni llamadas de escritura',async()=>{const {db,queries}=makeDb();for(const args of [{provincia:'*,or(1=1)'},{limit:999},{offset:-1},{estado:'todo'},{valor_max:Infinity}])await assert.rejects(callTool(db,user,'buscar_subastas',args));await assert.rejects(callTool(db,user,'actualizar_subasta',{}));assert.equal(queries.length,0);});
test('no transforma una puja en vivo ni inventa un valor',async()=>{const {db}=makeDb([{sub:'SUB-JA-2026-1234',ultima_puja:null}]);const r=await callTool(db,user,'buscar_subastas',{});assert.equal(r.resultados[0].ultima_puja,null);});
test('las proformas sacan solo los campos previstos',async()=>{const {db}=makeDb([{id:'SUB-JA-2026-1234--0',sub:'SUB-JA-2026-1234',datos:{proforma:{precio:10},tablas:[],interno:'no'}}]);const r=await callTool(db,user,'mis_pujas',{});assert.equal(r.resultados[0].proforma.precio,10);assert.ok(!('datos' in r.resultados[0]));});
test('JWT: exige identidad, audiencia, cliente, rol y expiración',()=>{const cfg={issuer:'https://test/auth/v1',audience:'https://test/mcp',clientId:'client'};const token={sub:user.id,iss:cfg.issuer,role:'authenticated',aud:cfg.audience,client_id:cfg.clientId,exp:Math.floor(Date.now()/1000)+60};assert.ok(validClaims(token,user,cfg));for(const bad of [{aud:'authenticated'},{client_id:'other'},{role:'service_role'},{exp:0},{is_anonymous:true},{sub:'otro'},{iss:'https://evil'}])assert.ok(!validClaims({...token,...bad},user,cfg));assert.equal(decodeClaims('bad'),null);});
test('RPC negocia versión, enumera herramientas, distingue errores y notificaciones',async()=>{const {db}=makeDb();assert.equal((await rpc({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18'}},db,user)).result.protocolVersion,'2025-06-18');assert.equal((await rpc({jsonrpc:'2.0',id:2,method:'tools/list'},db,user)).result.tools.length,6);assert.equal((await rpc({jsonrpc:'2.0',id:3,method:'tools/call',params:{name:'borrar'}},db,user)).result.isError,true);assert.equal(await rpc({jsonrpc:'2.0',method:'notifications/initialized'},db,user),null);});

test('la función Edge deniega acceso sin cliente configurado o bearer y sirve solo metadatos públicos',async()=>{
 let handler;globalThis.Deno={env:{get:k=>({SUPABASE_URL:'https://test.local',SUPABASE_ANON_KEY:'test-public-key'})[k]},serve:f=>{handler=f;}};
 await import('../supabase/functions/sema-chatgpt/index.ts');
 const endpoint='https://dcunqnyzqcabboajgdil.supabase.co/functions/v1/sema-chatgpt';
 const noAuth=await handler(new Request(endpoint,{method:'POST',body:'{}'}));assert.equal(noAuth.status,401);assert.match(noAuth.headers.get('www-authenticate'),/resource_metadata=/);
 const meta=await handler(new Request(endpoint+'/oauth-protected-resource'));assert.equal(meta.status,200);assert.equal((await meta.json()).resource,endpoint);
 assert.equal((await handler(new Request(endpoint))).status,405);delete globalThis.Deno;
});
