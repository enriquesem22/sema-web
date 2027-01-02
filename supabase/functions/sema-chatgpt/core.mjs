// SeMá Deal Finder — consultas y tres acciones acotadas, sin credenciales de servicio.
export const WEB = 'https://enriquesem22.github.io/sema-web/';
const nullable = (s) => s == null || s === '';
const sqlFilterText = (s) => typeof s === 'string' && /^[\p{L}\p{M}\p{N} .'-]{1,80}$/u.test(s);
const subPattern = /^SUB-[A-Z0-9]{2,8}-\d{4}-[A-Z0-9]+$/;
const viewFields = 'id,sub,lote,situacion,fecha_inicio,fecha_conclusion,valor_subasta,tasacion,deposito,puja_minima,cantidad_reclamada,tipos,direccion,direccion_dudosa,municipio,provincia,ocupacion,cargas,cargas_texto,pujas,pujas_leidas,ultima_puja,ultima_puja_leida,n_revision,n_descartados,mi_subasta,url_ficha';
export const ALL_PERMISSIONS=Object.freeze(['catalogo','inversiones','comentarios','tareas','crear_comentarios','completar_tareas','anadir_notas']);
const scopeByTool=Object.freeze({buscar_subastas:'catalogo',detalle_subasta:'catalogo',historico_subastas:'catalogo',mis_pujas:'inversiones',comentarios_subasta:'comentarios',mis_tareas:'tareas',crear_comentario:'crear_comentarios',completar_tarea:'completar_tareas',anadir_nota_tarea:'anadir_notas'});
const requires={crear_comentarios:'comentarios',completar_tareas:'tareas',anadir_notas:'tareas'};
export const normalizePermissions=value=>{const scopes=Array.isArray(value)?[...new Set(value.filter(x=>ALL_PERMISSIONS.includes(x)))]:[];return scopes.filter(x=>!requires[x]||scopes.includes(requires[x]));};
export const toolsFor=perms=>TOOLS.filter(t=>normalizePermissions(perms).includes(scopeByTool[t.name]));
const readOnly = {readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false};
const write = {readOnlyHint:false,destructiveHint:false,idempotentHint:false,openWorldHint:false};
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const schema = (properties, required=[]) => ({type:'object',properties,required,additionalProperties:false});
const str = (description,maxLength=80) => ({type:'string',description,maxLength});
const number = (description,maximum=100) => ({type:'integer',description,minimum:1,maximum});
const limit = number('Máximo de resultados por página (por defecto 20).',30);
const offset = {type:'integer',description:'Desplazamiento para paginar.',minimum:0,maximum:5000};
const taskId={...str('UUID exacto de una tarea propia obtenido con mis_tareas.',36),pattern:uuidPattern.source};
const commentId={...str('Identificador exacto de Mis pujas obtenido con mis_pujas.',100),pattern:'^SUB-[A-Z0-9-]+_[A-Za-z0-9-]+$'};
const lookup = {sub:{...str('Identificador BOE de la subasta.'),pattern:subPattern.source}};
export const TOOLS = [
 {name:'buscar_subastas',title:'Buscar subastas',description:'Busca lotes activos, próximas aperturas o lotes en revisión en la base de SeMá. Importes en EUR y última puja con fecha; no es una cotización en tiempo real.',inputSchema:schema({provincia:str('Provincia, por ejemplo Sevilla'),municipio:str('Municipio'),tipo:str('Tipo, por ejemplo Garaje o Vivienda'),estado:{type:'string',enum:['activas','proximas','revision']},valor_max:{type:'number',minimum:0,maximum:1000000000,description:'Valor de subasta máximo en euros, no puja máxima recomendada.'},limit,offset}),annotations:readOnly},
 {name:'detalle_subasta',title:'Detalle de una subasta',description:'Consulta lotes, importes, cargas declaradas, ocupación, bienes, última puja registrada y enlaces de una subasta concreta. No sustituye una nota simple ni verifica ocupación.',inputSchema:schema(lookup,['sub']),annotations:readOnly},
 {name:'mis_pujas',title:'Mis pujas y proformas',description:'Consulta las subastas seguidas por el equipo de SeMá y sus proformas guardadas; no inventa costes ni rentabilidades. Permite indicar una subasta concreta.',inputSchema:schema({...lookup,limit,offset}),annotations:readOnly},
 {name:'comentarios_subasta',title:'Comentarios de una subasta',description:'Lee los comentarios compartidos del equipo de una subasta existente en Mis pujas. No modifica ni publica comentarios.',inputSchema:schema({id:str('Identificador exacto de Mis pujas; obtenido con mis_pujas.',100),limit,offset},['id']),annotations:readOnly},
 {name:'mis_tareas',title:'Mis tareas de las pizarras',description:'Lee los pasos asignados a la cuenta SeMá conectada dentro de las pizarras que puede ver. No acepta identificadores de otro usuario.',inputSchema:schema({pendientes:{type:'boolean',description:'Solo tareas sin estado hecho (por defecto true).'},limit,offset}),annotations:readOnly},
 {name:'historico_subastas',title:'Histórico de subastas',description:'Lee cierres históricos registrados en SeMá, filtrados por provincia, municipio y tipo. Los precios de cierre pueden faltar.',inputSchema:schema({provincia:str('Provincia'),municipio:str('Municipio'),tipo:str('Tipo de inmueble'),limit,offset}),annotations:readOnly},
 {name:'crear_comentario',title:'Añadir comentario de subasta',description:'Publica un comentario firmado por la cuenta conectada en una subasta de Mis pujas. Solo tras petición explícita del usuario; confirma la subasta y el texto. No cambia estados ni proformas.',inputSchema:schema({id:commentId,texto:str('Texto del comentario que el usuario desea publicar.',4000)},['id','texto']),annotations:write},
 {name:'completar_tarea',title:'Marcar como hecha una tarea mía',description:'Marca como hecha una única tarea asignada a la cuenta conectada. Usa el UUID de mis_tareas y confirma el título de la tarea. No cambia ninguna subasta ni tareas ajenas.',inputSchema:schema({tarea_id:taskId},['tarea_id']),annotations:{...write,idempotentHint:true}},
 {name:'anadir_nota_tarea',title:'Añadir nota a una tarea mía',description:'Añade texto a una única tarea propia conservando todas las notas anteriores. Solo con petición explícita, confirma la tarea y el texto.',inputSchema:schema({tarea_id:taskId,nota:str('Texto nuevo, no reemplaza las notas existentes.',2000)},['tarea_id','nota']),annotations:write}
];
function validate(def,args){
 if(!args || typeof args!=='object' || Array.isArray(args)) throw new Error('Argumentos inválidos.');
 const p=def.inputSchema.properties;
 for(const k of Object.keys(args)) {
   const v=args[k],s=p[k]; if(!s) throw new Error('Argumento no permitido: '+k);
   if(s.type==='string' && (typeof v!=='string'||!v.trim()||v.length>s.maxLength||(s.pattern&&!new RegExp(s.pattern).test(v))||(!s.enum&&!['sub','id','tarea_id','texto','nota'].includes(k)&&!sqlFilterText(v))||(k==='id'&&!/^SUB-[A-Z0-9-]+(?:[_-][A-Z0-9-]+)*$/i.test(v))))throw new Error('Texto no válido: '+k);
   if(s.enum&&!s.enum.includes(v))throw new Error('Valor no permitido: '+k);
   if(['integer','number'].includes(s.type) && (typeof v!=='number'|| !Number.isFinite(v)||(s.type==='integer'&&!Number.isInteger(v))||v<s.minimum||v>s.maximum))throw new Error('Número fuera de rango: '+k);
   if(s.type==='boolean'&&typeof v!=='boolean')throw new Error('Valor booleano necesario: '+k);
 }
 for(const k of def.inputSchema.required)if(nullable(args[k]))throw new Error('Falta '+k+'.');
}
function filters(a){const q={}; if(a.provincia)q.provincia='ilike.'+a.provincia; if(a.municipio)q.municipio='ilike.'+a.municipio; if(a.tipo)q.tipos='ilike.*'+a.tipo+'*'; return q;}
const page = (a) => ({limit:(a.limit||20)+1,offset:a.offset||0});
const listing = (rows,a) => ({resultados:rows.slice(0,a.limit||20).map(link),siguiente_offset:rows.length>(a.limit||20)?(a.offset||0)+(a.limit||20):null});
const link = (r) => ({...r,...(r.sub?{url_sema:WEB+'#ficha-'+encodeURIComponent(r.sub)}:{})});
export async function callTool(db,user,name,args={},permissions=[],mutate=null){
 const scopes=normalizePermissions(permissions);
 const def=toolsFor(scopes).find(t=>t.name===name); if(!def)throw new Error('Herramienta no disponible: no tienes permiso concedido por el titular.'); validate(def,args);
 const a=args;
 const hasInvestment=scopes.includes('inversiones');
 const permittedViewFields=hasInvestment?viewFields:viewFields.split(',').filter(x=>!['n_revision','n_descartados','mi_subasta'].includes(x)).join(',');
 if(!def.annotations.readOnlyHint){
  if(typeof mutate!=='function')throw new Error('Las acciones de edición no están habilitadas aquí.');
  if(name==='crear_comentario')return mutate('sema_mcp_crear_comentario',{p_subasta:a.id,p_texto:a.texto.trim()});
  if(name==='completar_tarea')return mutate('sema_mcp_completar_tarea',{p_id:a.tarea_id});
  if(name==='anadir_nota_tarea')return mutate('sema_mcp_anadir_nota',{p_id:a.tarea_id,p_nota:a.nota.trim()});
 }
 switch(name){
 case 'buscar_subastas': {
   if(a.estado==='revision'&&!hasInvestment)throw new Error('El titular no te ha concedido acceso al seguimiento de inversiones.');
   const view=a.estado==='revision'?'vista_en_revision':'vista_activas';
   const q={select:permittedViewFields,...filters(a),...page(a),order:'fecha_conclusion.asc.nullslast,id.asc'};
   if(a.estado==='proximas')q.situacion='eq.Próxima apertura';
   else if(a.estado!=='revision')q.situacion='in.("Celebrándose","Próxima apertura")';
   if(a.valor_max!==undefined)q.valor_subasta='lte.'+a.valor_max;
   return listing(await db(view,q),a);
 }
 case 'detalle_subasta': {
   const q={sub:'eq.'+a.sub};
   const [lotes,bienes,archivos]=await Promise.all([
     db('vista_lotes',{...q,select:permittedViewFields+',resultado,precio_cierre,resultado_fecha',limit:50,order:'id.asc'}),
     db('bienes',{...q,select:'id,lote_id,subtipo,descripcion,direccion,municipio,provincia,ocupacion,ocupacion_texto,vivienda_habitual,visitable,cargas,cargas_texto,inscripcion_registral,ref_catastral,direccion_comprobacion,url_catastro',vigente:'eq.true',limit:50,order:'id.asc'}),
     db('archivos',{...q,select:'lote,tipo,nombre,leido',limit:50,order:'id.asc'})]);
   return {sub:a.sub,lotes:lotes.map(link),bienes,documentos_disponibles:archivos,nota:'Datos de SeMá; una lista sin documentos no significa inexistencia de cargas. Máximo 50 filas por categoría. Abre la ficha en la web para leer los archivos.',url_sema:WEB+'#ficha-'+encodeURIComponent(a.sub)};
 }
 case 'mis_pujas': {const q={select:'id,sub,lote,estado,datos,creada,version',...page(a),order:'creada.desc,id.asc'};if(a.sub)q.sub='eq.'+a.sub;const rows=await db('mis_subastas',q);return listing(rows.map(({datos,...r})=>({...r,proforma:datos?.proforma??null,tablas:datos?.tablas??[],url_mis_pujas:WEB+'#mis-'+encodeURIComponent(r.id)})),a);}
 case 'comentarios_subasta': { const rows=await db('ms_comentarios',{select:'id,subasta_id,texto,fijado,creado,editado',subasta_id:'eq.'+a.id,...page(a),order:'creado.desc,id.asc'});return listing(rows,a);}
 case 'mis_tareas': {
  const q={select:'id,pizarra_id,fase_id,titulo,nota,estado,fecha,movido',responsable:'eq.'+user.id,...page(a),order:'fecha.asc.nullslast,orden.asc,id.asc'};if(a.pendientes!==false)q.estado='neq.hecho';
  return listing(await db('pizarra_pasos',q),a);
 }
 case 'historico_subastas': return listing(await db('vista_historico',{select:'id,sub,lote,situacion,fecha_conclusion,resultado,precio_cierre,valor_subasta,tasacion,tipos,municipio,provincia,url_ficha',...filters(a),...page(a),order:'fecha_conclusion.desc.nullslast,id.asc'}),a);
 }
}
export function decodeClaims(token){try{const p=token.split('.');if(p.length!==3)return null;return JSON.parse(atob(p[1].replace(/-/g,'+').replace(/_/g,'/')));}catch{return null;}}
export function validClaims(claims,user,{issuer,audience,clientId}){
 return Boolean(user?.id&&claims?.sub===user.id&&claims.iss===issuer&&claims.role==='authenticated'&&claims.is_anonymous!==true&&Number.isFinite(claims.exp)&&claims.exp>Math.floor(Date.now()/1000)&&typeof clientId==='string'&&clientId!==''&&claims.client_id===clientId&&(claims.aud===audience||(Array.isArray(claims.aud)&&claims.aud.includes(audience))));
}
export const VERSIONS=['2026-07-28','2025-11-25','2025-06-18','2025-03-26'];
export async function rpc(body,db,user,permissions=[],mutate=null){
 if(!body||typeof body!=='object'||Array.isArray(body)||body.jsonrpc!=='2.0'||typeof body.method!=='string')return {jsonrpc:'2.0',id:body?.id??null,error:{code:-32600,message:'Invalid request'}};
 if(!Object.hasOwn(body,'id'))return null;
 const base={jsonrpc:'2.0',id:body.id};let result;
 switch(body.method){
 case 'initialize':result={protocolVersion:VERSIONS.includes(body.params?.protocolVersion)?body.params.protocolVersion:'2025-11-25',capabilities:{tools:{listChanged:false}},serverInfo:{name:'sema-deal-finder',version:'0.2.0'}};break;
 case 'server/discover':result={supportedVersions:VERSIONS,capabilities:{tools:{}}};break;
 case 'ping':result={};break;
 case 'tools/list':result={tools:toolsFor(permissions)};break;
 case 'tools/call':try{let data=await callTool(db,user,body.params?.name,body.params?.arguments??{},permissions,mutate);const serialized=JSON.stringify(data);if(serialized.length>150000)throw new Error('Demasiados datos; reduce el límite o consulta un lote concreto.');result={content:[{type:'text',text:serialized}]};}catch(e){result={isError:true,content:[{type:'text',text:String(e.message||'Error de consulta').slice(0,200)}]};}break;
 default:return {...base,error:{code:-32601,message:'Method not found'}};
 }
 return {...base,result};
}
