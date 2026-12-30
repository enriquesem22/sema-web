-- Prueba quién puede cambiar el nombre de un archivo de Mis pujas en un Postgres local vacío (nunca en el proyecto):
-- entorno_local.sql, las migraciones en orden y
--   psql "$PG" -v ON_ERROR_STOP=1 -f supabase/pruebas/prueba_archivos.sql
-- Si algo no sale como debe, se para con error. No deja nada: termina en rollback.
begin;
create function pg_temp.igual(que text, a text, b text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception '%: % en vez de %', que, coalesce(a, 'nada'), coalesce(b, 'nada'); end if;
  raise notice 'ok   %', que;
end $$;
create function pg_temp.falla(que text, orden text, codigo text) returns void language plpgsql as $$
begin
  execute orden;
  raise exception '%: se ha podido', que using errcode = 'P0099';
exception when others then
  if sqlstate <> codigo then raise exception '%: error % (%) en vez de %', que, sqlstate, sqlerrm, codigo; end if;
  raise notice 'ok   %', que;
end $$;
create function pg_temp.cuenta(n int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.entra(n int) returns void language sql as $$ select set_config('request.jwt.claim.sub', pg_temp.cuenta(n)::text, true) $$;
create function pg_temp.filas(orden text) returns text language plpgsql as $$ declare n int; begin execute orden; get diagnostics n = row_count; return n::text; end $$;

-- 1 edita · 2 y 3 solo tienen cuenta
insert into auth.users (id, email) values (pg_temp.cuenta(1), 'ana@ejemplo.es'), (pg_temp.cuenta(2), 'bea@ejemplo.es'), (pg_temp.cuenta(3), 'carlos@ejemplo.es');
insert into public.editores values (pg_temp.cuenta(1));
insert into public.mis_subastas (id, sub) values ('SUB-JA-2026-1_0', 'SUB-JA-2026-1');
set local role authenticated;

select pg_temp.entra(2);
insert into public.ms_archivos (subasta_id, nombre, ruta, tam) values ('SUB-JA-2026-1_0', 'IMG_4821.pdf', 'SUB-JA-2026-1_0/a.pdf', 10);
select pg_temp.igual('quien lo subió le cambia el nombre', pg_temp.filas('update public.ms_archivos set nombre = ''Nota simple.pdf'''), '1');
select pg_temp.falla('no puede quedarse sin nombre', 'update public.ms_archivos set nombre = ''''', '23514');
select pg_temp.falla('la copia guardada no se toca', 'update public.ms_archivos set ruta = ''SUB-JA-2026-1_0/b.pdf''', '42501');
select pg_temp.falla('ni quién lo subió', format('update public.ms_archivos set autor = %L', pg_temp.cuenta(3)), '42501');

select pg_temp.entra(3);
select pg_temp.igual('los demás ven el nombre nuevo', (select nombre from public.ms_archivos), 'Nota simple.pdf');
select pg_temp.igual('pero no se lo cambian', pg_temp.filas('update public.ms_archivos set nombre = ''Otro.pdf'''), '0');

select pg_temp.entra(1);
select pg_temp.igual('quien edita también puede', pg_temp.filas('update public.ms_archivos set nombre = ''Nota simple del garaje.pdf'''), '1');
select pg_temp.igual('y sigue siendo de quien lo subió', (select autor::text from public.ms_archivos), pg_temp.cuenta(2)::text);

reset role; set local role anon;
select pg_temp.falla('sin sesión no se cambia nada', 'update public.ms_archivos set nombre = ''x''', '42501');
rollback;
