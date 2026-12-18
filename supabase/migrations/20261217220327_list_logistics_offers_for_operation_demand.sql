-- Return only the public, operational fields needed to match a freight offer
-- to an operation-linked demand. The transportistas table intentionally keeps
-- its row-level SELECT policy private to the owner and platform administrators.

CREATE OR REPLACE FUNCTION public.listar_ofertas_logistica_para_demanda(p_demanda_id uuid)
RETURNS TABLE (
  id uuid,
  empresa_transportista_id uuid,
  empresa_transportista text,
  cantidad_camiones integer,
  ubicacion_actual text,
  destino_solicitado text,
  fecha_disponibilidad date,
  tipo_carroceria text,
  observaciones text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $function$
DECLARE
  v_operacion_id uuid;
  v_empresa_dadora_id uuid;
  v_tipo_carroceria text;
  v_fecha_requerida date;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticación requerida.';
  END IF;

  SELECT d.operacion_id, d.empresa_dadora_id, d.tipo_carroceria, d.fecha_requerida
    INTO v_operacion_id, v_empresa_dadora_id, v_tipo_carroceria, v_fecha_requerida
  FROM public.demandas_logistica d
  WHERE d.id = p_demanda_id
    AND d.estado IN ('PUBLICADA', 'PARCIAL');

  IF NOT FOUND OR v_operacion_id IS NULL THEN
    RAISE EXCEPTION 'La demanda no existe, no está disponible o no está vinculada a una operación.';
  END IF;

  IF NOT public.usuario_puede_gestionar_logistica_operacion(v_operacion_id) THEN
    RAISE EXCEPTION 'No autorizado para consultar ofertas de esta operación.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.operacion_participantes op
    WHERE op.operacion_id = v_operacion_id
      AND op.empresa_id = v_empresa_dadora_id
  ) THEN
    RAISE EXCEPTION 'La empresa dadora debe ser participante de la operación.';
  END IF;

  RETURN QUERY
  SELECT
    o.id,
    o.empresa_transportista_id,
    e.razon_social::text,
    o.cantidad_camiones,
    o.ubicacion_actual,
    o.destino_solicitado,
    o.fecha_disponibilidad,
    o.tipo_carroceria,
    o.observaciones
  FROM public.ofertas_logistica o
  JOIN public.transportistas t
    ON t.id = o.transportista_id
   AND t.empresa_id = o.empresa_transportista_id
  JOIN public.empresas e
    ON e.id = o.empresa_transportista_id
   AND e.activa IS TRUE
  WHERE o.estado = 'PUBLICADA'
    AND o.cantidad_camiones > 0
    AND o.empresa_transportista_id <> v_empresa_dadora_id
    AND t.verificacion_estado = 'VERIFICADO'
    AND t.activo IS TRUE
    AND (nullif(trim(v_tipo_carroceria), '') IS NULL OR upper(trim(o.tipo_carroceria)) = upper(trim(v_tipo_carroceria)))
    AND (v_fecha_requerida IS NULL OR o.fecha_disponibilidad IS NULL OR o.fecha_disponibilidad <= v_fecha_requerida)
  ORDER BY
    CASE WHEN lower(coalesce(o.tipo_carroceria, '')) = lower(coalesce(v_tipo_carroceria, '')) THEN 0 ELSE 1 END,
    o.fecha_disponibilidad ASC,
    e.razon_social ASC;
END;
$function$;

REVOKE ALL ON FUNCTION public.listar_ofertas_logistica_para_demanda(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_ofertas_logistica_para_demanda(uuid) TO authenticated;

COMMENT ON FUNCTION public.listar_ofertas_logistica_para_demanda(uuid) IS
  'Lists only active, verified, body-type-compatible transport offers available by the demand date from companies other than the dadora. Does not expose private transportista profile fields.';
