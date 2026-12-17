-- Keep the legacy product-capability matcher in sync with normalized commercial interests.
-- intereses_comerciales remains the source of truth. Only rows created by this bridge are
-- maintained or removed; pre-existing manually managed empresas_productos rows are untouched.

CREATE OR REPLACE FUNCTION public.recalcular_capacidad_producto_desde_intereses(
  p_empresa_id uuid,
  p_producto_id integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tipo text;
  v_min numeric;
  v_max numeric;
  v_prioridad integer;
  v_intereses integer;
  v_marker text;
  v_managed_id uuid;
BEGIN
  IF p_empresa_id IS NULL OR p_producto_id IS NULL THEN
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_empresa_id::text || ':' || p_producto_id::text, 0)
  );

  -- Remove the legacy combined projection, if an earlier bridge version created it.
  DELETE FROM public.empresas_productos
  WHERE empresa_id = p_empresa_id
    AND producto_id = p_producto_id
    AND observaciones = 'AUTO_INTERESES_COMERCIALES';

  -- Keep purchase and sale preferences in separate bridge-owned rows. This
  -- preserves independent quantity ranges and never overwrites manual rows.
  FOREACH v_tipo IN ARRAY ARRAY['COMPRA', 'VENTA'] LOOP
    v_marker := 'AUTO_INTERESES_COMERCIALES:' || v_tipo;
    v_managed_id := NULL;

    SELECT
      count(*)::integer,
      min(ic.cantidad_minima),
      max(ic.cantidad_maxima),
      max(COALESCE(ic.prioridad, 5))
    INTO v_intereses, v_min, v_max, v_prioridad
    FROM public.intereses_comerciales ic
    WHERE ic.empresa_id = p_empresa_id
      AND ic.producto_id = p_producto_id
      AND ic.tipo_operacion = v_tipo
      AND ic.activo IS TRUE;

    SELECT ep.id INTO v_managed_id
    FROM public.empresas_productos ep
    WHERE ep.empresa_id = p_empresa_id
      AND ep.producto_id = p_producto_id
      AND ep.observaciones = v_marker
    ORDER BY ep.creado_en NULLS LAST, ep.id
    LIMIT 1;

    IF v_intereses = 0 THEN
      DELETE FROM public.empresas_productos
      WHERE empresa_id = p_empresa_id
        AND producto_id = p_producto_id
        AND observaciones = v_marker;
      CONTINUE;
    END IF;

    IF v_managed_id IS NOT NULL THEN
      UPDATE public.empresas_productos
         SET compra = (v_tipo = 'COMPRA'),
             venta = (v_tipo = 'VENTA'),
             volumen_minimo = v_min,
             volumen_maximo = v_max,
             prioridad = COALESCE(v_prioridad, 5)
       WHERE id = v_managed_id;

      DELETE FROM public.empresas_productos
      WHERE empresa_id = p_empresa_id
        AND producto_id = p_producto_id
        AND observaciones = v_marker
        AND id <> v_managed_id;
    ELSE
      INSERT INTO public.empresas_productos
        (empresa_id, producto_id, compra, venta, volumen_minimo, volumen_maximo, prioridad, observaciones)
      VALUES
        (p_empresa_id, p_producto_id, v_tipo = 'COMPRA', v_tipo = 'VENTA',
         v_min, v_max, COALESCE(v_prioridad, 5), v_marker);
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_recalcular_capacidad_producto_desde_intereses()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM public.recalcular_capacidad_producto_desde_intereses(OLD.empresa_id, OLD.producto_id);
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM public.recalcular_capacidad_producto_desde_intereses(NEW.empresa_id, NEW.producto_id);
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.recalcular_capacidad_producto_desde_intereses(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_recalcular_capacidad_producto_desde_intereses() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_proyectar_interes_comercial_a_producto
  ON public.intereses_comerciales;
DROP TRIGGER IF EXISTS trg_recalcular_capacidad_producto_desde_intereses
  ON public.intereses_comerciales;

CREATE TRIGGER trg_recalcular_capacidad_producto_desde_intereses
AFTER INSERT OR UPDATE OR DELETE
ON public.intereses_comerciales
FOR EACH ROW
EXECUTE FUNCTION public.trg_recalcular_capacidad_producto_desde_intereses();


-- One active commercial preference per company, product and operation.
CREATE UNIQUE INDEX IF NOT EXISTS uq_intereses_comerciales_empresa_producto_tipo
  ON public.intereses_comerciales (empresa_id, producto_id, tipo_operacion);

-- When a bridge row coexists with a manually maintained capability row, use the
-- explicit commercial interest for quantity scoring without mutating manual data.
DO $migration$
DECLARE
  v_definition text;
  v_old text := 'order by ep.prioridad desc nulls last limit 1;';
  v_new text := 'order by case when ep.observaciones like ''AUTO_INTERESES_COMERCIALES:%'' then 1 else 0 end desc, ep.prioridad desc nulls last limit 1;';
BEGIN
  v_definition := pg_get_functiondef('public.calcular_smart_matches(uuid)'::regprocedure);
  IF position(v_old in v_definition) = 0 THEN
    RAISE EXCEPTION 'SMART_MATCH_PREFERENCE_ORDER_ANCHOR_NOT_FOUND';
  END IF;
  v_definition := replace(v_definition, v_old, v_new);
  EXECUTE v_definition;
END;
$migration$;

COMMENT ON FUNCTION public.recalcular_capacidad_producto_desde_intereses(uuid, integer) IS
  'Maintains separate buy/sell empresas_productos projections from active interests; preserves manual capability rows.';
