-- BORRADOR DE MIGRACIÓN, NO APLICAR hasta revisar y probar en entorno de ensayo.
-- No altera las políticas existentes de las sesiones web directas (client_id nulo).
-- Ejecutar primero 00-autorizar-usuarios.sql con el titular verificado.
-- Sustituir UNICAMENTE por el ID público del cliente registrado expresamente para ChatGPT.
-- En cada tabla: (1) impedir OAuth no autorizado, (2) bloquear toda escritura desde OAuth.
-- IMPORTANTE: aplicar en una transacción, verificar RLS y función lanzar-descarga antes de habilitar OAuth.
DO $$
DECLARE t text; scope text; row_filter text; condition_sql text; trusted_client constant text := 'CONFIGURAR_ID_DE_CLIENTE';
BEGIN
 IF trusted_client='CONFIGURAR_ID_DE_CLIENTE' OR trusted_client='' THEN RAISE EXCEPTION 'Falta el cliente OAuth registrado'; END IF;
 EXECUTE format('CREATE POLICY sema_mcp_solo_cliente_aprobado ON public.sema_mcp_autorizados AS RESTRICTIVE FOR SELECT TO authenticated USING ((auth.jwt()->>''client_id'') IS NULL OR (auth.jwt()->>''client_id'') = %L)', trusted_client);
 FOREACH t IN ARRAY ARRAY['archivos','bienes','cargas','cierres','docs','editores','lecturas','lotes','mis_subastas','ms_archivos','ms_comentarios','perfiles','pizarra_fases','pizarra_pasos','pizarra_personas','pizarras','subastas'] LOOP
  scope:=NULL; row_filter:='true';
  IF t=ANY(ARRAY['archivos','bienes','cierres','lecturas','lotes','subastas']) THEN scope:='catalogo';
  ELSIF t='mis_subastas' THEN scope:='inversiones';
  ELSIF t='docs' THEN scope:='inversiones'; row_filter:='path LIKE ''data/users/titular/sema/marcas/%'' AND (data->>''estado'') IN (''revision'',''descartada'')';
  ELSIF t='ms_comentarios' THEN scope:='comentarios';
  ELSIF t='pizarra_pasos' THEN scope:='tareas'; row_filter:='responsable = auth.uid()';
  END IF;
  IF t='perfiles' THEN
   condition_sql:='EXISTS (SELECT 1 FROM public.sema_mcp_autorizados a WHERE a.user_id=auth.uid() AND cardinality(a.permisos)>0) AND user_id=auth.uid()';
  ELSIF scope IS NULL THEN condition_sql:='false';
  ELSE condition_sql:=format('EXISTS (SELECT 1 FROM public.sema_mcp_autorizados a WHERE a.user_id=auth.uid() AND %L=ANY(a.permisos)) AND (%s)',scope,row_filter); END IF;
  EXECUTE format('CREATE POLICY sema_oauth_cliente_permitido ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING ((auth.jwt()->>''client_id'') IS NULL OR ((auth.jwt()->>''client_id'') = %L AND (%s)))',t,trusted_client,condition_sql);
  EXECUTE format('CREATE POLICY sema_oauth_no_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((auth.jwt()->>''client_id'') IS NULL)',t);
  EXECUTE format('CREATE POLICY sema_oauth_no_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING ((auth.jwt()->>''client_id'') IS NULL) WITH CHECK ((auth.jwt()->>''client_id'') IS NULL)',t);
  EXECUTE format('CREATE POLICY sema_oauth_no_delete ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING ((auth.jwt()->>''client_id'') IS NULL)',t);
 END LOOP;
END $$;
-- El MVP solo enumera documentos: no necesita acceso a archivos privados en Storage.
CREATE POLICY sema_oauth_no_storage ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated USING ((auth.jwt()->>'client_id') IS NULL) WITH CHECK ((auth.jwt()->>'client_id') IS NULL);
-- Los perfiles del resto de usuarios no son necesarios para consultar tareas propias.
CREATE POLICY sema_oauth_perfil_propio ON public.perfiles AS RESTRICTIVE FOR SELECT TO authenticated USING ((auth.jwt()->>'client_id') IS NULL OR user_id=auth.uid());
