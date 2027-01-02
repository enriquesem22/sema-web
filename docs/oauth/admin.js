(() => {
 'use strict';
 const $=id=>document.getElementById(id), cfg=window.SEMA_CONFIG||{};
 const labels={catalogo:'Subastas, fichas e histórico',inversiones:'Seguimiento de inversiones y proformas',comentarios:'Comentarios del equipo',tareas:'Tareas asignadas a su cuenta',crear_comentarios:'Publicar nuevos comentarios',completar_tareas:'Marcar sus tareas como hechas',anadir_notas:'Añadir notas a sus tareas'};
 const dependencies={crear_comentarios:'comentarios',completar_tareas:'tareas',anadir_notas:'tareas'};
 const states={pendiente:'Pendiente de aprobación',aprobada:'Acceso aprobado',rechazada:'Solicitud rechazada',revocada:'Acceso retirado'};
 let sb,adminActive=false,rendering=false;
 const error=message=>{$('status').hidden=true;$('error').hidden=false;$('error').textContent=message;};
 const counts=rows=>rows.filter(r=>r.estado==='pendiente').length+' solicitudes pendientes · '+rows.filter(r=>r.estado==='aprobada').length+' aprobadas';
 async function render(){
  if(rendering)return;rendering=true;adminActive=false;
  try{
   $('error').hidden=true;$('accounts').hidden=true;$('login').hidden=true;$('status').hidden=false;$('logout').hidden=true;
   if(!cfg.supabaseUrl||!cfg.supabaseAnonKey||!window.supabase?.createClient){error('La configuración de SeMá no está disponible.');return;}
   sb=sb||window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey,{auth:{storageKey:'sema-chatgpt-admin',detectSessionInUrl:false}});
   const {data:{user}}=await sb.auth.getUser();if(!user){$('status').hidden=true;$('login').hidden=false;return;}
   $('logout').hidden=false;
   const {data:admin,error:adminErr}=await sb.rpc('sema_mcp_es_admin');if(adminErr||admin!==true){error('Solo el titular autorizado puede gestionar los accesos del conector.');return;}
   const [members,allowed,requests]=await Promise.all([sb.from('perfiles').select('user_id,nombre').order('nombre'),sb.from('sema_mcp_autorizados').select('user_id,permisos'),sb.from('sema_mcp_solicitudes').select('user_id,estado,solicitada_en,decidida_en').order('solicitada_en',{ascending:false})]);
   if(members.error||allowed.error||requests.error){error('No se pudo consultar la lista de accesos.');return;}
   const people=new Map((members.data||[]).map(r=>[r.user_id,r.nombre])), scopes=new Map((allowed.data||[]).map(r=>[r.user_id,r.permisos]));
   const rows=(requests.data||[]).sort((a,b)=>Number(b.estado==='pendiente')-Number(a.estado==='pendiente'));
   $('count').textContent=counts(rows);$('list').replaceChildren();$('updated').textContent='';
   if(!rows.length){$('list').textContent='Aún no hay solicitudes de conexión.';}
   for(const r of rows){
    const row=document.createElement('article'),title=document.createElement('h2'),state=document.createElement('span'),choices=document.createElement('div'),actions=document.createElement('div');
    row.className='account';title.textContent=people.get(r.user_id)||'Cuenta '+r.user_id;state.className='state'+(r.estado==='aprobada'?' allowed':r.estado==='pendiente'?' pending':'');state.textContent=(states[r.estado]||r.estado)+' · '+new Date(r.solicitada_en).toLocaleString('es-ES');title.append(state);
    choices.className='choices';actions.className='actions';
    const chosen=new Set(scopes.get(r.user_id)||[]),checks=[];
    const approve=document.createElement('button'),reject=document.createElement('button');
    approve.type=reject.type='button';approve.textContent=r.estado==='aprobada'?'Guardar permisos':'Aprobar acceso';reject.textContent=r.estado==='aprobada'?'Retirar acceso':'Rechazar';reject.className='secondary';
    const change=(e)=>{
     if(e?.target.checked&&dependencies[e.target.value]){const parent=checks.find(c=>c.value===dependencies[e.target.value]);if(parent)parent.checked=true;}
     if(e&&!e.target.checked){checks.filter(c=>dependencies[c.value]===e.target.value).forEach(c=>c.checked=false);}
     approve.disabled=!checks.some(c=>c.checked);
    };
    for(const [key,name] of Object.entries(labels)){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=key;input.checked=chosen.has(key);input.addEventListener('change',change);label.append(input,document.createTextNode(name));choices.append(label);checks.push(input);}
    change();
    async function decide(decision){
     if(decision==='revocada'&&!window.confirm('¿Retirar el acceso a ChatGPT de esta cuenta?'))return;
     const permissions=decision==='aprobada'?checks.filter(c=>c.checked).map(c=>c.value):[];
     if(decision==='aprobada'&&!permissions.length)return;
     approve.disabled=reject.disabled=true;checks.forEach(c=>c.disabled=true);$('error').hidden=true;
     try{const {error:err}=await sb.rpc('sema_mcp_decidir_solicitud',{p_usuario:r.user_id,p_decision:decision,p_permisos:permissions});if(err)throw new Error('No se pudo guardar la decisión.');await render();$('updated').textContent='Decisión guardada.';}
     catch(e){error(e.message);checks.forEach(c=>c.disabled=false);reject.disabled=false;change();}
    }
    approve.addEventListener('click',()=>decide('aprobada'));reject.addEventListener('click',()=>decide(r.estado==='aprobada'?'revocada':'rechazada'));actions.append(approve);if(['pendiente','aprobada'].includes(r.estado))actions.append(reject);
    row.append(title,choices,actions);$('list').append(row);
   }
   $('status').hidden=true;$('accounts').hidden=false;adminActive=true;
  }finally{rendering=false;}
 }
 $('login').addEventListener('submit',async e=>{e.preventDefault();const btn=e.target.querySelector('button');btn.disabled=true;const form=new FormData(e.target);try{const {error:err}=await sb.auth.signInWithPassword({email:String(form.get('email')),password:String(form.get('password'))});e.target.elements.password.value='';if(err)throw new Error('Credenciales no válidas.');await render();}catch(err){error(err.message);}finally{btn.disabled=false;}});
 $('logout').addEventListener('click',async()=>{try{adminActive=false;await sb.auth.signOut({scope:'local'});await render();}catch{error('No se pudo cerrar la sesión.');}});
 $('refresh').addEventListener('click',()=>render().catch(()=>error('No se pudieron actualizar las solicitudes.')));
 // Actualiza el aviso sin borrar las selecciones que el titular aún no ha guardado.
 setInterval(async()=>{if(!adminActive||rendering||document.hidden)return;try{const {data,error:err}=await sb.from('sema_mcp_solicitudes').select('estado');if(!err&&Array.isArray(data))$('count').textContent=counts(data);}catch{}},20000);
 render().catch(()=>error('No se pudo comprobar el acceso.'));
})();
