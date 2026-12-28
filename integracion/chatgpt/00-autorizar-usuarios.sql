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
CREATE TABLE public.sema_mcp_autorizados (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 autorizado_por uuid NOT NULL REFERENCES auth.users(id) DEFAULT auth.uid(),
 autorizado_en timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.sema_mcp_autorizados ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.sema_mcp_autorizados FROM PUBLIC, anon, authenticated;
GRANT SELECT (user_id, autorizado_en) ON TABLE public.sema_mcp_autorizados TO authenticated;
GRANT DELETE ON TABLE public.sema_mcp_autorizados TO authenticated;
GRANT INSERT (user_id) ON TABLE public.sema_mcp_autorizados TO authenticated;
CREATE POLICY sema_mcp_autorizados_leer ON public.sema_mcp_autorizados FOR SELECT TO authenticated
 USING (user_id=auth.uid() OR (SELECT public.sema_mcp_es_admin()));
CREATE POLICY sema_mcp_autorizados_dar ON public.sema_mcp_autorizados FOR INSERT TO authenticated
 WITH CHECK ((SELECT public.sema_mcp_es_admin()) AND autorizado_por=auth.uid());
CREATE POLICY sema_mcp_autorizados_quitar ON public.sema_mcp_autorizados FOR DELETE TO authenticated
 USING ((SELECT public.sema_mcp_es_admin()));
-- No hay accesos iniciales, ni siquiera el titular. Autorizar usuarios uno a uno desde la web de administración.
