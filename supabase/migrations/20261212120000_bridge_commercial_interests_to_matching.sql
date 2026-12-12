-- Bridge normalized commercial interests into the legacy product capability table
-- consumed by calcular_smart_matches(). The source of truth remains intereses_comerciales;
-- this projection keeps the existing matching engine backward compatible.
CREATE OR REPLACE FUNCTION public.proyectar_interes_comercial_a_producto()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_compra boolean := false;
  v_venta boolean := false;
  v_min numeric;
  v_max numeric;
  v_priority integer;
BEGIN
  IF NEW.activo IS DISTINCT FROM true THEN
    RETURN NEW;
  END IF;

  v_compra := NEW.tipo_operacion = 'COMPRA';
  v_venta := NEW.tipo_operacion = 'VENTA';
  v_min := NEW.cantidad_minima;
  v_max := NEW.cantidad_maxima;
  v_priority := COALESCE(NEW.prioridad, 5);

  -- Serialize concurrent writes for the same legacy company/product pair.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.empresa_id::text || ':' || NEW.producto_id::text, 0));

  UPDATE public.empresas_productos ep
     SET compra = COALESCE(ep.compra, false) OR v_compra,
         venta = COALESCE(ep.venta, false) OR v_venta,
         volumen_minimo = CASE
           WHEN ep.volumen_minimo IS NULL THEN v_min
           WHEN v_min IS NULL THEN ep.volumen_minimo
           ELSE LEAST(ep.volumen_minimo, v_min)
         END,
         volumen_maximo = CASE
           WHEN ep.volumen_maximo IS NULL THEN v_max
           WHEN v_max IS NULL THEN ep.volumen_maximo
           ELSE GREATEST(ep.volumen_maximo, v_max)
         END,
         prioridad = GREATEST(COALESCE(ep.prioridad, 5), v_priority)
   WHERE ep.empresa_id = NEW.empresa_id
     AND ep.producto_id = NEW.producto_id;

  IF NOT FOUND THEN
    INSERT INTO public.empresas_productos
      (empresa_id, producto_id, compra, venta, volumen_minimo, volumen_maximo, prioridad, observaciones)
    VALUES
      (NEW.empresa_id, NEW.producto_id, v_compra, v_venta, v_min, v_max, v_priority,
       'Proyección automática desde intereses_comerciales');
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.proyectar_interes_comercial_a_producto() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_proyectar_interes_comercial_a_producto
  ON public.intereses_comerciales;

CREATE TRIGGER trg_proyectar_interes_comercial_a_producto
AFTER INSERT OR UPDATE OF empresa_id, producto_id, tipo_operacion, cantidad_minima, cantidad_maxima, prioridad, activo
ON public.intereses_comerciales
FOR EACH ROW
EXECUTE FUNCTION public.proyectar_interes_comercial_a_producto();

COMMENT ON FUNCTION public.proyectar_interes_comercial_a_producto() IS
  'Maintains the legacy empresas_productos compatibility projection for active commercial interests; source of truth remains intereses_comerciales.';
