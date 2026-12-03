-- A inserção direta deixava o navegador escolher ator, horário e conteúdo.
-- authenticated perde INSERT/UPDATE/DELETE. O evento entra só por registrar_auditoria.
-- A função é SECURITY DEFINER porque o papel authenticated não pode mais inserir na tabela.
-- O ator sai de auth.uid(). Não existe argumento de ator nem de horário.
-- search_path fica fixo. anon e PUBLIC não executam a função.

CREATE OR REPLACE FUNCTION public.audit_redigir(p_valor jsonb, p_profundidade integer DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_chave text;
  v_item jsonb;
  v_objeto jsonb := '{}'::jsonb;
  v_lista jsonb := '[]'::jsonb;
BEGIN
  IF p_valor IS NULL OR p_profundidade > 6 THEN
    RETURN 'null'::jsonb;
  END IF;

  IF jsonb_typeof(p_valor) = 'object' THEN
    FOR v_chave, v_item IN
      SELECT key, value FROM jsonb_each(p_valor)
    LOOP
      IF lower(v_chave) IN ('actor_id', 'created_at', 'ip_address', 'user_agent')
         OR lower(v_chave) ~ '(^|_)(cpf|cnpj|email|e_mail|telefone|celular|endereco|senha|password|token|secret|authorization|cookie|api_key)($|_)' THEN
        CONTINUE;
      END IF;
      v_objeto := v_objeto || jsonb_build_object(
        v_chave,
        public.audit_redigir(v_item, p_profundidade + 1)
      );
    END LOOP;
    RETURN v_objeto;
  END IF;

  IF jsonb_typeof(p_valor) = 'array' THEN
    FOR v_item IN
      SELECT value FROM jsonb_array_elements(p_valor)
    LOOP
      v_lista := v_lista || jsonb_build_array(public.audit_redigir(v_item, p_profundidade + 1));
    END LOOP;
    RETURN v_lista;
  END IF;

  RETURN p_valor;
END;
$$;

CREATE OR REPLACE FUNCTION public.registrar_auditoria(
  p_action text,
  p_entity_type text,
  p_entity_id uuid DEFAULT NULL,
  p_payload jsonb DEFAULT '{}'::jsonb,
  p_user_agent text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_id uuid;
  v_payload jsonb;
  v_ua text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'sessao ausente' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.has_role(v_actor, 'admin'::public.app_role)
    OR public.has_role(v_actor, 'gestor'::public.app_role)
    OR public.has_role(v_actor, 'operador'::public.app_role)
  ) THEN
    RAISE EXCEPTION 'papel sem permissao para auditoria' USING ERRCODE = '42501';
  END IF;

  IF p_action IS NULL OR p_action NOT IN (
    'create',
    'update',
    'delete',
    'insert',
    'contratos.edicao_lote',
    'contrato_import_autorizar',
    'contrato_import',
    'm2a_process_create',
    'irp_analyze',
    'irp_export_zip',
    'bulk_update',
    'system_admin_export'
  ) THEN
    RAISE EXCEPTION 'acao nao permitida' USING ERRCODE = '22023';
  END IF;

  IF p_entity_type IS NULL OR p_entity_type NOT IN (
    'contrato',
    'processo',
    'contrato_import_job',
    'irp_job',
    'fornecedor_preposto',
    'secretaria',
    'secretaria_grupo',
    'contrato_ator',
    'contrato_documento',
    'system',
    'm2a_fiscal',
    'm2a_gestor'
  ) THEN
    RAISE EXCEPTION 'entidade nao permitida' USING ERRCODE = '22023';
  END IF;

  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    v_payload := '{}'::jsonb;
  ELSE
    v_payload := public.audit_redigir(p_payload, 0);
  END IF;

  IF octet_length(v_payload::text) > 24000 THEN
    v_payload := jsonb_build_object(
      'omitido', 'payload acima de 24000 caracteres',
      'chaves', COALESCE(
        (SELECT jsonb_agg(chave) FROM jsonb_object_keys(p_payload) AS chave),
        '[]'::jsonb
      )
    );
  END IF;

  v_ua := left(regexp_replace(coalesce(p_user_agent, ''), '[[:cntrl:]]', '', 'g'), 160);
  IF v_ua = '' THEN
    v_ua := NULL;
  END IF;

  INSERT INTO public.audit_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    request_payload,
    user_agent,
    created_at
  ) VALUES (
    v_actor,
    p_action,
    p_entity_type,
    p_entity_id,
    v_payload,
    v_ua,
    now()
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.audit_logs_fixar_origem()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.created_at := now();
  IF auth.uid() IS NOT NULL THEN
    NEW.actor_id := auth.uid();
  ELSIF coalesce(auth.role(), '') IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'auditoria sem ator da sessao' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.audit_logs_impedir_alteracao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND (
       coalesce(auth.role(), '') = 'service_role'
       OR current_user IN ('postgres', 'supabase_admin')
     ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'evento de auditoria nao pode ser alterado nem apagado' USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS audit_logs_fixar_origem ON public.audit_logs;
CREATE TRIGGER audit_logs_fixar_origem
  BEFORE INSERT ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_logs_fixar_origem();

DROP TRIGGER IF EXISTS audit_logs_impedir_alteracao ON public.audit_logs;
CREATE TRIGGER audit_logs_impedir_alteracao
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_logs_impedir_alteracao();

REVOKE ALL ON FUNCTION public.audit_redigir(jsonb, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.registrar_auditoria(text, text, uuid, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_auditoria(text, text, uuid, jsonb, text) TO authenticated;
REVOKE ALL ON FUNCTION public.audit_logs_fixar_origem() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.audit_logs_impedir_alteracao() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Authenticated users can insert own audit logs" ON public.audit_logs;
DROP POLICY IF EXISTS audit_insert ON public.audit_logs;

REVOKE INSERT, UPDATE, DELETE ON public.audit_logs FROM authenticated, anon;
GRANT SELECT ON public.audit_logs TO authenticated;
REVOKE UPDATE ON public.audit_logs FROM service_role;
GRANT SELECT, INSERT, DELETE ON public.audit_logs TO service_role;

CREATE POLICY audit_insert
ON public.audit_logs
FOR INSERT
TO service_role
WITH CHECK (auth.role() = 'service_role');
