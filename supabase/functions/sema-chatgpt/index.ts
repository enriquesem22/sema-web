import { decodeClaims, validClaims, rpc, normalizePermissions } from './core.mjs';
import { createDemoDb, labelDemoResponse } from './demo.mjs';
const base=(Deno.env.get('SUPABASE_URL')||'').replace(/\/$/,'');
const external=(Deno.env.get('SEMA_MCP_PUBLIC_ORIGIN')||base).replace(/\/$/,'');
const issuer=external+'/auth/v1';
const resource=external+'/functions/v1/sema-chatgpt';
const metadata=resource+'/oauth-protected-resource';
const clientId=Deno.env.get('SEMA_MCP_OAUTH_CLIENT_ID')||'';
const reviewerId=Deno.env.get('SEMA_MCP_REVIEWER_USER_ID')||'';
const reviewEnabled=Deno.env.get('SEMA_MCP_REVIEWER_ENABLED')==='true';
let key=Deno.env.get('SUPABASE_ANON_KEY')||'';
try {const k=JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')||'{}');key=k.default||key;}catch{ /* no secrets */ }
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json=(data:unknown,status=200,extra:Record<string,string>={})=>new Response(JSON.stringify(data),{status,headers:{...headers,...extra}});
const unauthorized=()=>json({error:'invalid_token'},401,{'WWW-Authenticate':`Bearer resource_metadata="${metadata}"`});
Deno.serve(async(req:Request)=>{
 const path=new URL(req.url).pathname;
 if(req.method==='GET'&&(path.endsWith('/oauth-protected-resource')||path.includes('/.well-known/oauth-protected-resource')))return json({resource,authorization_servers:[issuer],bearer_methods_supported:['header'],resource_name:'SeMá Deal Finder'});
 if(req.method==='GET'||req.method==='DELETE')return json({error:'Method not allowed'},405,{Allow:'POST'});
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 if(!base||!key||!clientId)return unauthorized(); // Inactivo de forma segura hasta registrar el cliente y configurar audiencia.
 const auth=req.headers.get('authorization')||''; if(!/^Bearer [A-Za-z0-9_.-]+$/i.test(auth))return unauthorized();
 const token=auth.slice(7);const claims=decodeClaims(token);if(!claims||claims.client_id!==clientId)return unauthorized();
 const inputHeaders={apikey:key,Authorization:'Bearer '+token};
 let user;
 try { const r=await fetch(base+'/auth/v1/user',{headers:inputHeaders,signal:AbortSignal.timeout(8000)});if(!r.ok)return unauthorized();user=await r.json(); }catch{return json({error:'Servicio de autenticación no disponible'},503);}
 if(!validClaims(claims,user,{issuer,audience:resource,clientId}))return unauthorized();
 const db=async(table:string,params:Record<string,unknown>)=>{const url=new URL(base+'/rest/v1/'+table);for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));const r=await fetch(url,{headers:inputHeaders,signal:AbortSignal.timeout(10000)});if(!r.ok)throw new Error('No fue posible consultar los datos autorizados.');return r.json();};
 const mutate=async(action:string,params:Record<string,unknown>)=>{
  if(!['sema_mcp_crear_comentario','sema_mcp_completar_tarea','sema_mcp_anadir_nota'].includes(action))throw new Error('Acción no permitida.');
  const r=await fetch(base+'/rest/v1/rpc/'+action,{method:'POST',headers:{...inputHeaders,'Content-Type':'application/json'},body:JSON.stringify(params),signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw new Error('No se pudo guardar el cambio. Comprueba los permisos, la tarea y el límite de texto.');
  const result=await r.json();if(!result||result.guardado!==true)throw new Error('No se ha podido confirmar el cambio. Consulta el estado antes de repetir.');
  return result;
 };
 try {
  // La autorización se comprueba en cada llamada. Eliminarla corta el acceso aunque exista un token válido.
  const allowed=await db('sema_mcp_autorizados',{select:'user_id,permisos',user_id:'eq.'+user.id,limit:1});
  const permissions=normalizePermissions(Array.isArray(allowed)?allowed.find(row=>row.user_id===user.id)?.permisos:null);
  if(!permissions.length)return json({error:'Tu cuenta no está autorizada por el titular de SeMá para usar el conector'},403);
  // Exige además un perfil actual de SeMá, no basta un token antiguo ni una cuenta anónima.
  const members=await db('perfiles',{select:'user_id',user_id:'eq.'+user.id,limit:1});if(!Array.isArray(members)||!members.length)return json({error:'No tienes acceso a SeMá Deal Finder'},403);
  const raw=await req.text();if(raw.length>32768)return json({error:'Petición demasiado grande'},413);
  let body;try{body=JSON.parse(raw);}catch{return json({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}},400);}
  const isReviewer=Boolean(reviewerId&&user.id===reviewerId);
  if(isReviewer&&!reviewEnabled)return json({error:'La cuenta de demostración no está habilitada'},403);
  if(isReviewer){
   // Defensa adicional: si el usuario de revisión puede leer cualquier tabla real, no sirve la demo.
   const check=await Promise.all(['subastas','mis_subastas','ms_comentarios','pizarras','pizarra_pasos','docs','archivos','bienes','cierres','lecturas','lotes','ms_archivos','pizarra_personas','pizarra_fases','editores','cargas'].map(t=>db(t,{select:'*',limit:1})));
   if(check.some(rows=>!Array.isArray(rows)||rows.length!==0))return json({error:'Cuenta de demostración no aislada'},503);
  }
  let result=await rpc(body,isReviewer?createDemoDb(user.id):db,user,isReviewer?permissions.filter(p=>!['crear_comentarios','completar_tareas','anadir_notas'].includes(p)):permissions,isReviewer?null:mutate);if(isReviewer)result=labelDemoResponse(result);return result===null?new Response(null,{status:202,headers:{'Cache-Control':'no-store'}}):json(result);
 }catch{return json({error:'Servicio temporalmente no disponible'},503);}
});
