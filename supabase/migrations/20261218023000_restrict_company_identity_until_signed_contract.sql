-- IMPORTANT: apply this migration only AFTER the Cloudflare Worker has been
-- deployed with the frontend switched to these safe RPCs:
-- listar_empresas_directorio_publico, listar_publicaciones_marketplace_seguro,
-- listar_publicaciones_para_operaciones, and obtener_publicacion_chat_segura.
-- It intentionally removes broad direct-table access to legal identities.
CREATE OR REPLACE FUNCTION public.usuario_puede_ver_empresa(p_empresa_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT
    EXISTS (
      SELECT 1 FROM public.platform_admins admin_user
      WHERE admin_user.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.company_users membership
      WHERE membership.profile_id = auth.uid()
        AND membership.company_id = p_empresa_id
        AND membership.activo IS TRUE
    )
    OR EXISTS (
      SELECT 1
      FROM public.company_users membership
      JOIN public.company_empresa_map mapping
        ON mapping.company_id = membership.company_id
       AND (mapping.verified IS TRUE OR mapping.match_method = 'platform_internal')
      WHERE membership.profile_id = auth.uid()
        AND membership.activo IS TRUE
        AND mapping.empresa_id = p_empresa_id
    )
    OR EXISTS (
      SELECT 1
      FROM public.empresas company
      JOIN public.cuentas account ON account.id = company.cuenta_id
      JOIN public.profiles account_profile
        ON lower(account_profile.email) = lower(account.email)
      WHERE company.id = p_empresa_id
        AND account_profile.id = auth.uid()
    )
    OR EXISTS (
      SELECT 1
      FROM public.operacion_participantes target_participant
      JOIN public.operaciones operation
        ON operation.id = target_participant.operacion_id
      JOIN public.contratos contract
        ON contract.operacion_id = operation.id
       AND contract.estado = 'CONFIRMADO'
       AND contract.confirmado_at IS NOT NULL
      JOIN public.operacion_participantes current_participant
        ON current_participant.operacion_id = operation.id
      JOIN public.company_empresa_map current_mapping
        ON current_mapping.empresa_id = current_participant.empresa_id
       AND (current_mapping.verified IS TRUE OR current_mapping.match_method = 'platform_internal')
      JOIN public.company_users current_membership
        ON current_membership.company_id = current_mapping.company_id
       AND current_membership.profile_id = auth.uid()
       AND current_membership.activo IS TRUE
      WHERE target_participant.empresa_id = p_empresa_id
    );
$function$;

CREATE OR REPLACE FUNCTION public.usuario_puede_ver_company(p_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT
    EXISTS (
      SELECT 1 FROM public.platform_admins admin_user
      WHERE admin_user.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.company_users membership
      WHERE membership.profile_id = auth.uid()
        AND membership.company_id = p_company_id
        AND membership.activo IS TRUE
    )
    OR EXISTS (
      SELECT 1
      FROM public.company_empresa_map target_mapping
      JOIN public.operacion_participantes target_participant
        ON target_participant.empresa_id = target_mapping.empresa_id
       AND (target_mapping.verified IS TRUE OR target_mapping.match_method = 'platform_internal')
      JOIN public.operaciones operation
        ON operation.id = target_participant.operacion_id
      JOIN public.contratos contract
        ON contract.operacion_id = operation.id
       AND contract.estado = 'CONFIRMADO'
       AND contract.confirmado_at IS NOT NULL
      JOIN public.operacion_participantes current_participant
        ON current_participant.operacion_id = operation.id
      JOIN public.company_empresa_map current_mapping
        ON current_mapping.empresa_id = current_participant.empresa_id
       AND (current_mapping.verified IS TRUE OR current_mapping.match_method = 'platform_internal')
      JOIN public.company_users current_membership
        ON current_membership.company_id = current_mapping.company_id
       AND current_membership.profile_id = auth.uid()
       AND current_membership.activo IS TRUE
      WHERE target_mapping.company_id = p_company_id
    );
$function$;

CREATE OR REPLACE FUNCTION public.usuario_puede_ver_publicacion(p_publicacion_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.publicaciones publication
    WHERE publication.id = p_publicacion_id
      AND (
        publication.publicador_profile_id = auth.uid()
        OR public.usuario_puede_ver_empresa(publication.empresa_id)
        OR public.usuario_puede_ver_empresa(publication.intermediario_empresa_id)
        OR EXISTS (
          SELECT 1
          FROM public.operaciones operation
          JOIN public.contratos contract
            ON contract.operacion_id = operation.id
           AND contract.estado = 'CONFIRMADO'
           AND contract.confirmado_at IS NOT NULL
          JOIN public.operacion_participantes participant
            ON participant.operacion_id = operation.id
          WHERE (operation.publicacion_compra_id = publication.id
              OR operation.publicacion_venta_id = publication.id)
            AND public.usuario_puede_ver_empresa(participant.empresa_id)
        )
      )
  );
$function$;

REVOKE ALL ON FUNCTION public.usuario_puede_ver_empresa(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.usuario_puede_ver_company(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.usuario_puede_ver_publicacion(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.usuario_puede_ver_empresa(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.usuario_puede_ver_company(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.usuario_puede_ver_publicacion(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS empresas_select_authenticated ON public.empresas;
CREATE POLICY empresas_select_authorized
ON public.empresas
FOR SELECT
TO authenticated
USING (public.usuario_puede_ver_empresa(id));

DROP POLICY IF EXISTS publicaciones_select_publicadas ON public.publicaciones;
CREATE POLICY publicaciones_select_authorized
ON public.publicaciones
FOR SELECT
TO authenticated
USING (public.usuario_puede_ver_publicacion(id));

DROP POLICY IF EXISTS companies_select_authenticated ON public.companies;
CREATE POLICY companies_select_authorized
ON public.companies
FOR SELECT
TO authenticated
USING (public.usuario_puede_ver_company(id));
