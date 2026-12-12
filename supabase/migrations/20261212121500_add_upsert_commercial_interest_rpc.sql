-- Idempotent write API for catalog-backed commercial interests.
CREATE OR REPLACE FUNCTION public.guardar_interes_comercial(
  p_company_id uuid,
  p_producto_id integer,
  p_tipo_operacion text,
  p_cantidad_minima numeric DEFAULT NULL,
  p_cantidad_maxima numeric DEFAULT NULL,
  p_precio_objetivo numeric DEFAULT NULL,
  p_moneda_id integer DEFAULT NULL,
  p_provincia text DEFAULT NULL,
  p_localidad text DEFAULT NULL,
  p_puerto text DEFAULT NULL,
  p_incoterm_id integer DEFAULT NULL,
  p_prioridad integer DEFAULT 5
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_legacy_empresa_id uuid;
  v_mapping_count integer;
  v_interest_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF p_company_id IS NULL OR p_producto_id IS NULL THEN RAISE EXCEPTION 'REQUIRED_FIELDS_MISSING'; END IF;
  IF p_tipo_operacion IS NULL OR p_tipo_operacion NOT IN ('COMPRA','VENTA') THEN
    RAISE EXCEPTION 'INVALID_TIPO_OPERACION';
  END IF;
  IF (p_cantidad_minima IS NOT NULL AND p_cantidad_minima < 0)
     OR (p_cantidad_maxima IS NOT NULL AND p_cantidad_maxima < 0)
     OR (p_precio_objetivo IS NOT NULL AND p_precio_objetivo < 0) THEN
    RAISE EXCEPTION 'INVALID_NEGATIVE_COMMERCIAL_VALUE';
  END IF;
  IF p_cantidad_minima IS NOT NULL AND p_cantidad_maxima IS NOT NULL
     AND p_cantidad_minima > p_cantidad_maxima THEN
    RAISE EXCEPTION 'INVALID_QUANTITY_RANGE';
  END IF;
  IF p_prioridad IS NULL OR p_prioridad < 0 OR p_prioridad > 10 THEN
    RAISE EXCEPTION 'INVALID_PRIORITY';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.active_company_id = p_company_id
  ) THEN RAISE EXCEPTION 'ACTIVE_COMPANY_REQUIRED'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.company_users cu
    WHERE cu.company_id = p_company_id AND cu.profile_id = auth.uid() AND cu.activo IS TRUE
  ) THEN RAISE EXCEPTION 'COMPANY_MEMBERSHIP_REQUIRED'; END IF;

  SELECT count(*), min(m.empresa_id::text)::uuid
    INTO v_mapping_count, v_legacy_empresa_id
  FROM public.company_empresa_map m
  JOIN public.empresas e ON e.id = m.empresa_id AND e.activa IS TRUE
  WHERE m.company_id = p_company_id;

  IF v_mapping_count = 0 THEN
    RAISE EXCEPTION 'COMPANY_LEGACY_MAPPING_MISSING_OR_INACTIVE';
  ELSIF v_mapping_count > 1 THEN
    RAISE EXCEPTION 'COMPANY_LEGACY_MAPPING_AMBIGUOUS';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.productos WHERE id = p_producto_id AND activo IS TRUE) THEN
    RAISE EXCEPTION 'PRODUCT_NOT_ACTIVE';
  END IF;
  IF p_moneda_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.monedas WHERE id = p_moneda_id) THEN
    RAISE EXCEPTION 'CURRENCY_NOT_FOUND';
  END IF;
  IF p_incoterm_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.incoterms WHERE id = p_incoterm_id) THEN
    RAISE EXCEPTION 'INCOTERM_NOT_FOUND';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    v_legacy_empresa_id::text || ':' || p_producto_id::text || ':' || p_tipo_operacion, 0
  ));

  SELECT ic.id INTO v_interest_id
  FROM public.intereses_comerciales ic
  WHERE ic.empresa_id = v_legacy_empresa_id
    AND ic.producto_id = p_producto_id
    AND ic.tipo_operacion = p_tipo_operacion
  ORDER BY ic.creado_en DESC NULLS LAST, ic.id
  LIMIT 1
  FOR UPDATE;

  IF v_interest_id IS NULL THEN
    INSERT INTO public.intereses_comerciales (
      empresa_id, producto_id, tipo_operacion, cantidad_minima, cantidad_maxima,
      precio_objetivo, moneda_id, provincia, localidad, puerto, incoterm_id, prioridad, activo
    ) VALUES (
      v_legacy_empresa_id, p_producto_id, p_tipo_operacion, p_cantidad_minima, p_cantidad_maxima,
      p_precio_objetivo, p_moneda_id, nullif(trim(p_provincia), ''), nullif(trim(p_localidad), ''),
      nullif(trim(p_puerto), ''), p_incoterm_id, p_prioridad, true
    ) RETURNING id INTO v_interest_id;
  ELSE
    UPDATE public.intereses_comerciales
       SET cantidad_minima = p_cantidad_minima,
           cantidad_maxima = p_cantidad_maxima,
           precio_objetivo = p_precio_objetivo,
           moneda_id = p_moneda_id,
           provincia = nullif(trim(p_provincia), ''),
           localidad = nullif(trim(p_localidad), ''),
           puerto = nullif(trim(p_puerto), ''),
           incoterm_id = p_incoterm_id,
           prioridad = p_prioridad,
           activo = true
     WHERE id = v_interest_id;
  END IF;

  RETURN v_interest_id;
END;
$$;

REVOKE ALL ON FUNCTION public.guardar_interes_comercial(uuid,integer,text,numeric,numeric,numeric,integer,text,text,text,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guardar_interes_comercial(uuid,integer,text,numeric,numeric,numeric,integer,text,text,text,integer,integer) TO authenticated, service_role;
