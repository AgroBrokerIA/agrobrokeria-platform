-- Smart Match RPCs expose company IDs for internal candidate matching,
-- but must not disclose legal business names before a confirmed contract.
DO $migration$
DECLARE
  v_def text;
  v_old text;
  v_new text;
BEGIN
  v_def := pg_get_functiondef('public.calcular_smart_matches(uuid)'::regprocedure);
  v_old := 'return query select mc.empresa_id,e.razon_social::varchar,mc.puntaje_total,mc.recomendada';
  v_new := 'return query select mc.empresa_id,''Comprador verificado''::varchar,mc.puntaje_total,mc.recomendada';
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'CALCULAR_SMART_MATCHES_NAME_RETURN_ANCHOR_NOT_FOUND'; END IF;
  v_def := replace(v_def,v_old,v_new);
  EXECUTE v_def;

  v_def := pg_get_functiondef('public.procesar_smart_match_publicacion(uuid)'::regprocedure);
  v_old := 'return query select sm.id,sm.publicacion_id,sm.buyer_company_id,c.razon_social::varchar,sm.match_score,sm.status,';
  v_new := 'return query select sm.id,sm.publicacion_id,sm.buyer_company_id,''Comprador verificado''::varchar,sm.match_score,sm.status,';
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'PROCESS_SMART_MATCH_NAME_RETURN_ANCHOR_NOT_FOUND'; END IF;
  v_def := replace(v_def,v_old,v_new);
  EXECUTE v_def;
END
$migration$;

REVOKE EXECUTE ON FUNCTION public.calcular_smart_matches(uuid) FROM authenticated;
