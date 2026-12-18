-- Mercado Pago is not an enabled payment method for AgroBrokerIA.
-- Remove only the disabled provider configuration after verifying no transactions reference it.
DO $migration$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.integraciones_pago i
    JOIN public.transacciones_pago_externo t ON t.integracion_id = i.id
    WHERE upper(i.proveedor) = 'MERCADOPAGO'
  ) THEN
    RAISE EXCEPTION 'MERCADOPAGO_HAS_HISTORICAL_TRANSACTIONS: keep disabled configuration for audit';
  END IF;

  IF EXISTS (SELECT 1 FROM public.mercadopago_conexiones)
     OR EXISTS (SELECT 1 FROM public.mercadopago_oauth_states) THEN
    RAISE EXCEPTION 'MERCADOPAGO_CONNECTION_STATE_EXISTS: review before removal';
  END IF;

  DELETE FROM public.integraciones_pago
  WHERE upper(proveedor) = 'MERCADOPAGO'
    AND habilitado IS FALSE;
END
$migration$;
