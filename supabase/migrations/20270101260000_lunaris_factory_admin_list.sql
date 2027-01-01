BEGIN;

CREATE OR REPLACE FUNCTION public.admin_get_factory_companies()
RETURNS TABLE (
    id uuid,
    company_name text,
    active boolean,
    member_count bigint,
    created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
    IF public.current_app_role() IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Bu işlem için admin yetkisi gereklidir.';
    END IF;

    RETURN QUERY
    SELECT
        fc.id,
        fc.company_name,
        fc.active,
        COUNT(fm.id) FILTER (WHERE fm.active = true),
        fc.created_at
    FROM public.factory_companies fc
    LEFT JOIN public.factory_members fm
        ON fm.factory_company_id = fc.id
    GROUP BY fc.id
    ORDER BY fc.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_factory_companies() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_factory_companies() TO authenticated;

COMMIT;
