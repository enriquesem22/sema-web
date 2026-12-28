-- Prueba quién puede qué en los Gastos en un Postgres local vacío (nunca en el proyecto): entorno_local.sql, las migraciones en
-- orden y
--   psql "$PG" -v ON_ERROR_STOP=1 -f supabase/pruebas/prueba_gastos.sql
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
set local role authenticated;

select pg_temp.entra(2);
insert into public.gastos (sub, concepto, importe, fecha, pagado_por) values ('SUB-JA-2026-1', 'Nota simple', 12.34, '2026-06-01', pg_temp.cuenta(3));
select pg_temp.igual('quien no edita puede apuntar un gasto, y queda firmado', (select autor::text from public.gastos), pg_temp.cuenta(2)::text);
select pg_temp.falla('no puede firmarlo como otra persona', format('insert into public.gastos (sub, concepto, importe, fecha, pagado_por, autor) values (''SUB-JA-2026-1'', ''x'', 1, ''2026-06-01'', %L, %L)', pg_temp.cuenta(3), pg_temp.cuenta(3)), '42501');
select pg_temp.falla('hay que decir quién lo ha pagado', 'insert into public.gastos (sub, concepto, importe, fecha) values (''SUB-JA-2026-1'', ''x'', 1, ''2026-06-01'')', '23514');
select pg_temp.falla('y solo una persona', 'update public.gastos set pagado_por_texto = ''La gestoría''', '23514');
select pg_temp.falla('el importe tiene que ser mayor que cero', 'update public.gastos set importe = 0', '23514');
select pg_temp.falla('un gasto no se cambia de subasta', 'update public.gastos set sub = ''SUB-JA-2026-2''', '42501');

select pg_temp.entra(3);
select pg_temp.igual('los demás lo ven', (select count(*)::text from public.gastos), '1');
select pg_temp.igual('pero no lo cambian, aunque lo hayan pagado', pg_temp.filas('update public.gastos set importe = 99'), '0');
select pg_temp.igual('ni lo borran', pg_temp.filas('delete from public.gastos'), '0');

select pg_temp.entra(2);
select pg_temp.igual('quien lo apuntó lo cambia, y vale alguien sin cuenta', pg_temp.filas('update public.gastos set importe = 20, pagado_por = null, pagado_por_texto = ''La gestoría'''), '1');
select pg_temp.entra(1);
select pg_temp.igual('y quien edita también', pg_temp.filas(format('update public.gastos set pagado_por = %L, pagado_por_texto = null', pg_temp.cuenta(3))), '1');

reset role; set local role anon;
select pg_temp.falla('sin sesión no se lee nada', 'select 1 from public.gastos', '42501');
reset role;
delete from auth.users where id = pg_temp.cuenta(3);
select pg_temp.igual('al borrar la cuenta de quien pagó, su nombre se conserva', (select p.nombre from public.gastos g join public.perfiles p on p.user_id = g.pagado_por), 'carlos');
set local role authenticated; select pg_temp.entra(2);
select pg_temp.igual('quien lo apuntó lo puede borrar', pg_temp.filas('delete from public.gastos'), '1');
rollback;
