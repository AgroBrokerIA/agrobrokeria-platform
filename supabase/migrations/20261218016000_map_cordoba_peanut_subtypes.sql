-- Map Córdoba peanut quotations to the exact catalog subtype stated by the source.
UPDATE public.market_quotes
SET product_id = CASE
  WHEN lower(coalesce(payload->>'product','')) IN ('maní runner','mani runner') THEN 15
  WHEN lower(coalesce(payload->>'product','')) IN ('maní industria','mani industria') THEN 17
  ELSE product_id
END
WHERE product_id IS NULL
  AND commodity_id = (SELECT id FROM public.commodities WHERE codigo='MANI' LIMIT 1)
  AND lower(coalesce(payload->>'product','')) IN ('maní runner','mani runner','maní industria','mani industria');
