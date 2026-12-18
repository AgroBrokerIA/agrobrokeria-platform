-- Backfill product catalog links for historical market quotes without altering price history.
UPDATE public.market_quotes AS quote
SET product_id = mapping.product_id
FROM public.commodity_product_map AS mapping
WHERE quote.product_id IS NULL
  AND quote.commodity_id = mapping.commodity_id
  AND mapping.product_id IS NOT NULL;
