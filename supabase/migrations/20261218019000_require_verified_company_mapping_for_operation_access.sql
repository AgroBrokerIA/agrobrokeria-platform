-- Operation participation via company-to-business mapping requires a verified
-- or platform-internal mapping; retain the explicit legacy direct-ID membership path.
DO $migration$
DECLARE
  v_def text;
  v_old text;
  v_new text;
BEGIN
  v_def := pg_get_functiondef('public.usuario_participa_operacion(uuid)'::regprocedure);
  v_old := 'JOIN public.company_empresa_map cem ON cem.empresa_id = op.empresa_id';
  v_new := 'JOIN public.company_empresa_map cem ON cem.empresa_id = op.empresa_id AND (cem.verified IS TRUE OR cem.match_method = ''platform_internal'')';
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'OPERATION_PARTICIPATION_MAPPING_ANCHOR_NOT_FOUND'; END IF;
  v_def := replace(v_def,v_old,v_new);
  EXECUTE v_def;
END
$migration$;
