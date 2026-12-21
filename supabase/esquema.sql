-- Esquema de Supabase para la web SeMá Deal Finder.
-- Se pega entero en el «SQL Editor» del proyecto y se ejecuta una vez.
--
-- Qué hace:
--  * Almacenamiento privado «panel»: las tablas, mapas y contornos que sube el flujo de GitHub.
--    Solo pueden leerlo usuarios que han entrado con email y contraseña. Nadie puede escribir desde la web
--    (la subida diaria usa la clave secreta del proyecto, que se salta estas reglas).
--  * Tabla «docs»: las marcas (en revisión / descartado) y las subastas archivadas del Histórico.
--    Las leen todos los usuarios que han entrado; solo pueden cambiarlas los de la tabla «editores».
--  * Tabla «editores»: quién puede marcar. Se rellena a mano (ver el final).

-- Almacenamiento
insert into storage.buckets (id, name, public) values ('panel', 'panel', false)
on conflict (id) do update set public = false;

drop policy if exists "panel: leer con sesion" on storage.objects;
create policy "panel: leer con sesion" on storage.objects
  for select to authenticated using (bucket_id = 'panel');

-- Quién puede marcar
create table if not exists public.editores (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.editores enable row level security;
drop policy if exists "editores: verse a si mismo" on public.editores;
create policy "editores: verse a si mismo" on public.editores
  for select to authenticated using (user_id = auth.uid());

-- Marcas y archivadas
create table if not exists public.docs (
  path text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.docs enable row level security;

drop policy if exists "docs: leer con sesion" on public.docs;
create policy "docs: leer con sesion" on public.docs
  for select to authenticated using (true);

drop policy if exists "docs: escribir editores" on public.docs;
create policy "docs: escribir editores" on public.docs
  for all to authenticated
  using (exists (select 1 from public.editores e where e.user_id = auth.uid()))
  with check (exists (select 1 from public.editores e where e.user_id = auth.uid()));

-- Acceso por la API solo para usuarios con sesión (el proyecto se crea sin dar acceso automático a las tablas nuevas)
revoke all on public.editores, public.docs from anon;
grant select on public.editores to authenticated;
grant select, insert, update, delete on public.docs to authenticated;
-- La clave secreta (subida desde GitHub o el PC) también necesita permiso explícito
grant select, insert, update, delete on public.docs, public.editores to service_role;

-- Realtime: avisa a las pantallas abiertas cuando cambian las marcas. Respeta las reglas de lectura de arriba.
do $$ begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'docs') then
    alter publication supabase_realtime add table public.docs;
  end if;
end $$;

-- Después de crear los usuarios (Authentication → Users → Add user), da permiso para marcar a tu usuario:
--   insert into public.editores (user_id) select id from auth.users where email = 'TU_EMAIL';
