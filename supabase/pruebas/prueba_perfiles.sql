-- Prueba los nombres automáticos en un Postgres local vacío (nunca en el proyecto): entorno_local.sql, las migraciones en orden y
--   psql "$PG" -v ON_ERROR_STOP=1 -f supabase/pruebas/prueba_perfiles.sql
-- Si algo no sale como debe, se para con error. No deja nada: termina en rollback.
begin;
create function pg_temp.igual(que text, a text, b text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception '%: % en vez de %', que, coalesce(a, 'nada'), coalesce(b, 'nada'); end if;
  raise notice 'ok   %', que;
end $$;
create function pg_temp.cuenta(n int) returns uuid language sql as $$ select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.nombre(n int) returns text language sql as $$ select nombre from public.perfiles where user_id = pg_temp.cuenta(n) $$;

insert into auth.users (id, email) values (pg_temp.cuenta(1), 'ana.gil@ejemplo.es'), (pg_temp.cuenta(2), 'luis@ejemplo.es');
insert into auth.users (id, email) values (pg_temp.cuenta(3), 'luis@otro.es'), (pg_temp.cuenta(4), 'x@ejemplo.es');
insert into auth.users (id, email) values (pg_temp.cuenta(5), repeat('largo', 13) || '@ejemplo.es'), (pg_temp.cuenta(6), null);
select pg_temp.igual('una cuenta nueva sale con la primera parte de su correo', pg_temp.nombre(1), 'ana.gil');
select pg_temp.igual('si ya está cogida, con el correo entero', pg_temp.nombre(3), 'luis@otro.es');
select pg_temp.igual('una sola letra no vale: el correo entero', pg_temp.nombre(4), 'x@ejemplo.es');
select pg_temp.igual('sin correo que valga no hay nombre', concat(pg_temp.nombre(5), pg_temp.nombre(6)), '');
select pg_temp.igual('pero la cuenta se crea igual', (select count(*)::text from auth.users where id in (pg_temp.cuenta(5), pg_temp.cuenta(6))), '2');

update public.perfiles set nombre = '  Ana   Gil ' where user_id = pg_temp.cuenta(1);
select pg_temp.igual('el titular le pone nombre y se quitan los espacios de más', pg_temp.nombre(1), 'Ana Gil');
do $$ begin
  update public.perfiles set nombre = 'ana gil ' where user_id = pg_temp.cuenta(2);
  raise exception 'dos personas con el mismo nombre';
exception when unique_violation then raise notice 'ok   dos personas no pueden llamarse igual';
end $$;

insert into public.mis_subastas (id, sub) values ('SUB-JA-2026-1_0', 'SUB-JA-2026-1');
insert into public.ms_comentarios (subasta_id, autor, texto) values ('SUB-JA-2026-1_0', pg_temp.cuenta(1), 'Hola');
delete from auth.users where id in (pg_temp.cuenta(1), pg_temp.cuenta(2));
select pg_temp.igual('al borrar una cuenta desaparece su nombre', pg_temp.nombre(2), null);
select pg_temp.igual('salvo que haya firmado algo', pg_temp.nombre(1), 'Ana Gil');

-- Cada uno, solo el suyo
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003'; set local role authenticated;
update public.perfiles set nombre = 'Luis' where user_id = auth.uid();
with x as (update public.perfiles set nombre = 'Otro' where user_id <> auth.uid() returning 1) select count(*) as ajenos from x \gset
reset role;
select pg_temp.igual('cada persona cambia el suyo desde la web', pg_temp.nombre(3), 'Luis');
select pg_temp.igual('y ninguno más', :'ajenos', '0');

-- Aunque la tabla falle, se pueden crear y borrar cuentas
alter table public.perfiles rename to perfiles_rota;
insert into auth.users (id, email) values (pg_temp.cuenta(7), 'eva@ejemplo.es');
delete from auth.users where id = pg_temp.cuenta(4);
select pg_temp.igual('un fallo aquí no impide crear ni borrar cuentas',
  (select string_agg(right(id::text, 1), ',' order by id) from auth.users), '3,5,6,7');
rollback;
