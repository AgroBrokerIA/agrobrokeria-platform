-- Give the ARCA verification Edge Function its own Vault-backed cron credential.
-- Reuse the already-managed global cron secret without exposing its value in Git.
DO $$
DECLARE
  v_secret text;
  v_job_id bigint;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM vault.secrets
    WHERE name = 'agrobrokeria_verificaciones_cron_secret'
  ) THEN
    SELECT decrypted_secret
      INTO v_secret
    FROM vault.decrypted_secrets
    WHERE name = 'agrobrokeria_market_sync_cron_secret';

    IF v_secret IS NULL OR v_secret = '' THEN
      RAISE EXCEPTION 'AGROBROKERIA_MARKET_CRON_SECRET_NOT_FOUND';
    END IF;

    PERFORM vault.create_secret(
      v_secret,
      'agrobrokeria_verificaciones_cron_secret',
      'Shared cron credential for the ARCA verification Edge Function.'
    );
  END IF;

  CREATE OR REPLACE FUNCTION public.validar_cron_secret_verificaciones(p_token text)
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path = public, vault, pg_temp
  AS $function$
    SELECT p_token IS NOT NULL
       AND p_token <> ''
       AND EXISTS (
         SELECT 1
         FROM vault.decrypted_secrets s
         WHERE s.name = 'agrobrokeria_verificaciones_cron_secret'
           AND s.decrypted_secret = p_token
       );
  $function$;

  REVOKE ALL ON FUNCTION public.validar_cron_secret_verificaciones(text) FROM PUBLIC, anon, authenticated;
  GRANT EXECUTE ON FUNCTION public.validar_cron_secret_verificaciones(text) TO service_role;

  SELECT jobid INTO v_job_id
  FROM cron.job
  WHERE jobname = 'agrobrokeria-verificaciones-sync-weekdays'
  LIMIT 1;

  IF v_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_job_id);
  END IF;

  PERFORM cron.schedule(
    'agrobrokeria-verificaciones-sync-weekdays',
    '30 12 * * 1-5',
    $command$
      SELECT net.http_post(
        url := 'https://hlviozkqskdhdaykgtis.supabase.co/functions/v1/verificaciones-sync',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'apikey', 'sb_publishable_BhyO13dKEl8i4ZnH0ONSrg_hIUUTh_l',
          'Authorization', 'Bearer ' || (
            SELECT decrypted_secret FROM vault.decrypted_secrets
            WHERE name = 'agrobrokeria_verificaciones_cron_secret'
          ),
          'x-cron-secret', (
            SELECT decrypted_secret FROM vault.decrypted_secrets
            WHERE name = 'agrobrokeria_verificaciones_cron_secret'
          )
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 55000
      );
    $command$
  );
END
$$;

COMMENT ON FUNCTION public.validar_cron_secret_verificaciones(text) IS
  'Validates the ARCA verification cron bearer token against Supabase Vault. Executable only by service_role.';
