-- Propuesta. NO aplicar en producción antes de pruebas, ni entregar credenciales antes del aislamiento.
-- El UUID debe pertenecer a una cuenta dedicada de revisión, nunca a un usuario de la familia.
-- La restricción se aplica tanto a la sesión web directa como a la sesión OAuth.
DO $$
DECLARE t text; reviewer constant text := 'CONFIGURAR_UUID_REVISOR';
BEGIN
 IF reviewer='CONFIGURAR_UUID_REVISOR' OR reviewer !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RAISE EXCEPTION 'Falta el UUID de la cuenta de revisión'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=reviewer::uuid) THEN RAISE EXCEPTION 'La cuenta de revisión no existe'; END IF;
 IF EXISTS(SELECT 1 FROM public.editores WHERE user_id=reviewer::uuid) THEN RAISE EXCEPTION 'La cuenta de revisión no puede ser editora'; END IF;
 FOREACH t IN ARRAY ARRAY['archivos','bienes','cargas','cierres','docs','editores','lecturas','lotes','mis_subastas','ms_archivos','ms_comentarios','pizarra_fases','pizarra_pasos','pizarra_personas','pizarras','subastas'] LOOP
  EXECUTE format('CREATE POLICY sema_reviewer_isolation ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (auth.uid() IS DISTINCT FROM %L::uuid) WITH CHECK (auth.uid() IS DISTINCT FROM %L::uuid)',t,reviewer,reviewer);
 END LOOP;
 EXECUTE format('CREATE POLICY sema_reviewer_perfil ON public.perfiles AS RESTRICTIVE FOR ALL TO authenticated USING (auth.uid() IS DISTINCT FROM %L::uuid OR user_id=auth.uid()) WITH CHECK (auth.uid() IS DISTINCT FROM %L::uuid)',reviewer,reviewer);
 EXECUTE format('CREATE POLICY sema_reviewer_no_storage ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated USING (auth.uid() IS DISTINCT FROM %L::uuid) WITH CHECK (auth.uid() IS DISTINCT FROM %L::uuid)',reviewer,reviewer);
END $$;
