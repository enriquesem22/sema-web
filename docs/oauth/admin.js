(() => {
 'use strict';
 const $=id=>document.getElementById(id), cfg=window.SEMA_CONFIG||{};let sb;
 const error=message=>{$('status').hidden=true;$('error').hidden=false;$('error').textContent=message;};
 async function render(){
  $('error').hidden=true;$('accounts').hidden=true;$('login').hidden=true;$('status').hidden=false;$('logout').hidden=true;
  if(!cfg.supabaseUrl||!cfg.supabaseAnonKey||!window.supabase?.createClient){error('La configuración de SeMá no está disponible.');return;}
  sb=sb||window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey,{auth:{storageKey:'sema-chatgpt-admin',detectSessionInUrl:false}});
  const {data:{user}}=await sb.auth.getUser();if(!user){$('status').hidden=true;$('login').hidden=false;return;}
  $('logout').hidden=false;
  const {data:admin,error:adminErr}=await sb.rpc('sema_mcp_es_admin');if(adminErr||admin!==true){error('Solo el titular autorizado puede gestionar los accesos del conector.');return;}
  const [members,allowed]=await Promise.all([sb.from('perfiles').select('user_id,nombre').order('nombre'),sb.from('sema_mcp_autorizados').select('user_id,autorizado_en')]);
  if(members.error||allowed.error){error('No se pudo consultar la lista de accesos.');return;}
  const ids=new Set((allowed.data||[]).map(r=>r.user_id));$('count').textContent=ids.size+' cuentas autorizadas';$('list').replaceChildren();
  for(const person of members.data||[]){const active=ids.has(person.user_id), row=document.createElement('div'), label=document.createElement('p'), state=document.createElement('span'), button=document.createElement('button');row.className='account';label.textContent=person.nombre||'Cuenta de SeMá';state.className='state'+(active?' allowed':'');state.textContent=active?'Autorizada':'Sin acceso al conector';label.append(state);button.textContent=active?'Retirar':'Autorizar';button.className=active?'secondary':'';button.type='button';button.addEventListener('click',async()=>{button.disabled=true;$('error').hidden=true;try{const q=active?await sb.from('sema_mcp_autorizados').delete().eq('user_id',person.user_id):await sb.from('sema_mcp_autorizados').insert({user_id:person.user_id});if(q.error)throw new Error('No se pudo cambiar el acceso.');await render();}catch(e){error(e.message);button.disabled=false;}});row.append(label,button);$('list').append(row);}
  $('status').hidden=true;$('accounts').hidden=false;
 }
 $('login').addEventListener('submit',async e=>{e.preventDefault();const btn=e.target.querySelector('button');btn.disabled=true;const form=new FormData(e.target);try{const {error:err}=await sb.auth.signInWithPassword({email:String(form.get('email')),password:String(form.get('password'))});e.target.elements.password.value='';if(err)throw new Error('Credenciales no válidas.');await render();}catch(err){error(err.message);}finally{btn.disabled=false;}});
 $('logout').addEventListener('click',async()=>{try{await sb.auth.signOut({scope:'local'});await render();}catch{error('No se pudo cerrar la sesión.');}});
 render().catch(()=>error('No se pudo comprobar el acceso.'));
})();
