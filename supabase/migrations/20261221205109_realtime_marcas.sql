-- Realtime: avisa a las pantallas abiertas cuando cambian las marcas (tabla public.docs).
-- Los avisos respetan las reglas RLS de lectura: solo los reciben usuarios con sesión.
do $$ begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'docs') then
    alter publication supabase_realtime add table public.docs;
  end if;
end $$;
