-- Free-text publication observations can contain contact details.
-- Reveal them only when the principal/represented company identity is revealed.
DO $migration$
DECLARE
  v_def text;
  v_old text;
  v_new text;
BEGIN
  v_def := pg_get_functiondef('public.listar_publicaciones_marketplace_seguro()'::regprocedure);
  v_old := $old$
        coalesce(safe.empresas->>'razon_social','') NOT IN ('','Empresa verificada','Empresa representada')
        OR coalesce(safe.empresas->>'publicador_nombre','') NOT IN ('','Publicador verificado')
        OR coalesce(safe.empresas->>'intermediario_razon_social','') NOT IN ('','Intermediario verificado')
$old$;
  v_new := $new$
        coalesce(safe.empresas->>'razon_social','') NOT IN ('','Empresa verificada','Empresa representada')
        OR coalesce(safe.empresas->>'representado_razon_social','') NOT IN ('','Empresa representada')
$new$;
  IF position(v_old in v_def)=0 THEN
    RAISE EXCEPTION 'MARKETPLACE_OBSERVATIONS_IDENTITY_GATE_ANCHOR_NOT_FOUND';
  END IF;
  v_def := replace(v_def,v_old,v_new);
  EXECUTE v_def;
END
$migration$;
