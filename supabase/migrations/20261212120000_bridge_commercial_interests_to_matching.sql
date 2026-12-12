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
  v_compra boolean;
  v_venta boolean;
  v_min numeric;
  v_max numeric;
  v_prioridad integer;
  v_marker constant text := 'AUTO_INTERESES_COMERCIALES';
  v_managed_id uuid;
BEGIN
  IF p_empresa_id IS NULL OR p_producto_id IS NULL THEN
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_empresa_id::text || ':' || p_producto_id::text, 0)
  );

  SELECT
    COALESCE(bool_or(ic.tipo_operacion = 'COMPRA'), false),
    COALESCE(bool_or(ic.tipo_operacion = 'VENTA'), false),
    min(ic.cantidad_minima),
    max(ic.cantidad_maxima),
    max(COALESCE(ic.prioridad, 5))
  INTO v_compra, v_venta, v_min, v_max, v_prioridad
  FROM public.intereses_comerciales ic
  WHERE ic.empresa_id = p_empresa_id
    AND ic.producto_id = p_producto_id
    AND ic.activo IS TRUE;

  SELECT ep.id INTO v_managed_id
  FROM public.empresas_productos ep
  WHERE ep.empresa_id = p_empresa_id
    AND ep.producto_id = p_producto_id
    AND ep.observaciones = v_marker
  ORDER BY ep.creado_en NULLS LAST, ep.id
  LIMIT 1;

  IF NOT v_compra AND NOT v_venta THEN
    IF v_managed_id IS NOT NULL THEN
      DELETE FROM public.empresas_productos WHERE id = v_managed_id;
    END IF;
    RETURN;
  END IF;

  -- Never overwrite a manually maintained capability row.
  IF v_managed_id IS NULL AND EXISTS (
    SELECT 1 FROM public.empresas_productos ep
    WHERE ep.empresa_id = p_empresa_id AND ep.producto_id = p_producto_id
  ) THEN
    RETURN;
  END IF;

  IF v_managed_id IS NOT NULL THEN
    UPDATE public.empresas_productos
       SET compra = v_compra,
           venta = v_venta,
           volumen_minimo = v_min,
           volumen_maximo = v_max,
           prioridad = COALESCE(v_prioridad, 5)
     WHERE id = v_managed_id;
  ELSE
    INSERT INTO public.empresas_productos
      (empresa_id, producto_id, compra, venta, volumen_minimo, volumen_maximo, prioridad, observaciones)
    VALUES
      (p_empresa_id, p_producto_id, v_compra, v_venta, v_min,
       v_max, COALESCE(v_prioridad, 5), v_marker);
  END IF;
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

COMMENT ON FUNCTION public.recalcular_capacidad_producto_desde_intereses(uuid, integer) IS
  'Rebuilds only the bridge-owned empresas_productos projection from active intereses_comerciales; preserves manual capability rows.';
