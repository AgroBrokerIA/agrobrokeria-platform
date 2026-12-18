-- Preserve malformed source rows for audit, but prevent them from being presented as valid market prices.
UPDATE public.market_quotes AS quote
SET status = 'INVALID'
WHERE quote.price <= 0
   OR (
     quote.source = 'Bolsa de Cereales y Productos de Bahía Blanca'
     AND quote.currency = 'ARS'
     AND (
       EXISTS (
         SELECT 1
         FROM jsonb_array_elements_text(quote.payload->'raw_cells') AS cell
         WHERE cell ILIKE '%us/TON%'
       )
       OR (
         quote.price < 1000
         AND EXISTS (
           SELECT 1
           FROM jsonb_array_elements_text(quote.payload->'raw_cells') AS cell
           WHERE cell ~ '^[0-9]{1,3}[.][0-9]{3}$'
         )
       )
     )
   );
