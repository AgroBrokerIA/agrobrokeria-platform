-- Ensure AI matching accepts only active company members and can process
-- represented publications submitted by another member of the same company.
DO $migration$
DECLARE
  v_def text;
  v_old text;
  v_new text;
  v_map_old text;
  v_map_new text;
BEGIN
  v_def := pg_get_functiondef('public.calcular_smart_matches(uuid)'::regprocedure);

  v_map_old := 'join public.company_empresa_map cem on cem.company_id=pr.active_company_id';
  v_map_new := 'join public.company_users cu on cu.profile_id=pr.id and cu.company_id=pr.active_company_id and cu.activo is true
 join public.company_empresa_map cem on cem.company_id=pr.active_company_id';
  IF position(v_map_old in v_def)=0 THEN
    RAISE EXCEPTION 'CALCULAR_SMART_MATCHES_ACTIVE_COMPANY_JOIN_NOT_FOUND';
  END IF;
  v_def := replace(v_def,v_map_old,v_map_new);

  v_old := $old$
     and ((v_publicacion.empresa_id is not null and cem.empresa_id=v_publicacion.empresa_id) or (v_publicacion.empresa_id is null and v_publicacion.publicador_profile_id=auth.uid() and cem.empresa_id=v_publicacion.intermediario_empresa_id) or (v_publicacion.empresa_id is null and v_publicacion.intermediario_empresa_id is null and v_publicacion.publicador_profile_id=auth.uid()))
$old$;
  v_new := $new$
     and ((v_publicacion.empresa_id is not null and cem.empresa_id=v_publicacion.empresa_id) or (v_publicacion.intermediario_empresa_id is not null and cem.empresa_id=v_publicacion.intermediario_empresa_id) or (v_publicacion.empresa_id is null and v_publicacion.intermediario_empresa_id is null and v_publicacion.publicador_profile_id=auth.uid()))
$new$;
  IF position(v_old in v_def)=0 THEN
    RAISE EXCEPTION 'CALCULAR_SMART_MATCHES_INTERMEDIARY_OWNER_ANCHOR_NOT_FOUND';
  END IF;
  v_def := replace(v_def,v_old,v_new);
  EXECUTE v_def;

  v_def := pg_get_functiondef('public.procesar_smart_match_publicacion(uuid)'::regprocedure);
  v_old := $old$
 if v_active is null or not exists (
   select 1
   from public.publicaciones p
   join public.company_empresa_map cem on cem.company_id=v_active
   where p.id=p_publicacion_id
     and (
       (p.empresa_id is not null and cem.empresa_id=p.empresa_id)
       or (p.intermediario_empresa_id is not null and cem.empresa_id=p.intermediario_empresa_id)
       or (p.empresa_id is null and p.intermediario_empresa_id is null
           and p.publicador_profile_id=auth.uid()
           and cem.match_method='platform_internal')
     )
     and (cem.verified=true or cem.match_method='platform_internal')
 ) then
   raise exception 'FORBIDDEN';
 end if;
$old$;
  v_new := $new$
 if v_active is null
   or not exists (
     select 1 from public.company_users cu
     where cu.profile_id=auth.uid()
       and cu.company_id=v_active
       and cu.activo is true
   )
   or not exists (
     select 1
     from public.publicaciones p
     join public.company_empresa_map cem on cem.company_id=v_active
     where p.id=p_publicacion_id
       and (
         (p.empresa_id is not null and cem.empresa_id=p.empresa_id)
         or (p.intermediario_empresa_id is not null and cem.empresa_id=p.intermediario_empresa_id)
         or (p.empresa_id is null and p.intermediario_empresa_id is null
             and p.publicador_profile_id=auth.uid()
             and cem.match_method='platform_internal')
       )
       and (cem.verified=true or cem.match_method='platform_internal')
   ) then
   raise exception 'FORBIDDEN';
 end if;
$new$;
  IF position(v_old in v_def)=0 THEN
    RAISE EXCEPTION 'PROCESS_SMART_MATCH_ACTIVE_COMPANY_GATE_NOT_FOUND';
  END IF;
  v_def := replace(v_def,v_old,v_new);
  EXECUTE v_def;
END
$migration$;
