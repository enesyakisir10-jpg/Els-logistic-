BEGIN;

DROP FUNCTION IF EXISTS public.get_my_lunaris_freight_loads();

CREATE FUNCTION public.get_my_lunaris_freight_loads()
RETURNS TABLE (
    freight_load_id uuid,
    load_id uuid,
    load_number text,
    pickup_address text,
    pickup_city text,
    delivery_address text,
    delivery_city text,
    cargo_type text,
    cargo_description text,
    tonnage numeric,
    pickup_at timestamptz,
    delivery_at timestamptz,
    carrier_offer_price numeric,
    currency text,
    freight_status text,
    load_status text,
    pickup_country text,
    delivery_country text,
    quickpay_enabled boolean,
    quickpay_price numeric,
    selected_payment_type text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_company_id uuid;
BEGIN
    IF auth.uid() IS NULL OR public.current_app_role() IS DISTINCT FROM 'carrier' THEN
        RAISE EXCEPTION 'Bu işlem yalnızca taşıyıcı hesapları içindir.';
    END IF;

    SELECT cc.id INTO v_company_id
    FROM public.carrier_companies cc
    JOIN public.profiles p ON p.id = cc.owner_profile_id
    WHERE cc.owner_profile_id = auth.uid()
      AND cc.approval_status = 'approved'
      AND p.active = true
      AND p.role = 'carrier'
    LIMIT 1;

    IF v_company_id IS NULL THEN
        RAISE EXCEPTION 'Aktif ve onaylı taşıyıcı firma bulunamadı.';
    END IF;

    RETURN QUERY
    SELECT
        f.id,
        l.id,
        f.load_number,
        CASE
            WHEN f.accepted_carrier_company_id = v_company_id
             AND f.status IN ('assigned', 'completed')
            THEN f.pickup_address
            ELSE f.pickup_city || ', ' || f.pickup_country
        END,
        f.pickup_city,
        CASE
            WHEN f.accepted_carrier_company_id = v_company_id
             AND f.status IN ('assigned', 'completed')
            THEN f.delivery_address
            ELSE f.delivery_city || ', ' || f.delivery_country
        END,
        f.delivery_city,
        f.cargo_type,
        f.cargo_description,
        f.tonnage,
        f.pickup_at,
        f.delivery_at,
        f.carrier_offer_price,
        'EUR'::text,
        f.status,
        l.status::text,
        f.pickup_country,
        f.delivery_country,
        COALESCE(l.quickpay_enabled, false),
        l.quickpay_price,
        l.selected_payment_type
    FROM public.lunaris_freight_loads f
    LEFT JOIN public.loads l ON l.id = f.linked_load_id
    WHERE f.status = 'published'
       OR f.accepted_carrier_company_id = v_company_id
    ORDER BY f.published_at DESC NULLS LAST, f.created_at DESC;
END;
$$;

DROP FUNCTION IF EXISTS public.accept_lunaris_freight_load(uuid);

CREATE FUNCTION public.accept_lunaris_freight_load(
    p_freight_load_id uuid,
    p_payment_option text DEFAULT 'standard'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_company_id uuid;
    v_freight public.lunaris_freight_loads%ROWTYPE;
    v_quickpay_enabled boolean;
    v_quickpay_price numeric;
    v_rows integer;
BEGIN
    IF auth.uid() IS NULL OR public.current_app_role() IS DISTINCT FROM 'carrier' THEN
        RAISE EXCEPTION 'Bu işlem yalnızca taşıyıcı hesapları içindir.';
    END IF;

    IF p_payment_option IS NULL OR p_payment_option NOT IN ('standard', 'quickpay') THEN
        RAISE EXCEPTION 'Geçersiz ödeme tercihi.';
    END IF;

    SELECT cc.id INTO v_company_id
    FROM public.carrier_companies cc
    JOIN public.profiles p ON p.id = cc.owner_profile_id
    WHERE cc.owner_profile_id = auth.uid()
      AND cc.approval_status = 'approved'
      AND p.active = true
      AND p.role = 'carrier'
    LIMIT 1;

    IF v_company_id IS NULL THEN
        RAISE EXCEPTION 'Aktif ve onaylı taşıyıcı firma bulunamadı.';
    END IF;

    SELECT *
    INTO v_freight
    FROM public.lunaris_freight_loads
    WHERE id = p_freight_load_id
    FOR UPDATE;

    IF NOT FOUND
       OR v_freight.status <> 'published'
       OR v_freight.linked_load_id IS NULL THEN
        RAISE EXCEPTION 'Bu Lunaris Freight yükü artık müsait değil.';
    END IF;

    SELECT l.quickpay_enabled, l.quickpay_price
    INTO v_quickpay_enabled, v_quickpay_price
    FROM public.loads l
    WHERE l.id = v_freight.linked_load_id
      AND l.status = 'created'::public.load_status
      AND l.carrier_company_id IS NULL
      AND l.carrier_offer_status = 'pending'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Bağlı taşıma kaydı kabul edilemiyor; işlem geri alındı.';
    END IF;

    IF p_payment_option = 'quickpay'
       AND (
           COALESCE(v_quickpay_enabled, false) IS NOT TRUE
           OR v_quickpay_price IS NULL
           OR v_quickpay_price <= 0
       ) THEN
        RAISE EXCEPTION 'Bu yük için QuickPay kullanılamıyor.';
    END IF;

    UPDATE public.lunaris_freight_loads
    SET accepted_carrier_company_id = v_company_id,
        status = 'carrier_accepted',
        carrier_accepted_at = now(),
        updated_at = now()
    WHERE id = p_freight_load_id;

    UPDATE public.loads
    SET carrier_company_id = v_company_id,
        carrier_offer_status = 'accepted',
        carrier_responded_at = now(),
        selected_payment_type = p_payment_option
    WHERE id = v_freight.linked_load_id
      AND status = 'created'::public.load_status
      AND carrier_company_id IS NULL
      AND carrier_offer_status = 'pending';

    GET DIAGNOSTICS v_rows = ROW_COUNT;

    IF v_rows <> 1 THEN
        RAISE EXCEPTION 'Bağlı taşıma kaydı kabul edilemiyor; işlem geri alındı.';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_lunaris_freight_loads()
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.accept_lunaris_freight_load(uuid, text)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_my_lunaris_freight_loads()
TO authenticated;

GRANT EXECUTE ON FUNCTION public.accept_lunaris_freight_load(uuid, text)
TO authenticated;

COMMIT;
