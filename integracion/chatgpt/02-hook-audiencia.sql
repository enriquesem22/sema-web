-- BORRADOR. No ejecutar ni registrar el hook hasta conocer el cliente OAuth de ChatGPT,
-- comprobar que no existe otro hook y validar getUser(), Data API y refresh con aud personalizada.
-- No sustituye ninguna función/hook existente. Solo modifica los JWT del cliente exacto.
CREATE FUNCTION public.sema_chatgpt_token_hook(event jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = '' AS $$
DECLARE claims jsonb := event->'claims';
BEGIN
  IF event->>'client_id' = 'CONFIGURAR_ID_DE_CLIENTE' THEN
    claims:=jsonb_set(claims,'{aud}',to_jsonb('https://dcunqnyzqcabboajgdil.supabase.co/functions/v1/sema-chatgpt'::text));
  END IF;
  RETURN jsonb_set(event,'{claims}',claims);
END; $$;
REVOKE ALL ON FUNCTION public.sema_chatgpt_token_hook(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sema_chatgpt_token_hook(jsonb) TO supabase_auth_admin;
