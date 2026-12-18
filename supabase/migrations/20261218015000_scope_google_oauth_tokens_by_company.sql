-- Google Calendar OAuth credentials belong to a company, not globally to the platform.
-- The existing row is company-scoped; preserve it while allowing additional companies.
ALTER TABLE public.google_oauth_tokens
  DROP CONSTRAINT IF EXISTS google_oauth_tokens_provider_key;

ALTER TABLE public.google_oauth_tokens
  ADD CONSTRAINT google_oauth_tokens_company_required
  CHECK (connected_company_id IS NOT NULL AND connected_by IS NOT NULL);

ALTER TABLE public.google_oauth_tokens
  ADD CONSTRAINT google_oauth_tokens_provider_company_key
  UNIQUE (provider, connected_company_id);
