-- Remove two redundant permissive policies without changing effective access.
-- The owner policy already includes the platform-admin branch.
DROP POLICY IF EXISTS account_onboarding_admin_select ON public.account_onboarding;

-- A permissive INSERT policy with WITH CHECK (false) grants no rows and is
-- redundant beside the narrowly scoped own-login policy.
DROP POLICY IF EXISTS auditoria_insert_none ON public.auditoria;
