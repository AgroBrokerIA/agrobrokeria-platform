-- A publication's authenticated publisher may run Smart Match even without
-- an active company context; represented-company members still require a verified map.
DO $migration$
DECLARE
  v_def text;
  v_old text;
  v_new text;
BEGIN
  v_def := pg_get_functiondef('public.calcular_smart_matches(uuid)'::regprocedure);
  v_old := $old$
 if not exists (
   select 1
   from public.profiles pr
   join public.company_users cu on cu.profile_id=pr.id and cu.company_id=pr.active_company_id and cu.activo is true
 join public.company_empresa_map cem on cem.company_id=pr.active_company_id
   where pr.id=auth.uid()
     and ((v_publicacion.empresa_id is not null and cem.empresa_id=v_publicacion.empresa_id) or (v_publicacion.intermediario_empresa_id is not null and cem.empresa_id=v_publicacion.intermediario_empresa_id) or (v_publicacion.empresa_id is null and v_publicacion.intermediario_empresa_id is null and v_publicacion.publicador_profile_id=auth.uid()))
     and (cem.verified=true or cem.match_method='platform_internal')
 ) then
   raise exception 'FORBIDDEN';
 end if;
$old$;
  v_new := $new$
 if not (
   v_publicacion.publicador_profile_id=auth.uid()
   or exists (
     select 1
     from public.profiles pr
     join public.company_users cu on cu.profile_id=pr.id and cu.company_id=pr.active_company_id and cu.activo is true
     join public.company_empresa_map cem on cem.company_id=pr.active_company_id
     where pr.id=auth.uid()
       and (
         (v_publicacion.empresa_id is not null and cem.empresa_id=v_publicacion.empresa_id)
         or (v_publicacion.intermediario_empresa_id is not null and cem.empresa_id=v_publicacion.intermediario_empresa_id)
       )
       and (cem.verified=true or cem.match_method='platform_internal')
   )
 ) then
   raise exception 'FORBIDDEN';
 end if;
$new$;
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'CALCULAR_SMART_MATCHES_OWNER_GATE_ANCHOR_NOT_FOUND'; END IF;
  v_def := replace(v_def,v_old,v_new);
  EXECUTE v_def;

  v_def := pg_get_functiondef('public.procesar_smart_match_publicacion(uuid)'::regprocedure);
  v_old := $old$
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
$old$;
  v_new := $new$
 if not exists (
   select 1
   from public.publicaciones p
   where p.id=p_publicacion_id
     and (
       p.publicador_profile_id=auth.uid()
       or (
         v_active is not null
         and exists (
           select 1 from public.company_users cu
           where cu.profile_id=auth.uid()
             and cu.company_id=v_active
             and cu.activo is true
         )
         and exists (
           select 1
           from public.company_empresa_map cem
           where cem.company_id=v_active
             and (cem.verified=true or cem.match_method='platform_internal')
             and (
               (p.empresa_id is not null and cem.empresa_id=p.empresa_id)
               or (p.intermediario_empresa_id is not null and cem.empresa_id=p.intermediario_empresa_id)
             )
         )
       )
     )
 ) then
   raise exception 'FORBIDDEN';
 end if;
$new$;
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'PROCESS_SMART_MATCH_OWNER_GATE_ANCHOR_NOT_FOUND'; END IF;
  v_def := replace(v_def,v_old,v_new);
  EXECUTE v_def;
END
$migration$;
