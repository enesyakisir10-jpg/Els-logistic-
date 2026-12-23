CREATE OR REPLACE FUNCTION public.get_my_vehicle_loyalty()
RETURNS TABLE (
    vehicle_id uuid,
    plate_number text,
    completed_load_count integer,
    progress_count integer,
    is_eligible boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_company_id uuid;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Giriş yapmanız gerekiyor.';
    END IF;

    IF public.current_app_role() = 'carrier' THEN
        SELECT c.id
        INTO v_company_id
        FROM public.carrier_companies c
        JOIN public.profiles p ON p.id = c.owner_profile_id
        WHERE c.owner_profile_id = auth.uid()
          AND c.approval_status = 'approved'
          AND p.role = 'carrier'
          AND p.active = true;

        IF v_company_id IS NULL THEN
            RAISE EXCEPTION 'Onaylı taşıyıcı firma bulunamadı.';
        END IF;

        RETURN QUERY
        SELECT
            v.id,
            v.plate_number,
            COUNT(l.id)::integer,
            LEAST(COUNT(l.id), 20)::integer,
            COUNT(l.id) >= 20
        FROM public.vehicles v
        LEFT JOIN public.loads l
            ON l.vehicle_id = v.id
           AND l.status IN (
               'delivered'::public.load_status,
               'completed'::public.load_status
           )
        WHERE v.company_id = v_company_id
        GROUP BY v.id, v.plate_number
        ORDER BY v.plate_number;

    ELSIF public.current_app_role() = 'driver' THEN
        RETURN QUERY
        SELECT
            v.id,
            v.plate_number,
            COUNT(l.id)::integer,
            LEAST(COUNT(l.id), 20)::integer,
            COUNT(l.id) >= 20
        FROM public.drivers d
        JOIN public.vehicles v ON v.id = d.vehicle_id
        LEFT JOIN public.loads l
            ON l.vehicle_id = v.id
           AND l.status IN (
               'delivered'::public.load_status,
               'completed'::public.load_status
           )
        WHERE d.profile_id = auth.uid()
          AND d.active = true
        GROUP BY v.id, v.plate_number;

    ELSE
        RAISE EXCEPTION 'Bu işlem için yetkiniz yok.';
    END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_vehicle_loyalty() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_vehicle_loyalty() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_my_vehicle_loyalty() TO authenticated;
