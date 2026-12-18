-- The platform's active payment policy is bank transfer only.
-- Preserve the catalog row used by the application and remove legacy alternatives
-- only when no company preference references them.
DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.formas_pago fp
    JOIN public.empresas_preferencias ep ON ep.forma_pago_id = fp.id
    WHERE lower(trim(fp.nombre)) <> 'transferencia bancaria'
  ) THEN
    RAISE EXCEPTION 'PAYMENT_METHODS_STILL_REFERENCED: review company preferences before cleanup';
  END IF;

  DELETE FROM public.formas_pago
  WHERE lower(trim(nombre)) <> 'transferencia bancaria';

  IF NOT EXISTS (
    SELECT 1 FROM public.formas_pago
    WHERE lower(trim(nombre)) = 'transferencia bancaria'
  ) THEN
    INSERT INTO public.formas_pago(nombre) VALUES ('Transferencia Bancaria');
  END IF;
END
$migration$;
