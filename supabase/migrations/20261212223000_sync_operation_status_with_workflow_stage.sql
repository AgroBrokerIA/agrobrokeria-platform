-- Keep the denormalized operation status aligned with its current workflow stage.
-- The existing trigger already calls this helper on workflow insert/stage changes.
-- Preserve explicit cancellation states and never alter workflow gates or history.

CREATE OR REPLACE FUNCTION public.sincronizar_estado_operacion_desde_workflow()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_orden integer;
  v_estado text;
BEGIN
  SELECT we.orden
    INTO v_orden
  FROM public.workflow_etapas we
  WHERE we.id = NEW.etapa_actual_id
    AND we.workflow_id = NEW.workflow_id;

  IF v_orden IS NULL THEN
    RETURN NEW;
  END IF;

  v_estado := CASE
    WHEN v_orden = 1 THEN NULL -- preserve the initial ACEPTADA/NEGOCIACION state
    WHEN v_orden BETWEEN 2 AND 3 THEN 'NEGOCIACION'
    WHEN v_orden BETWEEN 4 AND 6 THEN 'EN_CONTRATO'
    WHEN v_orden = 7 THEN 'EN_LOGISTICA'
    WHEN v_orden = 8 THEN 'EN_LIQUIDACION'
    WHEN v_orden >= 9 THEN 'CERRADA'
    ELSE NULL
  END;

  IF v_estado IS NOT NULL THEN
    UPDATE public.operaciones
       SET estado = v_estado,
           actualizada_en = now()
     WHERE id = NEW.operacion_id
       AND upper(coalesce(estado, '')) NOT IN ('CANCELADA', 'CANCELADO')
       AND estado IS DISTINCT FROM v_estado;
  END IF;

  RETURN NEW;
END;
$function$;

-- Keep this helper internal: it is invoked by the database trigger, not by clients.
REVOKE ALL ON FUNCTION public.sincronizar_estado_operacion_desde_workflow()
  FROM PUBLIC, anon, authenticated;

-- Repair existing rows whose stored status no longer matches their latest workflow.
WITH etapa_actual AS (
  SELECT DISTINCT ON (ow.operacion_id)
         ow.operacion_id,
         we.orden
  FROM public.operacion_workflow ow
  JOIN public.workflow_etapas we
    ON we.id = ow.etapa_actual_id
   AND we.workflow_id = ow.workflow_id
  ORDER BY ow.operacion_id, ow.creado_en DESC NULLS LAST, ow.id DESC
),
estado_esperado AS (
  SELECT operacion_id,
         CASE
           WHEN orden = 1 THEN NULL -- preserve the initial ACEPTADA/NEGOCIACION state
           WHEN orden BETWEEN 2 AND 3 THEN 'NEGOCIACION'
           WHEN orden BETWEEN 4 AND 6 THEN 'EN_CONTRATO'
           WHEN orden = 7 THEN 'EN_LOGISTICA'
           WHEN orden = 8 THEN 'EN_LIQUIDACION'
           WHEN orden >= 9 THEN 'CERRADA'
           ELSE NULL
         END AS estado
  FROM etapa_actual
)
UPDATE public.operaciones o
   SET estado = e.estado,
       actualizada_en = now()
  FROM estado_esperado e
 WHERE e.operacion_id = o.id
   AND e.estado IS NOT NULL
   AND upper(coalesce(o.estado, '')) NOT IN ('CANCELADA', 'CANCELADO')
   AND o.estado IS DISTINCT FROM e.estado;

COMMENT ON FUNCTION public.sincronizar_estado_operacion_desde_workflow() IS
  'Synchronizes operaciones.estado with the latest workflow stage while preserving cancellation states.';
