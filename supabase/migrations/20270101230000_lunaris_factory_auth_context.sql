BEGIN;
CREATE OR REPLACE FUNCTION public.get_my_factory_context()
RETURNS TABLE (factory_company_id uuid, company_name text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO ''
AS $$
SELECT fc.id, fc.company_name
FROM public.factory_members fm
JOIN public.factory_companies fc ON fc.id = fm.factory_company_id
WHERE fm.user_id = auth.uid() AND fm.active = true AND fc.active = true
LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_my_factory_context() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_factory_context() TO authenticated;
COMMIT;
