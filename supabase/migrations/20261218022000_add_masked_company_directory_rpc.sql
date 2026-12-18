-- Public company directory: keep discovery useful while masking counterpart identities
-- until the current user owns the company or has a confirmed signed operation with it.
CREATE OR REPLACE FUNCTION public.listar_empresas_directorio_publico(
  p_empresa_ids uuid[] DEFAULT NULL,
  p_tipo_empresa text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  razon_social text,
  nombre_comercial text,
  cuit text,
  pais text,
  provincia text,
  localidad text,
  tipo_empresa text,
  verificada boolean,
  reputacion_score numeric,
  operaciones_realizadas integer,
  toneladas_operadas numeric,
  ultima_operacion_at timestamptz,
  activa boolean,
  empresas_productos jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT
    e.id,
    CASE
      WHEN access.reveal_identity THEN coalesce(e.razon_social, alias.public_alias)
      ELSE alias.public_alias
    END AS razon_social,
    CASE
      WHEN access.reveal_identity THEN coalesce(e.nombre_comercial, e.razon_social, alias.public_alias)
      ELSE alias.public_alias
    END AS nombre_comercial,
    CASE WHEN access.reveal_identity THEN e.cuit ELSE NULL END AS cuit,
    e.pais::text,
    e.provincia::text,
    CASE WHEN access.reveal_identity THEN e.localidad::text ELSE NULL END AS localidad,
    e.tipo_empresa::text,
    e.verificada,
    e.reputacion_score::numeric,
    e.operaciones_realizadas::integer,
    e.toneladas_operadas::numeric,
    e.ultima_operacion_at,
    e.activa,
    coalesce(products.empresas_productos, '[]'::jsonb) AS empresas_productos
  FROM public.empresas e
  CROSS JOIN LATERAL (
    SELECT
      (CASE WHEN e.verificada IS TRUE THEN 'Empresa verificada #' ELSE 'Empresa registrada #' END)
      || upper(right(replace(e.id::text, '-', ''), 6)) AS public_alias
  ) alias
  LEFT JOIN LATERAL (
    SELECT (
      EXISTS (
        SELECT 1 FROM public.platform_admins admin_user
        WHERE admin_user.user_id = auth.uid()
      )
      OR EXISTS (
        SELECT 1 FROM public.company_users membership
        WHERE membership.profile_id = auth.uid()
          AND membership.company_id = e.id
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
          AND mapping.empresa_id = e.id
      )
      OR EXISTS (
        SELECT 1
        FROM public.cuentas account
        JOIN public.profiles account_profile
          ON lower(account_profile.email) = lower(account.email)
        WHERE account.id = e.cuenta_id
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
        WHERE target_participant.empresa_id = e.id
      )
    ) AS reveal_identity
  ) access ON TRUE
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(
      jsonb_build_object('productos', jsonb_build_object('nombre', product.nombre))
      ORDER BY product.nombre
    ) AS empresas_productos
    FROM public.empresas_productos company_product
    JOIN public.productos product ON product.id = company_product.producto_id
    WHERE company_product.empresa_id = e.id
  ) products ON TRUE
  WHERE e.activa IS TRUE
    AND (p_empresa_ids IS NULL OR e.id = ANY(p_empresa_ids))
    AND (p_tipo_empresa IS NULL OR upper(e.tipo_empresa) = upper(p_tipo_empresa))
  ORDER BY e.reputacion_score DESC NULLS LAST, e.razon_social ASC;
$function$;

REVOKE ALL ON FUNCTION public.listar_empresas_directorio_publico(uuid[],text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_empresas_directorio_publico(uuid[],text) TO authenticated;
