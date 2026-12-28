-- Run Smart Match when a publication becomes PUBLICADA or ACTIVA.
-- The trigger function already accepts both states and retains auth/ownership checks.
DROP TRIGGER IF EXISTS trg_procesar_smart_match_publicacion ON public.publicaciones;

CREATE TRIGGER trg_procesar_smart_match_publicacion
AFTER INSERT OR UPDATE OF estado ON public.publicaciones
FOR EACH ROW
WHEN (upper(trim(NEW.estado::text)) IN ('PUBLICADA', 'ACTIVA'))
EXECUTE FUNCTION public.trigger_procesar_smart_match_publicacion();
