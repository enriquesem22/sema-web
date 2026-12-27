-- Página «Pizarra»: planes de acción por fases, con quién hace cada paso, para cuándo y cómo va.
--
-- Quién puede qué (lo impide Supabase, no solo la página):
--  * Ver una pizarra: los de «editores» y las personas añadidas a ella (pizarra_personas). Nadie más, aunque tenga cuenta:
--    al contrario que las subastas, una pizarra puede llevar asuntos que no son para todo el equipo.
--  * Crear y cambiar pizarras, fases y pasos, y decidir quién las ve: «editores».
--  * Marcar cómo va un paso y escribir su nota: también la persona que lo tiene asignado. Nada más de ese paso.
--  * Cuándo se movió un paso por última vez, y cuándo y quién lo dio por hecho, lo pone la base de datos.
--  * Una pizarra no se borra desde la web: se archiva.

create table public.pizarras (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(btrim(titulo)) between 1 and 120),
  objetivo text not null default '' check (char_length(objetivo) <= 2000),
  archivada boolean not null default false,
  creada timestamptz not null default now()
);

create table public.pizarra_personas (
  pizarra_id uuid not null references public.pizarras (id) on delete cascade,
  user_id uuid not null references public.perfiles (user_id) on delete cascade,
  primary key (pizarra_id, user_id)
);
create index pizarra_personas_user on public.pizarra_personas (user_id);

-- tras: fases de la misma pizarra que tienen que acabar antes de que empiece esta. Vacío: empieza desde el principio.
-- precios: plan de precios de una venta { entrada, desde, cada, baja, unidad, minimo, aplicadas }. Lo calcula la página.
create table public.pizarra_fases (
  id uuid primary key default gen_random_uuid(),
  pizarra_id uuid not null references public.pizarras (id) on delete cascade,
  titulo text not null check (char_length(btrim(titulo)) between 1 and 120),
  orden integer not null default 0,
  tras uuid[] not null default '{}' check (not id = any (tras)),
  precios jsonb check (jsonb_typeof(precios) = 'object' and pg_column_size(precios) < 4000),
  creada timestamptz not null default now(),
  unique (id, pizarra_id)
);
create index pizarra_fases_pizarra on public.pizarra_fases (pizarra_id, orden);

-- responsable: una cuenta de la web; responsable_texto: alguien sin cuenta (un notario, un fotógrafo). Uno u otro, o ninguno.
create table public.pizarra_pasos (
  id uuid primary key default gen_random_uuid(),
  pizarra_id uuid not null,
  fase_id uuid not null,
  titulo text not null check (char_length(btrim(titulo)) between 1 and 200),
  nota text not null default '' check (char_length(nota) <= 5000),
  orden integer not null default 0,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'en_marcha', 'esperando', 'hecho')),
  responsable uuid references public.perfiles (user_id) on delete set null,
  responsable_texto text check (char_length(btrim(responsable_texto)) between 1 and 60),
  fecha date,
  movido timestamptz not null default now(),
  hecho_en timestamptz,
  hecho_por uuid references public.perfiles (user_id) on delete set null,
  creado timestamptz not null default now(),
  check (responsable is null or responsable_texto is null),
  foreign key (fase_id, pizarra_id) references public.pizarra_fases (id, pizarra_id) on delete cascade
);
create index pizarra_pasos_fase on public.pizarra_pasos (fase_id, pizarra_id, orden);
create index pizarra_pasos_pizarra on public.pizarra_pasos (pizarra_id);
create index pizarra_pasos_responsable on public.pizarra_pasos (responsable);
create index pizarra_pasos_hecho_por on public.pizarra_pasos (hecho_por);

-- Las reglas de abajo miran «editores» y «pizarra_personas», que tienen las suyas. Van en un esquema que la API no publica.
create schema if not exists privado;
revoke all on schema privado from public;
grant usage on schema privado to authenticated, service_role;
create function privado.es_editor() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.editores e where e.user_id = (select auth.uid()))
$$;
create function privado.ve_pizarra(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select privado.es_editor()
    or exists (select 1 from public.pizarra_personas x where x.pizarra_id = p and x.user_id = (select auth.uid()))
$$;
revoke execute on function privado.es_editor(), privado.ve_pizarra(uuid) from public, anon;
grant execute on function privado.es_editor(), privado.ve_pizarra(uuid) to authenticated, service_role;

create function public.pizarra_paso_al_guardar() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if current_user = 'authenticated' and not privado.es_editor()
       and (new.titulo, new.fase_id, new.orden, new.responsable, new.responsable_texto, new.fecha)
         is distinct from (old.titulo, old.fase_id, old.orden, old.responsable, old.responsable_texto, old.fecha) then
      raise exception 'De tus pasos solo puedes cambiar cómo van y la nota' using errcode = '42501';
    end if;
    if (new.estado, new.nota, new.responsable, new.responsable_texto, new.fecha)
       is distinct from (old.estado, old.nota, old.responsable, old.responsable_texto, old.fecha) then
      new.movido := now();
    end if;
  end if;
  if new.estado <> 'hecho' then
    new.hecho_en := null; new.hecho_por := null;
  elsif tg_op = 'INSERT' or old.estado <> 'hecho' then
    new.hecho_en := now();
    new.hecho_por := (select p.user_id from public.perfiles p where p.user_id = auth.uid());
  end if;
  return new;
end $$;
create trigger pizarra_paso_al_guardar before insert or update on public.pizarra_pasos
  for each row execute function public.pizarra_paso_al_guardar();

-- Quien tiene un paso ve su pizarra: si no, no podría marcarlo. La página lo avisa antes de asignarlo.
create function public.pizarra_paso_comparte() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.pizarra_personas (pizarra_id, user_id) values (new.pizarra_id, new.responsable) on conflict do nothing;
  return null;
end $$;
create trigger pizarra_paso_comparte_nuevo after insert on public.pizarra_pasos
  for each row when (new.responsable is not null) execute function public.pizarra_paso_comparte();
create trigger pizarra_paso_comparte_cambio after update on public.pizarra_pasos
  for each row when (new.responsable is not null and new.responsable is distinct from old.responsable)
  execute function public.pizarra_paso_comparte();

-- Al quitar una fase de en medio, las que la esperaban pasan a esperar a las de antes
create function public.pizarra_fase_al_borrar() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.pizarra_fases f
    set tras = array(select distinct x from unnest(array_remove(f.tras, old.id) || old.tras) x where x <> f.id)
    where f.pizarra_id = old.pizarra_id and old.id = any (f.tras);
  return null;
end $$;
create trigger pizarra_fase_al_borrar after delete on public.pizarra_fases
  for each row execute function public.pizarra_fase_al_borrar();
revoke execute on function public.pizarra_paso_al_guardar(), public.pizarra_paso_comparte(), public.pizarra_fase_al_borrar()
  from public, anon, authenticated;

-- Permisos: solo las columnas que la web puede escribir
revoke all on public.pizarras, public.pizarra_personas, public.pizarra_fases, public.pizarra_pasos from anon, authenticated;
grant select on public.pizarras, public.pizarra_personas, public.pizarra_fases, public.pizarra_pasos to authenticated;
grant insert (titulo, objetivo), update (titulo, objetivo, archivada) on public.pizarras to authenticated;
grant insert (pizarra_id, user_id), delete on public.pizarra_personas to authenticated;
grant insert (pizarra_id, titulo, orden, tras), update (titulo, orden, tras, precios), delete on public.pizarra_fases to authenticated;
grant insert (pizarra_id, fase_id, titulo, nota, orden, estado, responsable, responsable_texto, fecha),
  update (fase_id, titulo, nota, orden, estado, responsable, responsable_texto, fecha), delete on public.pizarra_pasos to authenticated;
grant select, insert, update, delete on public.pizarras, public.pizarra_personas, public.pizarra_fases, public.pizarra_pasos to service_role;

alter table public.pizarras enable row level security;
alter table public.pizarra_personas enable row level security;
alter table public.pizarra_fases enable row level security;
alter table public.pizarra_pasos enable row level security;

create policy "pizarras: ver las suyas" on public.pizarras for select to authenticated using ((select privado.es_editor()) or privado.ve_pizarra(id));
create policy "pizarras: crear editores" on public.pizarras for insert to authenticated with check ((select privado.es_editor()));
create policy "pizarras: cambiar editores" on public.pizarras for update to authenticated
  using ((select privado.es_editor())) with check ((select privado.es_editor()));

create policy "pizarra_personas: ver las de sus pizarras" on public.pizarra_personas for select to authenticated using (privado.ve_pizarra(pizarra_id));
create policy "pizarra_personas: crear editores" on public.pizarra_personas for insert to authenticated with check ((select privado.es_editor()));
create policy "pizarra_personas: borrar editores" on public.pizarra_personas for delete to authenticated using ((select privado.es_editor()));

create policy "pizarra_fases: ver las de sus pizarras" on public.pizarra_fases for select to authenticated using (privado.ve_pizarra(pizarra_id));
create policy "pizarra_fases: crear editores" on public.pizarra_fases for insert to authenticated with check ((select privado.es_editor()));
create policy "pizarra_fases: cambiar editores" on public.pizarra_fases for update to authenticated
  using ((select privado.es_editor())) with check ((select privado.es_editor()));
create policy "pizarra_fases: borrar editores" on public.pizarra_fases for delete to authenticated using ((select privado.es_editor()));

create policy "pizarra_pasos: ver los de sus pizarras" on public.pizarra_pasos for select to authenticated using (privado.ve_pizarra(pizarra_id));
create policy "pizarra_pasos: crear editores" on public.pizarra_pasos for insert to authenticated with check ((select privado.es_editor()));
create policy "pizarra_pasos: cambiar editores y responsable" on public.pizarra_pasos for update to authenticated
  using ((select privado.es_editor()) or (responsable = (select auth.uid()) and privado.ve_pizarra(pizarra_id)))
  with check ((select privado.es_editor()) or (responsable = (select auth.uid()) and privado.ve_pizarra(pizarra_id)));
create policy "pizarra_pasos: borrar editores" on public.pizarra_pasos for delete to authenticated using ((select privado.es_editor()));

-- Realtime: las pantallas abiertas se actualizan solas
alter publication supabase_realtime add table public.pizarras, public.pizarra_personas, public.pizarra_fases, public.pizarra_pasos;
