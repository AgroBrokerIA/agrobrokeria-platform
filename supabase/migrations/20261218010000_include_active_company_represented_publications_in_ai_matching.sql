-- Include publications represented by the authenticated user's active company.
-- Access is limited to active company membership and an approved internal/legal mapping.
CREATE OR REPLACE FUNCTION public.publicaciones_propias_ids()
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = 'public', 'pg_temp'
AS $function$
  SELECT DISTINCT p.id
  FROM public.publicaciones p
  LEFT JOIN public.empresas e ON e.id = p.empresa_id
  LEFT JOIN public.cuentas c ON c.id = e.cuenta_id
  LEFT JOIN public.profiles account_profile ON lower(account_profile.email) = lower(c.email)
  WHERE p.publicador_profile_id = auth.uid()
     OR account_profile.id = auth.uid()
     OR EXISTS (
       SELECT 1
       FROM public.profiles current_profile
       JOIN public.company_users membership
         ON membership.profile_id = current_profile.id
        AND membership.company_id = current_profile.active_company_id
        AND membership.activo IS TRUE
       JOIN public.company_empresa_map mapping
         ON mapping.company_id = current_profile.active_company_id
        AND (mapping.verified IS TRUE OR mapping.match_method = 'platform_internal')
       WHERE current_profile.id = auth.uid()
         AND (
           p.empresa_id = mapping.empresa_id
           OR p.intermediario_empresa_id = mapping.empresa_id
         )
     );
$function$;
