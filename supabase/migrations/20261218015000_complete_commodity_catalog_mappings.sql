-- Add the missing generic peanut entry and complete missing Córdoba quote mappings.
WITH inserted_product AS (
  INSERT INTO public.productos(codigo,nombre,categoria,activo)
  VALUES ('MANI_GENERIC','Maní','Oleaginosa',true)
  ON CONFLICT (codigo) DO UPDATE
    SET nombre=excluded.nombre,categoria=excluded.categoria,activo=true
  RETURNING id
),
mapped_commodity AS (
  INSERT INTO public.commodity_product_map(commodity_id,product_id)
  SELECT c.id,p.id
  FROM public.commodities c
  CROSS JOIN inserted_product p
  WHERE c.codigo='MANI'
  ON CONFLICT (commodity_id,product_id) DO NOTHING
  RETURNING commodity_id,product_id
)
UPDATE public.market_quotes q
SET product_id=coalesce(q.product_id,mp.product_id)
FROM public.commodity_product_map mp
WHERE q.product_id IS NULL
  AND q.commodity_id=mp.commodity_id;

-- Córdoba's Expeller de soja records had no commodity_id in the source parser.
UPDATE public.market_quotes
SET product_id=128
WHERE product_id IS NULL
  AND source='Bolsa de Cereales de Córdoba'
  AND lower(coalesce(payload->>'product',''))='expeller de soja';
