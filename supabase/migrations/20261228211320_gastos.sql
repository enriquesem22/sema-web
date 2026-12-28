-- Gastos: lo que se va pagando de cada subasta (una nota simple, un abogado…) y quién lo ha pagado.
--
-- Quién puede qué (lo impide Supabase, no solo la página):
--  * Ver los gastos y apuntar uno: cualquier usuario con sesión, como los comentarios.
--  * Cambiar o borrar un gasto: quien lo apuntó o los de «editores».
--  * Quién lo apuntó y cuándo lo pone la base de datos.

-- lote y bien: de qué lote o inmueble es; sin ellos, de toda la subasta.
-- pagado_por: una cuenta de la web; pagado_por_texto: alguien sin cuenta. Siempre uno de los dos.
create table public.gastos (
  id uuid primary key default gen_random_uuid(),
  sub text not null check (sub ~ '^SUB-[A-Z0-9-]+$'),
  lote text check (char_length(lote) between 1 and 20),
  bien text check (char_length(bien) between 1 and 20),
  concepto text not null check (char_length(btrim(concepto)) between 1 and 120),
  importe numeric(11, 2) not null check (importe > 0),
  fecha date not null,
  pagado_por uuid references public.perfiles (user_id),
  pagado_por_texto text check (char_length(btrim(pagado_por_texto)) between 1 and 60),
  autor uuid not null default auth.uid() references public.perfiles (user_id),
  creado timestamptz not null default now(),
  check (num_nonnulls(pagado_por, pagado_por_texto) = 1)
);
create index gastos_sub on public.gastos (sub);
create index gastos_pagado_por on public.gastos (pagado_por);
create index gastos_autor on public.gastos (autor);

-- Permisos: solo las columnas que la web puede escribir
revoke all on public.gastos from anon, authenticated;
grant select, delete on public.gastos to authenticated;
grant insert (sub, lote, bien, concepto, importe, fecha, pagado_por, pagado_por_texto),
  update (lote, bien, concepto, importe, fecha, pagado_por, pagado_por_texto) on public.gastos to authenticated;
grant select, insert, update, delete on public.gastos to service_role;

alter table public.gastos enable row level security;

create policy "gastos: leer con sesion" on public.gastos for select to authenticated using (true);
create policy "gastos: apuntar con sesion" on public.gastos for insert to authenticated with check (autor = (select auth.uid()));
create policy "gastos: cambiar quien lo apunto o editores" on public.gastos for update to authenticated
  using (autor = (select auth.uid()) or (select privado.es_editor())) with check (autor = (select auth.uid()) or (select privado.es_editor()));
create policy "gastos: borrar quien lo apunto o editores" on public.gastos for delete to authenticated
  using (autor = (select auth.uid()) or (select privado.es_editor()));

-- Realtime: las pantallas abiertas se actualizan solas
alter publication supabase_realtime add table public.gastos;
