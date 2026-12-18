-- Prevent a publication's own represented company from being scored as its counterpart.
-- Also keep tax identifiers out of the public authenticated opportunity listing.
DO $migration$
DECLARE
  v_def text;
  v_old text;
  v_new text;
BEGIN
  v_def := pg_get_functiondef('public.calcular_smart_matches(uuid)'::regprocedure);
  v_old := 'where e.id<>coalesce(v_publicacion.intermediario_empresa_id,v_publicacion.empresa_id,v_mapped_empresa)';
  v_new := 'where e.id is distinct from v_publicacion.empresa_id
     and e.id is distinct from v_publicacion.intermediario_empresa_id
     and e.id is distinct from v_mapped_empresa';
  IF position(v_old in v_def)=0 THEN
    RAISE EXCEPTION 'SMART_MATCH_SELF_COMPANY_FILTER_NOT_FOUND';
  END IF;
  v_def := replace(v_def,v_old,v_new);
  EXECUTE v_def;

  v_def := pg_get_functiondef('public.listar_publicaciones_activas_oportunidades()'::regprocedure);
  v_old := $old$        'representado_cuit',p.representado_cuit,
$old$;
  IF position(v_old in v_def)=0 THEN
    RAISE EXCEPTION 'PUBLIC_OPPORTUNITIES_REPRESENTED_CUIT_FIELD_NOT_FOUND';
  END IF;
  v_def := replace(v_def,'        ''representado_cuit'',p.representado_cuit,'||chr(10),'');
  v_old := $old$        'intermediario_cuit',ei.cuit,
$old$;
  IF position(v_old in v_def)=0 THEN
    RAISE EXCEPTION 'PUBLIC_OPPORTUNITIES_INTERMEDIARY_CUIT_FIELD_NOT_FOUND';
  END IF;
  v_def := replace(v_def,'        ''intermediario_cuit'',ei.cuit,'||chr(10),'');
  EXECUTE v_def;
END
$migration$;
