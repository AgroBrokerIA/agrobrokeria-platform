-- Safe publication discovery and detail RPCs.
-- Public listings and conversation/operation details expose only fields needed by the UI.
CREATE OR REPLACE FUNCTION public.listar_publicaciones_marketplace_seguro()
RETURNS TABLE (
  id uuid,
  empresa_id uuid,
  intermediario_empresa_id uuid,
  publicador_profile_id uuid,
  representado_razon_social text,
  representado_cuit text,
  representado_sisa_categoria text,
  producto_id integer,
  tipo text,
  cantidad_tn numeric,
  precio_tn numeric,
  moneda_id integer,
  incoterm_id integer,
  estado text,
  provincia text,
  localidad text,
  puerto text,
  puertos text[],
  lugares_recepcion text[],
  creada_en timestamptz,
  calidad text,
  observaciones text,
  fecha_disponible date,
  fecha_vencimiento date,
  monedas jsonb,
  incoterms jsonb,
  empresa jsonb,
  intermediario jsonb,
  publicador jsonb,
  paises jsonb,
  provincias jsonb,
  localidades jsonb,
  productos jsonb,
  empresas jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  WITH safe_publications AS MATERIALIZED (
    SELECT * FROM public.listar_publicaciones_activas_oportunidades()
  )
  SELECT
    safe.id,
    safe.empresa_id,
    nullif(safe.empresas->>'intermediario_empresa_id','')::uuid,
    safe.publicador_profile_id,
    safe.empresas->>'representado_razon_social',
    NULL::text AS representado_cuit,
    safe.empresas->>'representado_sisa_categoria',
    publication.producto_id,
    safe.tipo::text,
    safe.cantidad_tn,
    safe.precio_tn,
    safe.moneda_id,
    publication.incoterm_id,
    publication.estado::text,
    safe.provincia,
    safe.localidad,
    safe.puerto,
    safe.puertos,
    safe.lugares_entrega,
    publication.creada_en,
    safe.calidad,
    CASE
      WHEN (
        coalesce(safe.empresas->>'razon_social','') NOT IN ('','Empresa verificada','Empresa representada')
        OR coalesce(safe.empresas->>'publicador_nombre','') NOT IN ('','Publicador verificado')
        OR coalesce(safe.empresas->>'intermediario_razon_social','') NOT IN ('','Intermediario verificado')
      ) THEN publication.observaciones
      ELSE NULL
    END AS observaciones,
    publication.fecha_disponible,
    publication.fecha_vencimiento,
    CASE WHEN currency.id IS NULL THEN NULL
      ELSE jsonb_build_object('codigo',currency.codigo,'simbolo',currency.simbolo)
    END AS monedas,
    safe.incoterms,
    jsonb_build_object(
      'razon_social',safe.empresas->>'razon_social',
      'verificada',coalesce((safe.empresas->>'verificada')::boolean,false),
      'cuenta_id',NULL
    ) AS empresa,
    CASE WHEN safe.empresas->>'intermediario_razon_social' IS NULL THEN NULL
      ELSE jsonb_build_object(
        'razon_social',safe.empresas->>'intermediario_razon_social',
        'cuit',NULL,
        'verificada',NULL,
        'tipo_empresa','INTERMEDIARIO'
      )
    END AS intermediario,
    jsonb_build_object(
      'nombre',safe.empresas->>'publicador_nombre',
      'tipo_usuario',safe.empresas->>'publicador_tipo_usuario'
    ) AS publicador,
    safe.paises,
    CASE WHEN province.id IS NULL THEN NULL
      ELSE jsonb_build_object('nombre',province.nombre,'codigo',province.codigo)
    END AS provincias,
    CASE WHEN locality.id IS NULL THEN NULL
      ELSE jsonb_build_object('nombre',locality.nombre)
    END AS localidades,
    safe.productos,
    safe.empresas
  FROM safe_publications safe
  JOIN public.publicaciones publication ON publication.id=safe.id
  LEFT JOIN public.monedas currency ON currency.id=publication.moneda_id
  LEFT JOIN public.provincias province ON province.id=publication.provincia_id
  LEFT JOIN public.localidades locality ON locality.id=publication.localidad_id;
$function$;

CREATE OR REPLACE FUNCTION public.listar_publicaciones_para_operaciones(p_publicacion_ids uuid[])
RETURNS TABLE (
  id uuid,
  empresa_id uuid,
  intermediario_empresa_id uuid,
  producto_id integer,
  provincia text,
  localidad text,
  puerto text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT
    publication.id,
    publication.empresa_id,
    publication.intermediario_empresa_id,
    publication.producto_id,
    publication.provincia::text,
    publication.localidad::text,
    publication.puerto::text
  FROM public.publicaciones publication
  WHERE publication.id = ANY(coalesce(p_publicacion_ids,'{}'::uuid[]))
    AND (
      EXISTS (
        SELECT 1 FROM public.platform_admins admin_user
        WHERE admin_user.user_id=auth.uid()
      )
      OR publication.publicador_profile_id=auth.uid()
      OR EXISTS (
        SELECT 1
        FROM public.company_users membership
        JOIN public.company_empresa_map mapping
          ON mapping.company_id=membership.company_id
         AND (mapping.verified IS TRUE OR mapping.match_method='platform_internal')
        WHERE membership.profile_id=auth.uid()
          AND membership.activo IS TRUE
          AND mapping.empresa_id IN (publication.empresa_id,publication.intermediario_empresa_id)
      )
      OR EXISTS (
        SELECT 1
        FROM public.operaciones operation
        JOIN public.operacion_participantes participant
          ON participant.operacion_id=operation.id
        JOIN public.company_empresa_map mapping
          ON mapping.empresa_id=participant.empresa_id
         AND (mapping.verified IS TRUE OR mapping.match_method='platform_internal')
        JOIN public.company_users membership
          ON membership.company_id=mapping.company_id
         AND membership.profile_id=auth.uid()
         AND membership.activo IS TRUE
        WHERE operation.publicacion_compra_id=publication.id
           OR operation.publicacion_venta_id=publication.id
      )
    );
$function$;

CREATE OR REPLACE FUNCTION public.obtener_publicacion_chat_segura(p_publicacion_id uuid)
RETURNS TABLE (
  id uuid,
  tipo text,
  producto_id integer,
  cantidad_tn numeric,
  provincia text,
  localidad text,
  estado text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT
    publication.id,
    publication.tipo::text,
    publication.producto_id,
    publication.cantidad_tn,
    publication.provincia::text,
    publication.localidad::text,
    publication.estado::text
  FROM public.publicaciones publication
  WHERE publication.id=p_publicacion_id
    AND (
      publication.estado='PUBLICADA'
      OR publication.publicador_profile_id=auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.conversaciones_publicaciones conversation
        WHERE conversation.publicacion_id=publication.id
          AND auth.uid() IN (conversation.publicador_profile_id,conversation.interesado_profile_id)
      )
      OR EXISTS (
        SELECT 1
        FROM public.company_users membership
        JOIN public.company_empresa_map mapping
          ON mapping.company_id=membership.company_id
         AND (mapping.verified IS TRUE OR mapping.match_method='platform_internal')
        WHERE membership.profile_id=auth.uid()
          AND membership.activo IS TRUE
          AND mapping.empresa_id IN (publication.empresa_id,publication.intermediario_empresa_id)
      )
    );
$function$;

REVOKE ALL ON FUNCTION public.listar_publicaciones_marketplace_seguro() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.listar_publicaciones_para_operaciones(uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.obtener_publicacion_chat_segura(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_publicaciones_marketplace_seguro() TO authenticated;
GRANT EXECUTE ON FUNCTION public.listar_publicaciones_para_operaciones(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.obtener_publicacion_chat_segura(uuid) TO authenticated;
