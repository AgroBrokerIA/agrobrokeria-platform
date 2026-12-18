-- Complete the two global status labels for the supported UI languages
-- that already have local navigation catalogs.
INSERT INTO public.traducciones_ui (clave, idioma, texto, version)
SELECT v.clave, v.idioma, v.texto, 1
FROM (VALUES
  ('platform','ru','ПЛАТФОРМА'),
  ('status.operativo','ru','Рынок работает'),
  ('platform','hi','प्लेटफ़ॉर्म'),
  ('status.operativo','hi','बाज़ार सक्रिय है'),
  ('platform','zh','平台'),
  ('status.operativo','zh','市场运行正常')
) AS v(clave,idioma,texto)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.traducciones_ui existing
  WHERE existing.clave=v.clave
    AND existing.idioma=v.idioma
    AND existing.version=1
);
