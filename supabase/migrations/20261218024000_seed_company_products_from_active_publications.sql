-- Seed the company product profile from explicitly published offers/demands.
-- This records only the direction actually published and leaves volume bounds unset.
INSERT INTO public.empresas_productos (
  empresa_id, producto_id, compra, venta, prioridad, observaciones
)
SELECT
  p.empresa_id,
  p.producto_id,
  bool_or(upper(p.tipo) IN ('COMPRA','DEMANDA')) AS compra,
  bool_or(upper(p.tipo) IN ('VENTA','OFERTA')) AS venta,
  5 AS prioridad,
  'Derivado automáticamente de publicaciones activas; revisar y completar el perfil comercial.' AS observaciones
FROM public.publicaciones p
WHERE p.estado = 'PUBLICADA'
  AND p.empresa_id IS NOT NULL
  AND p.producto_id IS NOT NULL
GROUP BY p.empresa_id,p.producto_id
HAVING NOT EXISTS (
  SELECT 1
  FROM public.empresas_productos existing
  WHERE existing.empresa_id=p.empresa_id
    AND existing.producto_id=p.producto_id
);
