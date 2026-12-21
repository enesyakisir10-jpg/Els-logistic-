CREATE OR REPLACE FUNCTION public.get_my_carrier_completed_loads()
RETURNS TABLE (
    load_id uuid,
    load_number text,
    pickup_address text,
    delivery_address text,
    cargo_type text,
    cargo_description text,
    tonnage numeric,
    pickup_at timestamptz,
    delivery_at timestamptz,
    customs_location text,
    agreed_price numeric,
    currency text,
    status text,
    created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_company_id uuid;
BEGIN
    IF public.current_app_role() <> 'carrier' THEN
        RAISE EXCEPTION 'Bu işlem için taşıyıcı firma yetkisi gereklidir.';
    END IF;

    SELECT cc.id
    INTO v_company_id
    FROM public.carrier_companies AS cc
    JOIN public.profiles AS p
      ON p.id = cc.owner_profile_id
    WHERE p.id = auth.uid()
      AND p.active IS TRUE
      AND cc.approval_status = 'approved'
    LIMIT 1;

    IF v_company_id IS NULL THEN
        RAISE EXCEPTION 'Aktif ve onaylı firma kaydı bulunamadı.';
    END IF;

    RETURN QUERY
    SELECT
        l.id,
        l.load_number::text,
        l.pickup_address,
        l.delivery_address,
        l.cargo_type,
        l.cargo_description,
        l.tonnage,
        l.pickup_at,
        l.delivery_at,
        l.customs_location,
        l.agreed_price,
        l.currency,
        l.status::text,
        l.created_at
    FROM public.loads AS l
    WHERE l.carrier_company_id = v_company_id
      AND l.status IN (
          'delivered'::public.load_status,
          'completed'::public.load_status
      )
    ORDER BY l.delivery_at DESC NULLS LAST, l.created_at DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_carrier_completed_loads() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_carrier_completed_loads() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_my_carrier_completed_loads() TO authenticated;
