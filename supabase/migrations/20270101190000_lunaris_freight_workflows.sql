BEGIN;

-- Fabrika üyeliğini güvenli şekilde doğrula.
CREATE OR REPLACE FUNCTION public.is_factory_member(
    p_factory_company_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.factory_members fm
        JOIN public.factory_companies fc
          ON fc.id = fm.factory_company_id
        WHERE fm.factory_company_id = p_factory_company_id
          AND fm.user_id = auth.uid()
          AND fm.active = true
          AND fc.active = true
    );
$$;

-- Fabrika yeni yük oluşturur.
CREATE OR REPLACE FUNCTION public.factory_create_freight_load(
    p_factory_company_id uuid,
    p_pickup_address text,
    p_pickup_city text,
    p_pickup_country text,
    p_delivery_address text,
    p_delivery_city text,
    p_delivery_country text,
    p_initial_factory_price numeric,
    p_cargo_type text DEFAULT NULL,
    p_cargo_description text DEFAULT NULL,
    p_tonnage numeric DEFAULT NULL,
    p_pickup_at timestamptz DEFAULT NULL,
    p_delivery_at timestamptz DEFAULT NULL,
    p_customs_location text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_load_id uuid;
BEGIN
    IF auth.uid() IS NULL
       OR NOT public.is_factory_member(p_factory_company_id) THEN
        RAISE EXCEPTION 'Fabrika erişim yetkiniz yok.';
    END IF;

    IF p_initial_factory_price IS NULL
       OR p_initial_factory_price <= 200
       OR mod(p_initial_factory_price, 50) <> 0 THEN
        RAISE EXCEPTION 'Fiyat 200 EUR üzerinde ve 50 EUR katı olmalıdır.';
    END IF;

    IF NULLIF(trim(p_pickup_address), '') IS NULL
       OR NULLIF(trim(p_pickup_city), '') IS NULL
       OR NULLIF(trim(p_pickup_country), '') IS NULL
       OR NULLIF(trim(p_delivery_address), '') IS NULL
       OR NULLIF(trim(p_delivery_city), '') IS NULL
       OR NULLIF(trim(p_delivery_country), '') IS NULL THEN
        RAISE EXCEPTION 'Alış ve teslimat adresleri eksiksiz girilmelidir.';
    END IF;

    INSERT INTO public.lunaris_freight_loads (
        factory_company_id,
        created_by,
        pickup_address,
        pickup_city,
        pickup_country,
        delivery_address,
        delivery_city,
        delivery_country,
        initial_factory_price,
        current_factory_price,
        cargo_type,
        cargo_description,
        tonnage,
        pickup_at,
        delivery_at,
        customs_location,
        status,
        negotiation_turn
    )
    VALUES (
        p_factory_company_id,
        auth.uid(),
        trim(p_pickup_address),
        trim(p_pickup_city),
        trim(p_pickup_country),
        trim(p_delivery_address),
        trim(p_delivery_city),
        trim(p_delivery_country),
        p_initial_factory_price,
        p_initial_factory_price,
        p_cargo_type,
        p_cargo_description,
        p_tonnage,
        p_pickup_at,
        p_delivery_at,
        p_customs_location,
        'submitted',
        'admin'
    )
    RETURNING id INTO v_load_id;

    INSERT INTO public.lunaris_freight_price_history (
        freight_load_id,
        offered_by,
        offered_by_user_id,
        offered_price
    )
    VALUES (
        v_load_id,
        'factory',
        auth.uid(),
        p_initial_factory_price
    );

    RETURN v_load_id;
END;
$$;

-- Fabrika yalnızca kendi yüklerini ve fabrika fiyatını görür.
CREATE OR REPLACE FUNCTION public.get_my_factory_freight_loads()
RETURNS TABLE (
    id uuid,
    load_number text,
    pickup_address text,
    pickup_city text,
    pickup_country text,
    delivery_address text,
    delivery_city text,
    delivery_country text,
    cargo_type text,
    cargo_description text,
    tonnage numeric,
    pickup_at timestamptz,
    delivery_at timestamptz,
    initial_factory_price numeric,
    current_factory_price numeric,
    agreed_factory_price numeric,
    status text,
    negotiation_turn text,
    published_at timestamptz,
    carrier_accepted_at timestamptz,
    created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Oturum gerekli.';
    END IF;

    RETURN QUERY
    SELECT
        l.id,
        l.load_number,
        l.pickup_address,
        l.pickup_city,
        l.pickup_country,
        l.delivery_address,
        l.delivery_city,
        l.delivery_country,
        l.cargo_type,
        l.cargo_description,
        l.tonnage,
        l.pickup_at,
        l.delivery_at,
        l.initial_factory_price,
        l.current_factory_price,
        l.agreed_factory_price,
        l.status,
        l.negotiation_turn,
        l.published_at,
        l.carrier_accepted_at,
        l.created_at
    FROM public.lunaris_freight_loads l
    WHERE public.is_factory_member(l.factory_company_id)
    ORDER BY l.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.is_factory_member(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.factory_create_freight_load(
    uuid,text,text,text,text,text,text,numeric,text,text,numeric,timestamptz,timestamptz,text
) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_factory_freight_loads() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.is_factory_member(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.factory_create_freight_load(
    uuid,text,text,text,text,text,text,numeric,text,text,numeric,timestamptz,timestamptz,text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_factory_freight_loads() TO authenticated;

COMMIT;
