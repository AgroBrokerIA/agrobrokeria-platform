-- Redact identifiable business and publisher names from the public opportunity feed.
-- Reveal them only to the publisher, active represented-company members, admins,
-- or participants in an operation with a confirmed contract.
DO $migration$
DECLARE
  v_def text;
  v_old text;
  v_new text;
BEGIN
  v_def := pg_get_functiondef('public.listar_publicaciones_activas_oportunidades()'::regprocedure);

  v_old := '  LEFT JOIN public.profiles pub ON pub.id=p.publicador_profile_id';
  v_new := $join$
  LEFT JOIN public.profiles pub ON pub.id=p.publicador_profile_id
  LEFT JOIN LATERAL (
    SELECT (
      auth.uid() = p.publicador_profile_id
      OR EXISTS (
        SELECT 1 FROM public.platform_admins admin_user
        WHERE admin_user.user_id = auth.uid()
      )
      OR EXISTS (
        SELECT 1
        FROM public.profiles current_profile
        JOIN public.company_users membership
          ON membership.profile_id = current_profile.id
         AND membership.company_id = current_profile.active_company_id
         AND membership.activo IS TRUE
        JOIN public.company_empresa_map mapping
          ON mapping.company_id = membership.company_id
         AND (mapping.verified IS TRUE OR mapping.match_method = 'platform_internal')
        WHERE current_profile.id = auth.uid()
          AND (
            mapping.empresa_id = p.empresa_id
            OR mapping.empresa_id = p.intermediario_empresa_id
          )
      )
      OR EXISTS (
        SELECT 1
        FROM public.profiles current_profile
        JOIN public.company_users membership
          ON membership.profile_id = current_profile.id
         AND membership.company_id = current_profile.active_company_id
         AND membership.activo IS TRUE
        JOIN public.company_empresa_map mapping
          ON mapping.company_id = membership.company_id
         AND (mapping.verified IS TRUE OR mapping.match_method = 'platform_internal')
        JOIN public.operacion_participantes participant
          ON participant.empresa_id = mapping.empresa_id
        JOIN public.operaciones operation
          ON operation.id = participant.operacion_id
         AND (operation.publicacion_compra_id = p.id OR operation.publicacion_venta_id = p.id)
        JOIN public.contratos contract
          ON contract.operacion_id = operation.id
         AND contract.estado = 'CONFIRMADO'
         AND contract.confirmado_at IS NOT NULL
        WHERE current_profile.id = auth.uid()
      )
    ) AS reveal_identity
  ) identity_access ON TRUE
$join$;
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'OPPORTUNITY_IDENTITY_JOIN_ANCHOR_NOT_FOUND'; END IF;
  v_def := replace(v_def,v_old,v_new);

  v_old := $old$        'intermediario_razon_social',ei.razon_social,$old$;
  v_new := $new$        'intermediario_razon_social',CASE WHEN identity_access.reveal_identity THEN ei.razon_social WHEN ei.id IS NOT NULL THEN 'Intermediario verificado' ELSE NULL END,$new$;
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'OPPORTUNITY_INTERMEDIARY_NAME_ANCHOR_NOT_FOUND'; END IF;
  v_def := replace(v_def,v_old,v_new);

  v_old := $old$        'publicador_nombre',pub.nombre,$old$;
  v_new := $new$        'publicador_nombre',CASE WHEN identity_access.reveal_identity THEN pub.nombre ELSE 'Publicador verificado' END,$new$;
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'OPPORTUNITY_PUBLISHER_NAME_ANCHOR_NOT_FOUND'; END IF;
  v_def := replace(v_def,v_old,v_new);

  v_old := $old$        'razon_social',coalesce(e.razon_social,p.representado_razon_social),$old$;
  v_new := $new$        'razon_social',CASE WHEN identity_access.reveal_identity THEN coalesce(e.razon_social,p.representado_razon_social) ELSE 'Empresa verificada' END,$new$;
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'OPPORTUNITY_BUSINESS_NAME_ANCHOR_NOT_FOUND'; END IF;
  v_def := replace(v_def,v_old,v_new);

  v_old := $old$        'representado_razon_social',p.representado_razon_social,$old$;
  v_new := $new$        'representado_razon_social',CASE WHEN identity_access.reveal_identity THEN p.representado_razon_social WHEN p.representado_razon_social IS NOT NULL THEN 'Empresa representada' ELSE NULL END,$new$;
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'OPPORTUNITY_REPRESENTED_NAME_ANCHOR_NOT_FOUND'; END IF;
  v_def := replace(v_def,v_old,v_new);

  EXECUTE v_def;
END
$migration$;
