-- Prueba quién puede qué en la Pizarra en un Postgres local vacío (nunca en el proyecto): entorno_local.sql, las migraciones en
-- orden y
--   psql "$PG" -v ON_ERROR_STOP=1 -f supabase/pruebas/prueba_pizarra.sql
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

-- 1 edita · 2 tendrá un paso · 3 solo mira · 4 tiene cuenta, pero nadie le ha enseñado la pizarra
insert into auth.users (id, email) values (pg_temp.cuenta(1), 'ana@ejemplo.es'), (pg_temp.cuenta(2), 'bea@ejemplo.es'), (pg_temp.cuenta(3), 'carlos@ejemplo.es'), (pg_temp.cuenta(4), 'dario@ejemplo.es');
insert into public.editores values (pg_temp.cuenta(1));
set local role authenticated;

select pg_temp.entra(1);
insert into public.pizarras (titulo) values ('Vender el local');
create temp table t as select id as p, null::uuid as f1, null::uuid as f2, null::uuid as f3, null::uuid as a, null::uuid as b from public.pizarras;
with x as (insert into public.pizarra_fases (pizarra_id, titulo) select p, 'Preparar' from t returning id) update t set f1 = x.id from x;
with x as (insert into public.pizarra_fases (pizarra_id, titulo, orden, tras) select p, 'Vender', 1, array[f1] from t returning id) update t set f2 = x.id from x;
with x as (insert into public.pizarra_fases (pizarra_id, titulo, orden, tras) select p, 'Reinvertir', 2, array[f2] from t returning id) update t set f3 = x.id from x;
with x as (insert into public.pizarra_pasos (pizarra_id, fase_id, titulo) select p, f1, 'Fotos' from t returning id) update t set a = x.id from x;
with x as (insert into public.pizarra_pasos (pizarra_id, fase_id, titulo, orden, responsable) select p, f1, 'Anuncio', 1, pg_temp.cuenta(2) from t returning id) update t set b = x.id from x;
insert into public.pizarra_personas select p, pg_temp.cuenta(3) from t;
select pg_temp.igual('quien recibe un paso ve la pizarra', (select count(*)::text from public.pizarra_personas where user_id = pg_temp.cuenta(2)), '1');
select pg_temp.falla('un paso no puede ser de una cuenta y de alguien sin cuenta', format('update public.pizarra_pasos set responsable_texto = ''Notaría'' where id = %L', (select b from t)), '23514');
select pg_temp.falla('la web no puede poner cuándo se movió un paso', 'update public.pizarra_pasos set movido = now()', '42501');
select pg_temp.falla('ni borrar una pizarra', 'delete from public.pizarras', '42501');

select pg_temp.entra(4);
select pg_temp.igual('quien no está en la pizarra no ve nada', (select (select count(*) from public.pizarras) || '-' || (select count(*) from public.pizarra_personas) || '-' || (select count(*) from public.pizarra_fases) || '-' || (select count(*) from public.pizarra_pasos)), '0-0-0-0');
select pg_temp.falla('ni puede añadirse', format('insert into public.pizarra_personas values (%L, %L)', (select p from t), pg_temp.cuenta(4)), '42501');

select pg_temp.entra(3);
select pg_temp.igual('quien solo mira la ve entera', (select (select count(*) from public.pizarras) || '-' || (select count(*) from public.pizarra_personas) || '-' || (select count(*) from public.pizarra_fases) || '-' || (select count(*) from public.pizarra_pasos)), '1-2-3-2');
select pg_temp.igual('pero no marca pasos de otros', pg_temp.filas('update public.pizarra_pasos set estado = ''hecho'''), '0');
select pg_temp.igual('ni cambia fases', pg_temp.filas('update public.pizarra_fases set titulo = ''x'''), '0');
select pg_temp.igual('ni borra pasos', pg_temp.filas('delete from public.pizarra_pasos'), '0');
select pg_temp.falla('ni crea pizarras', 'insert into public.pizarras (titulo) values (''x'')', '42501');

select pg_temp.entra(2);
select pg_temp.igual('quien tiene un paso marca el suyo y solo el suyo', pg_temp.filas('update public.pizarra_pasos set estado = ''hecho'', nota = ''Publicado'''), '1');
select pg_temp.igual('y queda firmado', (select hecho_por || ' ' || (hecho_en is not null) from public.pizarra_pasos where id = (select b from t)), pg_temp.cuenta(2) || ' true');
select pg_temp.falla('no puede cambiarle la fecha', 'update public.pizarra_pasos set fecha = ''2030-01-01''', '42501');
select pg_temp.falla('ni pasárselo a otra persona', format('update public.pizarra_pasos set responsable = %L', pg_temp.cuenta(3)), '42501');

select pg_temp.entra(1);
update public.pizarra_pasos set estado = 'en_marcha' where id = (select b from t);
select pg_temp.igual('al reabrirlo se quita la firma', (select concat(hecho_por, hecho_en) from public.pizarra_pasos where id = (select b from t)), '');
delete from public.pizarra_fases where id = (select f2 from t);
select pg_temp.igual('al quitar la fase de en medio, la siguiente espera a la primera', (select tras::text from public.pizarra_fases where id = (select f3 from t)), (select array[f1]::text from t));
delete from public.pizarra_fases where id = (select f1 from t);
select pg_temp.igual('una fase se lleva sus pasos', (select count(*)::text from public.pizarra_pasos), '0');
select pg_temp.igual('y la que la esperaba pasa a ser la primera', (select tras::text from public.pizarra_fases), '{}');

reset role; set local role anon;
select pg_temp.falla('sin sesión no se lee nada', 'select 1 from public.pizarras', '42501');
reset role;
-- movido solo cambia cuando el paso avanza, no al ordenar la lista
insert into public.pizarra_pasos (pizarra_id, fase_id, titulo, responsable, movido) select p, f3, 'Visita', pg_temp.cuenta(2), '2020-01-01' from t;
update public.pizarra_pasos set orden = 5, titulo = 'Visitas';
select pg_temp.igual('ordenar o cambiar el título no cuenta como avance', (select movido::date::text from public.pizarra_pasos), '2020-01-01');
update public.pizarra_pasos set estado = 'esperando';
select pg_temp.igual('cambiar cómo va, sí', (select (movido = now())::text from public.pizarra_pasos), 'true');
delete from auth.users where id = pg_temp.cuenta(2);
select pg_temp.igual('al borrar una cuenta, su paso se queda sin asignar', (select count(*)::text from public.pizarra_pasos where responsable is null), '1');
rollback;
