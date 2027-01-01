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

    SELECT COALESCE(
        jsonb_agg(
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
                'initial_factory_price', f.initial_factory_price,
                'current_factory_price', f.current_factory_price,
                'agreed_factory_price', f.agreed_factory_price,
                'carrier_offer_price', f.carrier_offer_price,
                'status', f.status,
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
                    SELECT COALESCE(
                        jsonb_agg(
                            jsonb_build_object(
                                'id', h.id,
                                'offered_by', h.offered_by,
                                'offered_by_user_id', h.offered_by_user_id,
                                'offered_price', h.offered_price,
                                'created_at', h.created_at
                            )
                            ORDER BY h.created_at ASC
                        ),
                        '[]'::jsonb
                    )
                    FROM public.lunaris_freight_price_history h
                    WHERE h.freight_load_id = f.id
                )
            )
            ORDER BY f.created_at DESC
        ),
        '[]'::jsonb
    )
    INTO v_result
    FROM public.lunaris_freight_loads f
    JOIN public.factory_companies fc ON fc.id = f.factory_company_id
    LEFT JOIN public.carrier_companies cc
        ON cc.id = f.accepted_carrier_company_id;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_get_lunaris_freight_loads() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_get_lunaris_freight_loads() TO authenticated;

COMMIT;
