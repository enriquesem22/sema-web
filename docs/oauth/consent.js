(() => {
 'use strict';
 const $ = id=>document.getElementById(id), cfg=window.SEMA_CONFIG||{}, oauth=window.SEMA_OAUTH_CONFIG||{};
 const id=new URL(location.href).searchParams.get('authorization_id');
 let sb, details;
 function error(message){$('status').hidden=true;$('error').hidden=false;$('error').textContent=message;}
 function allowedCallback(value){try{const u=new URL(value), expected=new URL(oauth.redirectUri);return u.protocol==='https:'&&u.origin===expected.origin&&u.pathname===expected.pathname&&!u.username&&!u.password;}catch{return false;}}
 function go(url){if(!allowedCallback(url))throw new Error('Destino inválido.');location.replace(url);}
 async function oauthRequest(action){
  const {data:{session}}=await sb.auth.getSession();if(!session?.access_token)throw new Error('Sesión no válida.');
  const endpoint=cfg.supabaseUrl.replace(/\/$/,'')+'/auth/v1/oauth/authorizations/'+encodeURIComponent(id)+(action?'/consent':'');
  const response=await fetch(endpoint,{method:action?'POST':'GET',headers:{apikey:cfg.supabaseAnonKey,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},...(action?{body:JSON.stringify({action})}:{})});
  if(!response.ok)throw new Error('La solicitud ha caducado o no es válida.');return response.json();
 }
 async function load(){
  if(!id||!oauth.clientId||!oauth.redirectUri||!allowedCallback(oauth.redirectUri)){error('La conexión no está habilitada o la solicitud no es válida.');return;}
  if(!cfg.supabaseUrl||!cfg.supabaseAnonKey||!window.supabase?.createClient){error('No se pudo iniciar la autenticación.');return;}
  sb=sb||window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey,{auth:{storageKey:'sema-chatgpt-consent',detectSessionInUrl:false}});
  
  const {data:{user}}=await sb.auth.getUser();
  if(!user){$('status').hidden=true;$('login').hidden=false;return;}
  const {data:member,error:memberError}=await sb.from('perfiles').select('user_id').eq('user_id',user.id).maybeSingle();
  if(memberError||!member){error('Esta cuenta no tiene acceso a SeMá Deal Finder.');return;}
  const {data:allowed,error:accessError}=await sb.from('sema_mcp_autorizados').select('user_id').eq('user_id',user.id).maybeSingle();
  if(accessError||!allowed){error('Tu cuenta de SeMá no está autorizada para conectar con ChatGPT. Solicita permiso al titular.');return;}
  const data=await oauthRequest();
  if(!data){error('La solicitud ha caducado o no es válida. Inicia de nuevo la conexión desde ChatGPT.');return;}
  if(!('authorization_id' in data)){go(data.redirect_url);return;}
  if(data.client?.id!==oauth.clientId||data.redirect_uri!==oauth.redirectUri||data.user?.id!==user.id){error('La solicitud no corresponde al conector autorizado de SeMá.');return;}
  details=data;$('status').hidden=true;$('login').hidden=true;$('error').hidden=true;$('account').textContent=user.email||'Usuario SeMá';$('client').textContent=data.client.name||'ChatGPT';$('scopes').textContent=data.scope||'Acceso a la cuenta';$('consent').hidden=false;
 }
 $('login').addEventListener('submit',async e=>{e.preventDefault();const btn=e.target.querySelector('button');btn.disabled=true;const form=new FormData(e.target);try{const {error:err}=await sb.auth.signInWithPassword({email:String(form.get('email')),password:String(form.get('password'))});e.target.elements.password.value='';if(err)throw new Error('Credenciales no válidas o sesión no disponible.');await load();}catch(err){error(err.message);}finally{btn.disabled=false;}});
 async function decision(approve){if(!details)return;const buttons=[$('approve'),$('deny')];buttons.forEach(b=>b.disabled=true);try{const data=await oauthRequest(approve?'approve':'deny');if(!data?.redirect_url)throw new Error('No se pudo completar la autorización.');go(data.redirect_url);}catch(e){error(e.message);buttons.forEach(b=>b.disabled=false);}}
 $('approve').addEventListener('click',()=>decision(true));$('deny').addEventListener('click',()=>decision(false));load().catch(()=>error('No se pudo comprobar la solicitud. Inténtalo de nuevo.'));
})();
