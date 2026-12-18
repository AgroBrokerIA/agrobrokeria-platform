-- Liquidation columns and adjustments are denominated in USD.
-- Reject other operation currencies until an explicit, auditable FX rate is recorded.
DO $migration$
DECLARE
  v_def text;
  v_old text;
  v_new text;
BEGIN
  v_def := pg_get_functiondef('public.guardar_liquidacion_operacion(uuid,jsonb)'::regprocedure);
  v_old := 'v_uid uuid:=auth.uid();';
  v_new := 'v_uid uuid:=auth.uid();' || chr(10) || ' v_currency_code text;';
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'LIQUIDATION_DECLARATION_ANCHOR_NOT_FOUND'; END IF;
  v_def := replace(v_def,v_old,v_new);

  v_old := $old$ IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;$old$;
  v_new := $new$ IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
 SELECT m.codigo INTO v_currency_code
 FROM public.operaciones o
 JOIN public.monedas m ON m.id=o.moneda_id
 WHERE o.id=p_operacion_id;
 IF v_currency_code IS DISTINCT FROM 'USD' THEN
   RAISE EXCEPTION 'LIQUIDATION_CURRENCY_CONVERSION_REQUIRED';
 END IF;$new$;
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'LIQUIDATION_AUTH_ANCHOR_NOT_FOUND'; END IF;
  v_def := replace(v_def,v_old,v_new);
  EXECUTE v_def;

  v_def := pg_get_functiondef('public.confirmar_liquidacion_y_cerrar_operacion(uuid)'::regprocedure);
  v_old := 'v_uid uuid := auth.uid();';
  v_new := 'v_uid uuid := auth.uid();' || chr(10) || '  v_currency_code text;';
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'LIQUIDATION_CLOSE_DECLARATION_ANCHOR_NOT_FOUND'; END IF;
  v_def := replace(v_def,v_old,v_new);

  v_old := $old$  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;$old$;
  v_new := $new$  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  SELECT m.codigo INTO v_currency_code
  FROM public.operaciones o
  JOIN public.monedas m ON m.id=o.moneda_id
  WHERE o.id=p_operacion_id;
  IF v_currency_code IS DISTINCT FROM 'USD' THEN
    RAISE EXCEPTION 'LIQUIDATION_CURRENCY_CONVERSION_REQUIRED';
  END IF;$new$;
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'LIQUIDATION_CLOSE_AUTH_ANCHOR_NOT_FOUND'; END IF;
  v_def := replace(v_def,v_old,v_new);
  EXECUTE v_def;
END
$migration$;
