CREATE OR REPLACE FUNCTION public.remove_expired_carrier_offer(p_load_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_company_id uuid;
BEGIN
    IF (SELECT public.current_app_role()) IS DISTINCT FROM 'carrier' THEN
        RAISE EXCEPTION 'Bu işlem yalnızca taşıyıcı hesapları içindir.';
    END IF;

    SELECT cc.id
    INTO v_company_id
    FROM public.carrier_companies cc
    JOIN public.profiles p ON p.id = cc.owner_profile_id
    WHERE p.id = (SELECT auth.uid())
      AND p.active = true
      AND cc.approval_status = 'approved';

    IF v_company_id IS NULL THEN
        RAISE EXCEPTION 'Onaylı taşıyıcı firma bulunamadı.';
    END IF;

    UPDATE public.loads
    SET
        carrier_company_id = NULL,
        carrier_offer_status = 'not_offered',
        carrier_offer_deadline = NULL
    WHERE id = p_load_id
      AND carrier_company_id = v_company_id
      AND carrier_offer_status = 'pending'
      AND carrier_offer_deadline IS NOT NULL
      AND carrier_offer_deadline <= now()
      AND status NOT IN (
          'delivered'::public.load_status,
          'completed'::public.load_status,
          'cancelled'::public.load_status
      );

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Teklif bulunamadı, süresi dolmamış veya kaldırma koşulları sağlanmıyor.';
    END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.remove_expired_carrier_offer(uuid)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.remove_expired_carrier_offer(uuid)
TO authenticated;
