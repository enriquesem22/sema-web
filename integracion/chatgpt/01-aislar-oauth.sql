-- BORRADOR DE MIGRACIÓN, NO APLICAR hasta revisar y probar en entorno de ensayo.
-- No altera las políticas existentes de las sesiones web directas (client_id nulo).
-- Ejecutar primero 00-autorizar-usuarios.sql con el titular verificado.
-- Sustituir UNICAMENTE por el ID público del cliente registrado expresamente para ChatGPT.
-- En cada tabla: distinguir sesión web de OAuth. Solo se habilitan tres acciones de escritura acotadas.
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
  IF t='ms_comentarios' THEN
   EXECUTE format('CREATE POLICY sema_oauth_no_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((auth.jwt()->>''client_id'') IS NULL OR ((auth.jwt()->>''client_id'')=%L AND autor=auth.uid() AND NOT fijado AND EXISTS (SELECT 1 FROM public.sema_mcp_autorizados a WHERE a.user_id=auth.uid() AND a.permisos @> ARRAY[''comentarios'',''crear_comentarios'']::text[])))',t,trusted_client);
  ELSE
   EXECUTE format('CREATE POLICY sema_oauth_no_insert ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((auth.jwt()->>''client_id'') IS NULL)',t);
  END IF;
  IF t='pizarra_pasos' THEN
   condition_sql:=format('((auth.jwt()->>''client_id'') IS NULL OR ((auth.jwt()->>''client_id'')=%L AND responsable=auth.uid() AND EXISTS (SELECT 1 FROM public.sema_mcp_autorizados a WHERE a.user_id=auth.uid() AND ''tareas''=ANY(a.permisos) AND a.permisos && ARRAY[''completar_tareas'',''anadir_notas'']::text[])))',trusted_client);
   EXECUTE format('CREATE POLICY sema_oauth_no_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)',t,condition_sql,condition_sql);
  ELSE
   EXECUTE format('CREATE POLICY sema_oauth_no_update ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING ((auth.jwt()->>''client_id'') IS NULL) WITH CHECK ((auth.jwt()->>''client_id'') IS NULL)',t);
  END IF;
  EXECUTE format('CREATE POLICY sema_oauth_no_delete ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING ((auth.jwt()->>''client_id'') IS NULL)',t);
 END LOOP;
END $$;
-- El MVP solo enumera documentos: no necesita acceso a archivos privados en Storage.
CREATE POLICY sema_oauth_no_storage ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated USING ((auth.jwt()->>'client_id') IS NULL) WITH CHECK ((auth.jwt()->>'client_id') IS NULL);
-- Los perfiles del resto de usuarios no son necesarios para consultar tareas propias.
CREATE POLICY sema_oauth_perfil_propio ON public.perfiles AS RESTRICTIVE FOR SELECT TO authenticated USING ((auth.jwt()->>'client_id') IS NULL OR user_id=auth.uid());

-- Guardas de columna: incluso un token OAuth usado directamente en Data API
-- solo puede efectuar las mismas operaciones aprobadas. Nunca se eleva el rol.
CREATE FUNCTION privado.sema_mcp_tiene_permiso(p_permiso text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT (auth.jwt()->>'client_id') IS NOT NULL AND EXISTS (
  SELECT 1 FROM public.sema_mcp_autorizados a WHERE a.user_id=auth.uid() AND p_permiso=ANY(a.permisos)
 ) AND EXISTS(SELECT 1 FROM public.perfiles p WHERE p.user_id=auth.uid())
$$;
REVOKE ALL ON FUNCTION privado.sema_mcp_tiene_permiso(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION privado.sema_mcp_tiene_permiso(text) TO authenticated;

CREATE FUNCTION privado.sema_mcp_guardar_paso()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF (auth.jwt()->>'client_id') IS NULL THEN RETURN NEW; END IF;
 IF OLD.responsable IS DISTINCT FROM auth.uid() OR NEW.responsable IS DISTINCT FROM auth.uid()
  OR (to_jsonb(NEW)-'estado'-'nota') IS DISTINCT FROM (to_jsonb(OLD)-'estado'-'nota')
  OR NOT privado.sema_mcp_tiene_permiso('tareas') THEN
  RAISE EXCEPTION 'Solo se admiten notas y completar tareas propias' USING ERRCODE='42501';
 END IF;
 IF NEW.estado IS DISTINCT FROM OLD.estado AND (NEW.estado<>'hecho' OR NOT privado.sema_mcp_tiene_permiso('completar_tareas')) THEN
  RAISE EXCEPTION 'Solo se admite marcar como hecho con permiso' USING ERRCODE='42501';
 END IF;
 IF NEW.nota IS DISTINCT FROM OLD.nota THEN
  IF NOT privado.sema_mcp_tiene_permiso('anadir_notas') OR
   NOT starts_with(NEW.nota, CASE WHEN OLD.nota='' THEN '' ELSE OLD.nota||chr(10)||chr(10) END) OR
   char_length(btrim(substr(NEW.nota, char_length(OLD.nota)+CASE WHEN OLD.nota='' THEN 1 ELSE 3 END))) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'Solo se admiten notas añadidas, sin sustituir el texto anterior' USING ERRCODE='42501';
  END IF;
 END IF;
 RETURN NEW;
END $$;
-- Debe ordenarse antes del disparador existente que calcula movido/hecho_en/hecho_por.
CREATE TRIGGER a_sema_mcp_guardar_paso BEFORE UPDATE ON public.pizarra_pasos
 FOR EACH ROW EXECUTE FUNCTION privado.sema_mcp_guardar_paso();
REVOKE ALL ON FUNCTION privado.sema_mcp_guardar_paso() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION privado.sema_mcp_guardar_comentario()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF (auth.jwt()->>'client_id') IS NULL THEN RETURN NEW; END IF;
 IF NOT privado.sema_mcp_tiene_permiso('crear_comentarios') OR NEW.autor IS DISTINCT FROM auth.uid()
  OR NEW.fijado OR char_length(btrim(NEW.texto)) NOT BETWEEN 1 AND 4000 THEN
  RAISE EXCEPTION 'Solo comentarios nuevos del usuario conectado' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER a_sema_mcp_guardar_comentario BEFORE INSERT ON public.ms_comentarios
 FOR EACH ROW EXECUTE FUNCTION privado.sema_mcp_guardar_comentario();
REVOKE ALL ON FUNCTION privado.sema_mcp_guardar_comentario() FROM PUBLIC, anon, authenticated;

-- Ninguna operación OAuth puede modificar varias filas en una sola sentencia.
CREATE FUNCTION privado.sema_mcp_una_fila()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF (auth.jwt()->>'client_id') IS NOT NULL AND (SELECT count(*) FROM sema_nuevas)>1 THEN
  RAISE EXCEPTION 'Una sola fila por acción' USING ERRCODE='42501';
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER sema_mcp_comentario_una_fila AFTER INSERT ON public.ms_comentarios
 REFERENCING NEW TABLE AS sema_nuevas FOR EACH STATEMENT EXECUTE FUNCTION privado.sema_mcp_una_fila();
CREATE TRIGGER sema_mcp_paso_una_fila AFTER UPDATE ON public.pizarra_pasos
 REFERENCING NEW TABLE AS sema_nuevas FOR EACH STATEMENT EXECUTE FUNCTION privado.sema_mcp_una_fila();
REVOKE ALL ON FUNCTION privado.sema_mcp_una_fila() FROM PUBLIC, anon, authenticated;

-- RPC invoker: usa exclusivamente el JWT del usuario y las políticas originales + restrictivas.
CREATE FUNCTION public.sema_mcp_crear_comentario(p_subasta text,p_texto text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE nuevo uuid;
BEGIN
 IF NOT privado.sema_mcp_tiene_permiso('crear_comentarios') OR p_subasta IS NULL OR p_subasta !~ '^SUB-[A-Z0-9-]+_[A-Za-z0-9-]+$' OR
  p_texto IS NULL OR char_length(btrim(p_texto)) NOT BETWEEN 1 AND 4000 THEN
  RAISE EXCEPTION 'Permiso o argumento inválido' USING ERRCODE='42501';
 END IF;
 INSERT INTO public.ms_comentarios(subasta_id,texto) VALUES (p_subasta,btrim(p_texto)) RETURNING id INTO nuevo;
 RETURN jsonb_build_object('id',nuevo,'subasta_id',p_subasta,'guardado',true);
END $$;

CREATE FUNCTION public.sema_mcp_completar_tarea(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE completada uuid;
BEGIN
 IF NOT privado.sema_mcp_tiene_permiso('completar_tareas') OR p_id IS NULL THEN
  RAISE EXCEPTION 'Permiso o argumento inválido' USING ERRCODE='42501';
 END IF;
 UPDATE public.pizarra_pasos SET estado='hecho' WHERE id=p_id AND responsable=auth.uid() RETURNING id INTO completada;
 IF completada IS NULL THEN RAISE EXCEPTION 'No se encontró una tarea propia autorizada' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('id',completada,'estado','hecho','guardado',true);
END $$;

CREATE FUNCTION public.sema_mcp_anadir_nota(p_id uuid,p_nota text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE nueva text;
BEGIN
 IF NOT privado.sema_mcp_tiene_permiso('anadir_notas') OR p_id IS NULL OR p_nota IS NULL OR char_length(btrim(p_nota)) NOT BETWEEN 1 AND 2000 THEN
  RAISE EXCEPTION 'Permiso o argumento inválido' USING ERRCODE='42501';
 END IF;
 UPDATE public.pizarra_pasos SET nota=CASE WHEN nota='' THEN btrim(p_nota) ELSE nota||chr(10)||chr(10)||btrim(p_nota) END
 WHERE id=p_id AND responsable=auth.uid() RETURNING nota INTO nueva;
 IF nueva IS NULL THEN RAISE EXCEPTION 'No se encontró una tarea propia autorizada' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('id',p_id,'nota',nueva,'guardado',true);
END $$;
REVOKE ALL ON FUNCTION public.sema_mcp_crear_comentario(text,text),public.sema_mcp_completar_tarea(uuid),public.sema_mcp_anadir_nota(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sema_mcp_crear_comentario(text,text),public.sema_mcp_completar_tarea(uuid),public.sema_mcp_anadir_nota(uuid,text) TO authenticated;
