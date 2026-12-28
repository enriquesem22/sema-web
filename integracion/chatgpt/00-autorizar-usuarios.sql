-- Borrador: lista vacía por defecto. Aplicar primero en el entorno de pruebas.
-- Sustituir solo después de comprobar el UUID de la cuenta del titular en auth.users.
-- No depende de pertenecer al equipo ni concede permisos a otros editores.
DO $$
DECLARE owner_id constant text := 'CONFIGURAR_UUID_ADMIN';
BEGIN
 IF owner_id='CONFIGURAR_UUID_ADMIN' OR owner_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RAISE EXCEPTION 'Verifica y configura el UUID del titular'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=owner_id::uuid) THEN RAISE EXCEPTION 'El titular no existe en el proyecto'; END IF;
 EXECUTE format($f$CREATE FUNCTION public.sema_mcp_es_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $body$ SELECT auth.uid() = %L::uuid AND (auth.jwt()->>'client_id') IS NULL $body$ $f$,owner_id);
END $$;
REVOKE ALL ON FUNCTION public.sema_mcp_es_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sema_mcp_es_admin() TO authenticated;
-- Las categorías se aplican tanto en las herramientas MCP como en las políticas de las tablas.
CREATE TABLE public.sema_mcp_autorizados (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 permisos text[] NOT NULL CHECK (cardinality(permisos)>0 AND cardinality(permisos)<=7 AND array_position(permisos,NULL) IS NULL AND permisos <@ ARRAY['catalogo','inversiones','comentarios','tareas','crear_comentarios','completar_tareas','anadir_notas']::text[] AND (NOT ('crear_comentarios'=ANY(permisos)) OR 'comentarios'=ANY(permisos)) AND (NOT (permisos && ARRAY['completar_tareas','anadir_notas']::text[]) OR 'tareas'=ANY(permisos))),
 autorizado_por uuid NOT NULL REFERENCES auth.users(id) DEFAULT auth.uid(),
 autorizado_en timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.sema_mcp_autorizados ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.sema_mcp_autorizados FROM PUBLIC, anon, authenticated;
GRANT SELECT (user_id, autorizado_en, permisos) ON TABLE public.sema_mcp_autorizados TO authenticated;
GRANT DELETE ON TABLE public.sema_mcp_autorizados TO authenticated;
GRANT INSERT (user_id, permisos) ON TABLE public.sema_mcp_autorizados TO authenticated;
GRANT UPDATE (permisos) ON TABLE public.sema_mcp_autorizados TO authenticated;
CREATE POLICY sema_mcp_autorizados_leer ON public.sema_mcp_autorizados FOR SELECT TO authenticated
 USING (user_id=auth.uid() OR (SELECT public.sema_mcp_es_admin()));
CREATE POLICY sema_mcp_autorizados_dar ON public.sema_mcp_autorizados FOR INSERT TO authenticated
 WITH CHECK ((SELECT public.sema_mcp_es_admin()) AND autorizado_por=auth.uid());
CREATE POLICY sema_mcp_autorizados_modificar ON public.sema_mcp_autorizados FOR UPDATE TO authenticated
 USING ((SELECT public.sema_mcp_es_admin())) WITH CHECK ((SELECT public.sema_mcp_es_admin()));
CREATE POLICY sema_mcp_autorizados_quitar ON public.sema_mcp_autorizados FOR DELETE TO authenticated
 USING ((SELECT public.sema_mcp_es_admin()));
-- Una solicitud por persona: inicialmente pendiente, no existe acceso hasta la decisión del titular.
CREATE TABLE public.sema_mcp_solicitudes (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','aprobada','rechazada','revocada')),
 solicitada_en timestamptz NOT NULL DEFAULT now(),
 decidida_en timestamptz,
 decidida_por uuid REFERENCES auth.users(id)
);
ALTER TABLE public.sema_mcp_solicitudes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.sema_mcp_solicitudes FROM PUBLIC, anon, authenticated;
GRANT SELECT (user_id, estado, solicitada_en, decidida_en) ON TABLE public.sema_mcp_solicitudes TO authenticated;
GRANT INSERT (user_id) ON TABLE public.sema_mcp_solicitudes TO authenticated;
GRANT UPDATE (estado,decidida_en,decidida_por) ON TABLE public.sema_mcp_solicitudes TO authenticated;
CREATE POLICY sema_mcp_solicitudes_leer ON public.sema_mcp_solicitudes FOR SELECT TO authenticated
 USING ((auth.jwt()->>'client_id') IS NULL AND (user_id=auth.uid() OR (SELECT public.sema_mcp_es_admin())));
CREATE POLICY sema_mcp_solicitudes_pedir ON public.sema_mcp_solicitudes FOR INSERT TO authenticated
 WITH CHECK ((auth.jwt()->>'client_id') IS NULL AND user_id=auth.uid() AND estado='pendiente' AND decidida_en IS NULL AND decidida_por IS NULL AND EXISTS (SELECT 1 FROM public.perfiles WHERE user_id=auth.uid()));
CREATE POLICY sema_mcp_solicitudes_decidir ON public.sema_mcp_solicitudes FOR UPDATE TO authenticated
 USING ((SELECT public.sema_mcp_es_admin())) WITH CHECK ((SELECT public.sema_mcp_es_admin()) AND decidida_por=auth.uid() AND estado IN ('aprobada','rechazada','revocada'));
-- Decisión y permisos se actualizan en una sola transacción, nunca como operaciones separadas desde el navegador.
CREATE FUNCTION public.sema_mcp_decidir_solicitud(p_usuario uuid, p_decision text, p_permisos text[] DEFAULT ARRAY[]::text[])
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
 IF public.sema_mcp_es_admin() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Solo el titular puede gestionar accesos' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.sema_mcp_solicitudes WHERE user_id=p_usuario FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'No existe la solicitud'; END IF;
 IF p_decision='aprobada' THEN
  IF p_permisos IS NULL OR cardinality(p_permisos)=0 OR array_position(p_permisos,NULL) IS NOT NULL OR NOT (p_permisos <@ ARRAY['catalogo','inversiones','comentarios','tareas','crear_comentarios','completar_tareas','anadir_notas']::text[]) THEN RAISE EXCEPTION 'Selecciona permisos válidos'; END IF;
  IF ('crear_comentarios'=ANY(p_permisos) AND NOT ('comentarios'=ANY(p_permisos))) OR (p_permisos && ARRAY['completar_tareas','anadir_notas']::text[] AND NOT ('tareas'=ANY(p_permisos))) THEN RAISE EXCEPTION 'Los permisos de edición necesitan el permiso de consulta correspondiente'; END IF;
  INSERT INTO public.sema_mcp_autorizados(user_id,permisos) VALUES (p_usuario,p_permisos)
   ON CONFLICT (user_id) DO UPDATE SET permisos=excluded.permisos;
 ELSIF p_decision IN ('rechazada','revocada') THEN
  DELETE FROM public.sema_mcp_autorizados WHERE user_id=p_usuario;
 ELSE RAISE EXCEPTION 'Decisión no válida'; END IF;
 UPDATE public.sema_mcp_solicitudes SET estado=p_decision,decidida_en=now(),decidida_por=auth.uid() WHERE user_id=p_usuario;
 IF NOT FOUND THEN RAISE EXCEPTION 'No fue posible guardar la decisión'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.sema_mcp_decidir_solicitud(uuid,text,text[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.sema_mcp_decidir_solicitud(uuid,text,text[]) TO authenticated;
-- No hay accesos iniciales. La lista se completa solo al aprobar una solicitud.
