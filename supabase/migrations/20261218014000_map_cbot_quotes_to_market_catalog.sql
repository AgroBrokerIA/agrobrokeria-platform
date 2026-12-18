-- Link CBOT futures history to the platform's canonical product catalog.
-- Preserve original symbol, price, unit, currency and quote history.
WITH symbol_products(symbol,product_id) AS (
  VALUES
    ('ZS=F',2),   -- Soybeans
    ('ZC=F',1),   -- Corn
    ('ZW=F',3),   -- Wheat
    ('ZO=F',7),   -- Oats
    ('ZL=F',124), -- Soybean oil
    ('ZM=F',127)  -- Soybean meal
)
UPDATE public.market_quotes AS quote
SET product_id = mapping.product_id,
    commodity_id = coalesce(quote.commodity_id, catalog_map.commodity_id)
FROM symbol_products AS mapping
LEFT JOIN public.commodity_product_map AS catalog_map
  ON catalog_map.product_id = mapping.product_id
WHERE quote.source = 'Yahoo Finance / CBOT'
  AND quote.product_id IS NULL
  AND quote.payload->>'symbol' = mapping.symbol;
