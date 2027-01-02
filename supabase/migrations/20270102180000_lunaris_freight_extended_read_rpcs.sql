BEGIN;

CREATE OR REPLACE FUNCTION public.admin_get_lunaris_freight_loads()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_role text;
    v_result jsonb;
BEGIN
    v_role := public.current_app_role();

    IF v_role = 'staff' THEN
        IF public.has_permission('create_loads') IS DISTINCT FROM true THEN
            RAISE EXCEPTION 'Bu işlem için yetkiniz bulunmuyor.';
        END IF;
    ELSIF v_role IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Bu işlem için yönetici yetkisi gereklidir.';
    END IF;

    SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
            'id', f.id,
            'load_number', f.load_number,
            'factory_company_id', f.factory_company_id,
            'factory_company_name', fc.company_name,
            'pickup_address', f.pickup_address,
            'pickup_city', f.pickup_city,
            'pickup_country', f.pickup_country,
            'delivery_address', f.delivery_address,
            'delivery_city', f.delivery_city,
            'delivery_country', f.delivery_country,
            'cargo_type', f.cargo_type,
            'cargo_description', f.cargo_description,
            'tonnage', f.tonnage,
            'pickup_at', f.pickup_at,
            'delivery_at', f.delivery_at,
            'customs_location', f.customs_location,
            'factory_payment_due_at', f.factory_payment_due_at,
            'pickup_customs_location', f.pickup_customs_location,
            'delivery_customs_location', f.delivery_customs_location,
            'vehicle_type', f.vehicle_type,
            'required_capacity_tons', f.required_capacity_tons,
            'required_length_mm', f.required_length_mm,
            'required_width_mm', f.required_width_mm,
            'required_height_mm', f.required_height_mm,
            'required_pallet_capacity', f.required_pallet_capacity,
            'initial_factory_price', f.initial_factory_price,
            'current_factory_price', f.current_factory_price,
            'agreed_factory_price', f.agreed_factory_price,
            'carrier_offer_price', f.carrier_offer_price,
            'status', f.status,
            'load_status', l.status::text,
            'negotiation_turn', f.negotiation_turn,
            'accepted_carrier_company_id', f.accepted_carrier_company_id,
            'accepted_carrier_company_name', cc.company_name,
            'linked_load_id', f.linked_load_id,
            'published_at', f.published_at,
            'carrier_accepted_at', f.carrier_accepted_at,
            'assigned_at', f.assigned_at,
            'created_at', f.created_at,
            'updated_at', f.updated_at,
            'price_history', (
                SELECT COALESCE(jsonb_agg(
                    jsonb_build_object(
                        'id', h.id,
                        'offered_by', h.offered_by,
                        'offered_by_user_id', h.offered_by_user_id,
                        'offered_price', h.offered_price,
                        'created_at', h.created_at
                    ) ORDER BY h.created_at ASC
                ), '[]'::jsonb)
                FROM public.lunaris_freight_price_history h
                WHERE h.freight_load_id = f.id
            )
        ) ORDER BY f.created_at DESC
    ), '[]'::jsonb)
    INTO v_result
    FROM public.lunaris_freight_loads f
    JOIN public.factory_companies fc ON fc.id = f.factory_company_id
    LEFT JOIN public.carrier_companies cc ON cc.id = f.accepted_carrier_company_id
    LEFT JOIN public.loads l ON l.id = f.linked_load_id;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_lunaris_freight_loads() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_lunaris_freight_loads() TO authenticated;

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
    selected_payment_type text,
    vehicle_type text,
    required_capacity_tons numeric,
    required_length_mm integer,
    required_width_mm integer,
    required_height_mm integer,
    required_pallet_capacity integer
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
        l.selected_payment_type,
        f.vehicle_type,
        f.required_capacity_tons,
        f.required_length_mm,
        f.required_width_mm,
        f.required_height_mm,
        f.required_pallet_capacity
    FROM public.lunaris_freight_loads f
    LEFT JOIN public.loads l ON l.id = f.linked_load_id
    WHERE f.status = 'published'
       OR f.accepted_carrier_company_id = v_company_id
    ORDER BY f.published_at DESC NULLS LAST, f.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_lunaris_freight_loads() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_lunaris_freight_loads() TO authenticated;

COMMIT;
