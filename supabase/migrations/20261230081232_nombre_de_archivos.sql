-- Mis pujas: cambiar el nombre de un archivo ya subido, para que diga lo que es (de «IMG_4821.pdf» a «Nota simple.pdf»).
--
-- Quién puede (lo impide Supabase, no solo la página): quien lo subió o los de «editores», los mismos que pueden borrarlo.
-- Solo el nombre: la copia guardada, quién lo subió y cuándo no se pueden tocar desde la web.
grant update (nombre) on public.ms_archivos to authenticated;

create policy "ms_archivos: cambiar el nombre propios o editores" on public.ms_archivos for update to authenticated
  using (autor = (select auth.uid()) or (select privado.es_editor())) with check (autor = (select auth.uid()) or (select privado.es_editor()));
