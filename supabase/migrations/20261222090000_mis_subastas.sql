-- Pestaña «Mis subastas»: subastas a las que se va a pujar, con proforma, tablas, comentarios firmados y archivos.
--
-- Quién puede qué (lo impide Supabase, no solo la página):
--  * Leer todo: cualquier usuario con sesión.
--  * Añadir subastas, cambiar su estado, la proforma y las tablas: los de «editores».
--  * Comentar y subir archivos: cualquier usuario con sesión. El autor y la fecha los pone la base de datos (la web no
--    tiene permiso para escribir esas columnas), así que nadie puede firmar como otra persona.
--  * Editar o borrar un comentario: solo su autor. Borrar un archivo: quien lo subió o un editor.
--  * Una subasta no se borra desde la web: se archiva, y conserva sus comentarios y archivos.

-- Con qué nombre firma cada usuario. Sin clave ajena a auth.users: si se borra un usuario, sus comentarios siguen firmados.
create table public.perfiles (
  user_id uuid primary key default auth.uid(),
  nombre text not null check (nombre = btrim(nombre) and char_length(nombre) between 2 and 60)
);
create unique index perfiles_nombre_unico on public.perfiles (lower(nombre));

-- id: SUB_lote («0» si la subasta no tiene lotes), porque se puja por lote
create table public.mis_subastas (
  id text primary key check (id ~ '^SUB-[A-Z0-9-]+_[A-Za-z0-9-]+$'),
  sub text not null check (starts_with(id, sub || '_')),
  lote text,
  estado text not null default 'a_punto' check (estado in ('a_punto', 'pujando', 'ganada', 'perdida', 'archivada')),
  datos jsonb not null default '{}'::jsonb check (jsonb_typeof(datos) = 'object' and pg_column_size(datos) < 1000000),
  version integer not null default 0,
  creada timestamptz not null default now()
);

create table public.ms_comentarios (
  id uuid primary key default gen_random_uuid(),
  subasta_id text not null references public.mis_subastas (id),
  autor uuid not null default auth.uid() references public.perfiles (user_id),
  texto text not null check (char_length(btrim(texto)) between 1 and 10000),
  fijado boolean not null default false,
  creado timestamptz not null default now(),
  editado timestamptz
);
create index ms_comentarios_subasta on public.ms_comentarios (subasta_id, creado);

create table public.ms_archivos (
  id uuid primary key default gen_random_uuid(),
  subasta_id text not null references public.mis_subastas (id),
  autor uuid not null default auth.uid() references public.perfiles (user_id),
  nombre text not null check (char_length(nombre) between 1 and 255),
  ruta text not null unique check (starts_with(ruta, subasta_id || '/')),
  tam bigint not null check (tam >= 0),
  creado timestamptz not null default now()
);
create index ms_archivos_subasta on public.ms_archivos (subasta_id, creado);

create function public.ms_comentario_editado() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.editado := now();
  return new;
end $$;
create trigger ms_comentario_editado before update on public.ms_comentarios
  for each row when (old.texto is distinct from new.texto) execute function public.ms_comentario_editado();

-- Listado con el número de comentarios y archivos. security_invoker: respeta las reglas de quien consulta.
create view public.mis_subastas_lista with (security_invoker = true) as
  select s.*,
    (select count(*) from public.ms_comentarios c where c.subasta_id = s.id) as n_comentarios,
    (select count(*) from public.ms_archivos a where a.subasta_id = s.id) as n_archivos
  from public.mis_subastas s;

-- Permisos: solo las columnas que la web puede escribir
revoke all on public.perfiles, public.mis_subastas, public.ms_comentarios, public.ms_archivos, public.mis_subastas_lista
  from anon, authenticated;
grant select on public.perfiles, public.mis_subastas, public.ms_comentarios, public.ms_archivos, public.mis_subastas_lista to authenticated;
grant insert (nombre), update (nombre) on public.perfiles to authenticated;
grant insert (id, sub, lote, estado), update (estado, datos, version) on public.mis_subastas to authenticated;
grant insert (subasta_id, texto, fijado), update (texto, fijado), delete on public.ms_comentarios to authenticated;
grant insert (subasta_id, nombre, ruta, tam), delete on public.ms_archivos to authenticated;
grant select, insert, update, delete on public.perfiles, public.mis_subastas, public.ms_comentarios, public.ms_archivos to service_role;
grant select on public.mis_subastas_lista to service_role;

alter table public.perfiles enable row level security;
alter table public.mis_subastas enable row level security;
alter table public.ms_comentarios enable row level security;
alter table public.ms_archivos enable row level security;

create policy "perfiles: leer con sesion" on public.perfiles for select to authenticated using (true);
create policy "perfiles: crear el propio" on public.perfiles for insert to authenticated with check (user_id = auth.uid());
create policy "perfiles: cambiar el propio" on public.perfiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "mis_subastas: leer con sesion" on public.mis_subastas for select to authenticated using (true);
create policy "mis_subastas: crear editores" on public.mis_subastas for insert to authenticated
  with check (exists (select 1 from public.editores e where e.user_id = auth.uid()));
create policy "mis_subastas: cambiar editores" on public.mis_subastas for update to authenticated
  using (exists (select 1 from public.editores e where e.user_id = auth.uid()))
  with check (exists (select 1 from public.editores e where e.user_id = auth.uid()));

create policy "ms_comentarios: leer con sesion" on public.ms_comentarios for select to authenticated using (true);
create policy "ms_comentarios: crear" on public.ms_comentarios for insert to authenticated with check (autor = auth.uid());
create policy "ms_comentarios: cambiar los propios" on public.ms_comentarios for update to authenticated
  using (autor = auth.uid()) with check (autor = auth.uid());
create policy "ms_comentarios: borrar los propios" on public.ms_comentarios for delete to authenticated using (autor = auth.uid());

create policy "ms_archivos: leer con sesion" on public.ms_archivos for select to authenticated using (true);
create policy "ms_archivos: crear" on public.ms_archivos for insert to authenticated with check (autor = auth.uid());
create policy "ms_archivos: borrar propios o editores" on public.ms_archivos for delete to authenticated
  using (autor = auth.uid() or exists (select 1 from public.editores e where e.user_id = auth.uid()));

-- Archivos: almacenamiento privado aparte de «panel» (que nadie puede escribir desde la web). 50 MB por archivo.
insert into storage.buckets (id, name, public, file_size_limit) values ('mis-subastas', 'mis-subastas', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

create policy "mis-subastas: leer con sesion" on storage.objects for select to authenticated using (bucket_id = 'mis-subastas');
create policy "mis-subastas: subir a una subasta" on storage.objects for insert to authenticated
  with check (bucket_id = 'mis-subastas'
    and exists (select 1 from public.mis_subastas s where s.id = (storage.foldername(objects.name))[1]));
create policy "mis-subastas: borrar propios o editores" on storage.objects for delete to authenticated
  using (bucket_id = 'mis-subastas'
    and (owner_id = auth.uid()::text or exists (select 1 from public.editores e where e.user_id = auth.uid())));

-- Realtime: las pantallas abiertas se actualizan solas
alter publication supabase_realtime add table public.mis_subastas, public.ms_comentarios, public.ms_archivos;
