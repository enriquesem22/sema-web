-- Migración base: el esquema que ya estaba en el proyecto «Sema Deal Finder» el 21/12/2026
-- (se creó a mano con supabase/esquema.sql en el «SQL Editor»).
-- Se comprobó contra el proyecto (reglas, columnas y almacenamiento) y se marcó como ya aplicada con
-- `supabase migration repair --status applied`: no se vuelve a ejecutar en el proyecto.
-- No incluye public.rls_auto_enable, que crea la propia plataforma de Supabase.

-- Almacenamiento privado «panel»: solo lo leen usuarios con sesión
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

-- Acceso por la API solo para usuarios con sesión
revoke all on public.editores, public.docs from anon;
grant select on public.editores to authenticated;
grant select, insert, update, delete on public.docs to authenticated;
grant select, insert, update, delete on public.docs, public.editores to service_role;
