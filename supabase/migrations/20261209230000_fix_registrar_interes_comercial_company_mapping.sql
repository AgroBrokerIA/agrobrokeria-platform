-- Fix company-directory UUID vs legacy empresa UUID when registering commercial interests.
-- p_empresa_id is the active company UUID (public.companies.id), as selected by the profile.
-- Persisted commercial interest rows continue to reference public.empresas.id.

CREATE OR REPLACE FUNCTION public.registrar_interes_comercial(
    p_empresa_id uuid,
    p_producto_id integer,
    p_tipo_operacion character varying,
    p_cantidad_minima numeric DEFAULT NULL::numeric,
    p_cantidad_maxima numeric DEFAULT NULL::numeric,
    p_precio_objetivo numeric DEFAULT NULL::numeric,
    p_moneda_id integer DEFAULT NULL::integer,
    p_provincia character varying DEFAULT NULL::character varying,
    p_localidad character varying DEFAULT NULL::character varying,
    p_puerto character varying DEFAULT NULL::character varying,
    p_incoterm_id integer DEFAULT NULL::integer,
    p_prioridad integer DEFAULT 5
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_id uuid;
    v_active_company uuid;
    v_empresa_id uuid;
    v_mapping_count integer;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Usuario no autenticado';
    END IF;

    IF p_empresa_id IS NULL THEN
        RAISE EXCEPTION 'EMPRESA_REQUIRED';
    END IF;

    SELECT p.active_company_id
      INTO v_active_company
      FROM public.profiles p
     WHERE p.id = auth.uid();

    IF v_active_company IS NULL OR v_active_company <> p_empresa_id THEN
        RAISE EXCEPTION 'La empresa indicada no es la empresa activa del usuario';
    END IF;

    IF NOT EXISTS (
        SELECT 1
          FROM public.company_users cu
         WHERE cu.company_id = v_active_company
           AND cu.profile_id = auth.uid()
           AND cu.activo = true
    ) THEN
        RAISE EXCEPTION 'El usuario no pertenece a la empresa indicada';
    END IF;

    SELECT count(*)
      INTO v_mapping_count
      FROM public.company_empresa_map m
     WHERE m.company_id = v_active_company;

    IF v_mapping_count = 0 THEN
        RAISE EXCEPTION 'COMPANY_LEGACY_MAPPING_MISSING';
    ELSIF v_mapping_count > 1 THEN
        RAISE EXCEPTION 'COMPANY_LEGACY_MAPPING_AMBIGUOUS';
    END IF;

    SELECT m.empresa_id
      INTO STRICT v_empresa_id
      FROM public.company_empresa_map m
     WHERE m.company_id = v_active_company;

    IF NOT EXISTS (
        SELECT 1
          FROM public.empresas e
         WHERE e.id = v_empresa_id
           AND e.activa = true
    ) THEN
        RAISE EXCEPTION 'LEGACY_COMPANY_NOT_ACTIVE';
    END IF;

    IF NOT EXISTS (
        SELECT 1
          FROM public.productos
         WHERE id = p_producto_id
           AND activo = true
    ) THEN
        RAISE EXCEPTION 'El producto % no existe o está inactivo', p_producto_id;
    END IF;

    IF p_tipo_operacion IS NULL OR p_tipo_operacion NOT IN ('COMPRA', 'VENTA') THEN
        RAISE EXCEPTION 'INVALID_TIPO_OPERACION';
    END IF;

    IF p_cantidad_minima IS NOT NULL
       AND p_cantidad_maxima IS NOT NULL
       AND p_cantidad_minima > p_cantidad_maxima THEN
        RAISE EXCEPTION 'La cantidad mínima no puede ser mayor que la máxima';
    END IF;

    IF p_prioridad IS NULL OR p_prioridad < 0 OR p_prioridad > 10 THEN
        RAISE EXCEPTION 'La prioridad debe estar entre 0 y 10';
    END IF;

    INSERT INTO public.intereses_comerciales (
        empresa_id, producto_id, tipo_operacion,
        cantidad_minima, cantidad_maxima, precio_objetivo,
        moneda_id, provincia, localidad, puerto,
        incoterm_id, prioridad, activo
    )
    VALUES (
        v_empresa_id, p_producto_id, p_tipo_operacion,
        p_cantidad_minima, p_cantidad_maxima, p_precio_objetivo,
        p_moneda_id, p_provincia, p_localidad, p_puerto,
        p_incoterm_id, p_prioridad, true
    )
    RETURNING id INTO v_id;

    RETURN v_id;
END;
$function$;

-- Keep execution limited to authenticated application users and service role.
REVOKE ALL ON FUNCTION public.registrar_interes_comercial(uuid,integer,character varying,numeric,numeric,numeric,integer,character varying,character varying,character varying,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_interes_comercial(uuid,integer,character varying,numeric,numeric,numeric,integer,character varying,character varying,character varying,integer,integer) TO authenticated, service_role;
