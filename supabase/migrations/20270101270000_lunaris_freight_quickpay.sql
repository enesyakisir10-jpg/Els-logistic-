BEGIN;

DROP FUNCTION IF EXISTS public.admin_publish_freight_load(uuid);

CREATE FUNCTION public.admin_publish_freight_load(
    p_freight_load_id uuid,
    p_quickpay_enabled boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_role text;
    v_freight public.lunaris_freight_loads%ROWTYPE;
    v_load_id uuid;
    v_quickpay boolean := COALESCE(p_quickpay_enabled, false);
    v_pickup_country text;
    v_delivery_country text;
BEGIN
    v_role := public.current_app_role();

    IF v_role = 'staff' THEN
        IF public.has_permission('create_loads') IS DISTINCT FROM true THEN
            RAISE EXCEPTION 'Bu işlem için yetkiniz bulunmuyor.';
        END IF;
    ELSIF v_role IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Bu işlem için yönetici yetkisi gereklidir.';
    END IF;

    SELECT * INTO v_freight
    FROM public.lunaris_freight_loads
    WHERE id = p_freight_load_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Lunaris Freight yükü bulunamadı.';
    END IF;

    IF v_freight.status <> 'agreed'
       OR v_freight.agreed_factory_price IS NULL
       OR v_freight.carrier_offer_price IS NULL
       OR v_freight.carrier_offer_price <= 0
       OR v_freight.linked_load_id IS NOT NULL THEN
        RAISE EXCEPTION 'Yayınlama için fiyat anlaşması tamamlanmış olmalıdır.';
    END IF;

    v_pickup_country := lower(btrim(v_freight.pickup_country));
    v_delivery_country := lower(btrim(v_freight.delivery_country));

    IF v_quickpay AND (
        v_pickup_country NOT IN (
            'germany','almanya','de',
            'france','fransa','fr',
            'netherlands','hollanda','nl',
            'belgium','belçika','belcika','be',
            'luxembourg','lüxemburg','lu',
            'austria','avusturya','at',
            'switzerland','isviçre','isvicre','ch',
            'italy','italya','it',
            'spain','ispanya','es',
            'portugal','portekiz','pt',
            'united kingdom','uk','birleşik krallık','birlesik krallik','gb',
            'ireland','irlanda','ie',
            'poland','polonya','pl',
            'czechia','çekya','cekya','cz',
            'slovakia','slovakya','sk',
            'hungary','macaristan','hu',
            'romania','romanya','ro',
            'bulgaria','bulgaristan','bg',
            'greece','yunanistan','gr',
            'denmark','danimarka','dk',
            'sweden','isveç','isvec','se',
            'norway','norveç','norvec','no',
            'finland','finlandiya','fi',
            'estonia','estonya','ee',
            'latvia','letonya','lv',
            'lithuania','litvanya','lt',
            'slovenia','slovenya','si',
            'croatia','hırvatistan','hirvatistan','hr',
            'serbia','sırbistan','sirbistan','rs',
            'bosnia and herzegovina','bosna hersek','ba',
            'north macedonia','kuzey makedonya','mk',
            'montenegro','karadağ','karadag','me',
            'albania','arnavutluk','al',
            'ukraine','ukrayna','ua',
            'moldova','md',
            'iceland','izlanda','is'
        )
        OR v_delivery_country NOT IN ('turkey','türkiye','turkiye','tr')
    ) THEN
        RAISE EXCEPTION 'QuickPay yalnızca Avrupa''dan Türkiye''ye gelen yüklerde kullanılabilir.';
    END IF;

    INSERT INTO public.loads (
        load_number, pickup_address, delivery_address,
        pickup_city, delivery_city,
        cargo_type, cargo_description, tonnage,
        pickup_at, delivery_at, customs_location,
        agreed_price, currency, status,
        carrier_offer_status, created_by,
        driver_addresses_released, quickpay_enabled,
        quickpay_price, selected_payment_type
    ) VALUES (
        v_freight.load_number,
        v_freight.pickup_city || ', ' || v_freight.pickup_country,
        v_freight.delivery_city || ', ' || v_freight.delivery_country,
        v_freight.pickup_city || ', ' || v_freight.pickup_country,
        v_freight.delivery_city || ', ' || v_freight.delivery_country,
        v_freight.cargo_type, v_freight.cargo_description, v_freight.tonnage,
        v_freight.pickup_at, v_freight.delivery_at, v_freight.customs_location,
        v_freight.carrier_offer_price, 'EUR', 'created'::public.load_status,
        'pending', auth.uid(), false,
        v_quickpay,
        CASE WHEN v_quickpay
          THEN round(v_freight.carrier_offer_price * 0.935, 2)
          ELSE NULL
        END,
        'standard'
    ) RETURNING id INTO v_load_id;

    UPDATE public.lunaris_freight_loads
    SET status = 'published',
        linked_load_id = v_load_id,
        published_at = now(),
        updated_at = now()
    WHERE id = p_freight_load_id;

    RETURN v_load_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_publish_freight_load(uuid, boolean)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.admin_publish_freight_load(uuid, boolean)
TO authenticated;

COMMIT;
