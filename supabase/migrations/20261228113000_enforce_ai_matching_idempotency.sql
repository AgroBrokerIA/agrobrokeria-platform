-- Enforce one Smart Match per publication and buyer, and one generated
-- SMART_MATCH opportunity per publication and buyer. Existing rows are preserved.
-- Preflight duplicate checks are intentionally performed before applying this migration.

CREATE UNIQUE INDEX IF NOT EXISTS smart_matches_publicacion_buyer_uidx
  ON public.smart_matches (publicacion_id, buyer_company_id)
  WHERE publicacion_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ai_opportunities_smart_match_uidx
  ON public.ai_opportunities (offer_id, buyer_company_id, opportunity_type)
  WHERE opportunity_type = 'SMART_MATCH'
    AND offer_id IS NOT NULL
    AND buyer_company_id IS NOT NULL;
