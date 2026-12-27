-- Los nombres del equipo se ponen en Supabase y salen solos en la web.
--
--  * Al crear una cuenta (Authentication → Users) nace su fila en «perfiles», sin esperar a que esa persona entre. Hasta que el
--    titular le ponga nombre (Table Editor → perfiles) lleva la primera parte de su correo.
--  * Al borrar la cuenta se va su fila, salvo que haya firmado comentarios o archivos: esos conservan su nombre.
--  * Los espacios de más al escribir un nombre (el teclado del móvil deja uno al final) se quitan en vez de dar error.
-- Cada persona puede seguir cambiando el suyo desde la web.

create function public.perfil_de_cuenta() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    -- Si ya hay alguien con esa primera parte del correo, el correo entero
    insert into public.perfiles (user_id, nombre)
      select new.id, c.nombre
      from unnest(array[split_part(new.email, '@', 1), new.email]) with ordinality as c (nombre, orden)
      where char_length(c.nombre) between 2 and 60
        and not exists (select 1 from public.perfiles p where lower(p.nombre) = lower(c.nombre))
      order by c.orden limit 1
    on conflict do nothing;
  else
    delete from public.perfiles p where p.user_id = old.id
      and not exists (select 1 from public.ms_comentarios c where c.autor = old.id)
      and not exists (select 1 from public.ms_archivos a where a.autor = old.id);
  end if;
  return null;
exception when others then
  -- Un fallo aquí no puede impedir crear ni borrar una cuenta
  raise warning 'perfil_de_cuenta (%): %', tg_op, sqlerrm;
  return null;
end $$;
revoke execute on function public.perfil_de_cuenta() from public, anon, authenticated;

create trigger sema_perfil_al_crear after insert on auth.users
  for each row execute function public.perfil_de_cuenta();
create trigger sema_perfil_al_borrar after delete on auth.users
  for each row execute function public.perfil_de_cuenta();

create function public.perfil_nombre_limpio() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.nombre := btrim(regexp_replace(new.nombre, '\s+', ' ', 'g'));
  return new;
end $$;
create trigger perfiles_nombre_limpio before insert or update of nombre on public.perfiles
  for each row execute function public.perfil_nombre_limpio();

-- Las cuentas que ya existían y no tenían nombre, igual que las nuevas
insert into public.perfiles (user_id, nombre)
  select u.id, case when row_number() over (partition by lower(split_part(u.email, '@', 1)) order by u.created_at) = 1
                     and char_length(split_part(u.email, '@', 1)) >= 2
                     and not exists (select 1 from public.perfiles p where lower(p.nombre) = lower(split_part(u.email, '@', 1)))
                    then split_part(u.email, '@', 1) else u.email end
  from auth.users u
  where char_length(u.email) between 3 and 60 and not exists (select 1 from public.perfiles p where p.user_id = u.id)
on conflict do nothing;
