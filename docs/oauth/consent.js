(() => {
 'use strict';
 const $=id=>document.getElementById(id), cfg=window.SEMA_CONFIG||{}, oauth=window.SEMA_OAUTH_CONFIG||{};
 const id=new URL(location.href).searchParams.get('authorization_id');
 const labels={catalogo:'Subastas, fichas e histórico',inversiones:'Seguimiento de inversiones y proformas',comentarios:'Comentarios del equipo',tareas:'Mis tareas asignadas',crear_comentarios:'Publicar nuevos comentarios',completar_tareas:'Marcar mis tareas como hechas',anadir_notas:'Añadir notas a mis tareas'};
 let sb, details, currentUser;
 function error(message){$('status').hidden=true;$('error').hidden=false;$('error').textContent=message;}
 function allowedCallback(value){try{const u=new URL(value), expected=new URL(oauth.redirectUri);return u.protocol==='https:'&&u.origin===expected.origin&&u.pathname===expected.pathname&&!u.username&&!u.password;}catch{return false;}}
 function go(url){if(!allowedCallback(url))throw new Error('Destino inválido.');location.replace(url);}
 async function oauthRequest(action){
  const {data:{session}}=await sb.auth.getSession();if(!session?.access_token)throw new Error('Sesión no válida.');
  const endpoint=cfg.supabaseUrl.replace(/\/$/,'')+'/auth/v1/oauth/authorizations/'+encodeURIComponent(id)+(action?'/consent':'');
  const response=await fetch(endpoint,{method:action?'POST':'GET',headers:{apikey:cfg.supabaseAnonKey,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},...(action?{body:JSON.stringify({action})}:{})});
  if(!response.ok)throw new Error('La solicitud ha caducado o no es válida. Inicia de nuevo la conexión desde ChatGPT.');return response.json();
 }
 async function access(user){
  const [allowed,request]=await Promise.all([sb.from('sema_mcp_autorizados').select('user_id,permisos').eq('user_id',user.id).maybeSingle(),sb.from('sema_mcp_solicitudes').select('estado').eq('user_id',user.id).maybeSingle()]);
  if(allowed.error||request.error)throw new Error('No se pudo comprobar el acceso.');
  const permissions=request.data?.estado==='aprobada'&&Array.isArray(allowed.data?.permisos)?allowed.data.permisos.filter(p=>Object.hasOwn(labels,p)):[];
  return {permissions,state:request.data?.estado||null};
 }
 function showRequest(state,verified){
  $('status').hidden=true;$('request').hidden=false;$('consent').hidden=true;
  $('request-access').hidden=!!state||!verified;$('check-access').hidden=state!=='pendiente';
  $('request-state').textContent=({pendiente:'Tu solicitud está pendiente de aprobación. Cuando el titular la apruebe, vuelve a conectar desde ChatGPT.',rechazada:'El titular ha rechazado tu solicitud. Contacta con él si necesitas acceso.',revocada:'El titular ha retirado tu acceso. Contacta con él si necesitas recuperarlo.',aprobada:'No tienes permisos vigentes. Contacta con el titular.'})[state]||'Todavía no tienes acceso al conector. Solicita permiso al titular de SeMá.';
 }
 async function load(){
  details=null;currentUser=null;$('error').hidden=true;$('consent').hidden=true;$('request').hidden=true;$('status').hidden=false;
  if(!id||!oauth.clientId||!oauth.redirectUri||!allowedCallback(oauth.redirectUri)){error('La conexión no está habilitada o la solicitud no es válida.');return;}
  if(!cfg.supabaseUrl||!cfg.supabaseAnonKey||!window.supabase?.createClient){error('No se pudo iniciar la autenticación.');return;}
  sb=sb||window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey,{auth:{storageKey:'sema-chatgpt-consent',detectSessionInUrl:false}});
  const {data:{user}}=await sb.auth.getUser();
  if(!user){$('status').hidden=true;$('login').hidden=false;return;}
  $('login').hidden=true;
  const {data:member,error:memberError}=await sb.from('perfiles').select('user_id').eq('user_id',user.id).maybeSingle();
  if(memberError||!member){error('Esta cuenta no tiene acceso a SeMá Deal Finder.');return;}
  const a=await access(user);
  const data=await oauthRequest();
  if(!data)throw new Error('La solicitud ha caducado. Inicia de nuevo la conexión desde ChatGPT.');
  if(!('authorization_id' in data)){
   if(!allowedCallback(data.redirect_url))throw new Error('La solicitud no corresponde al conector de SeMá.');
   if(!a.permissions.length){currentUser=user;showRequest(a.state,false);return;}
   go(data.redirect_url);return;
  }
  if(data.client?.id!==oauth.clientId||data.redirect_uri!==oauth.redirectUri||data.user?.id!==user.id){error('La solicitud no corresponde al conector autorizado de SeMá.');return;}
  details=data;currentUser=user;
  if(!a.permissions.length){showRequest(a.state,true);return;}
  $('status').hidden=true;$('account').textContent=user.email||'Usuario SeMá';$('client').textContent=data.client.name||'ChatGPT';$('scopes').textContent=data.scope||'Acceso a la cuenta';
  $('permission-list').replaceChildren(...a.permissions.map(p=>{const li=document.createElement('li');li.textContent=labels[p];return li;}));$('consent').hidden=false;
 }
 $('login').addEventListener('submit',async e=>{e.preventDefault();const btn=e.target.querySelector('button');btn.disabled=true;const form=new FormData(e.target);try{const {error:err}=await sb.auth.signInWithPassword({email:String(form.get('email')),password:String(form.get('password'))});e.target.elements.password.value='';if(err)throw new Error('Credenciales no válidas o sesión no disponible.');await load();}catch(err){error(err.message);}finally{btn.disabled=false;}});
 $('request-access').addEventListener('click',async()=>{if(!details||!currentUser)return;const btn=$('request-access');btn.disabled=true;try{const {error:err}=await sb.from('sema_mcp_solicitudes').insert({user_id:currentUser.id});if(err){const a=await access(currentUser);if(!a.state)throw new Error('No se pudo enviar la solicitud.');showRequest(a.state,true);return;}showRequest('pendiente',true);}catch(e){error(e.message);}finally{btn.disabled=false;}});
 $('check-access').addEventListener('click',async()=>{if(!currentUser)return;try{const a=await access(currentUser);if(a.permissions.length){$('request-state').textContent='¡Acceso aprobado! Vuelve a iniciar la conexión desde ChatGPT.';$('check-access').hidden=true;}else showRequest(a.state,true);}catch(e){error(e.message);}});
 async function decision(approve){if(!details||!currentUser)return;const buttons=[$('approve'),$('deny')];buttons.forEach(b=>b.disabled=true);try{if(approve){const a=await access(currentUser);if(!a.permissions.length){showRequest(a.state,true);return;}}const data=await oauthRequest(approve?'approve':'deny');if(!data?.redirect_url)throw new Error('No se pudo completar la autorización.');go(data.redirect_url);}catch(e){error(e.message);}finally{buttons.forEach(b=>b.disabled=false);}}
 $('approve').addEventListener('click',()=>decision(true));$('deny').addEventListener('click',()=>decision(false));load().catch(e=>error(e.message||'No se pudo comprobar la solicitud.'));
})();
