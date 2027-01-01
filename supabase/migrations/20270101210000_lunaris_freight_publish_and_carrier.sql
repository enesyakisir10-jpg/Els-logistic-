BEGIN;

-- Anlasilan Freight yukunu mevcut loads akisina guvenli sekilde aktarir.
CREATE OR REPLACE FUNCTION public.admin_publish_freight_load(p_freight_load_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_role text;
    v_freight public.lunaris_freight_loads%ROWTYPE;
    v_load_id uuid;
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
        'pending', auth.uid(), false, false, NULL, 'standard'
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

-- Tum tasiyicilar yayinlanan yukleri gorur; kabul edilmis yuk yalnizca sahibine doner.
-- Tam adresler ancak o tasiyici icin gercek atama tamamlaninca dondurulur.
CREATE OR REPLACE FUNCTION public.get_my_lunaris_freight_loads()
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
    load_status text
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
      AND p.active = true AND p.role = 'carrier'
    LIMIT 1;

    IF v_company_id IS NULL THEN
        RAISE EXCEPTION 'Aktif ve onaylı taşıyıcı firma bulunamadı.';
    END IF;

    RETURN QUERY
    SELECT
        f.id, l.id, f.load_number,
        CASE WHEN f.accepted_carrier_company_id = v_company_id
                   AND f.status IN ('assigned', 'completed')
             THEN f.pickup_address
             ELSE f.pickup_city || ', ' || f.pickup_country END,
        f.pickup_city,
        CASE WHEN f.accepted_carrier_company_id = v_company_id
                   AND f.status IN ('assigned', 'completed')
             THEN f.delivery_address
             ELSE f.delivery_city || ', ' || f.delivery_country END,
        f.delivery_city,
        f.cargo_type, f.cargo_description, f.tonnage,
        f.pickup_at, f.delivery_at,
        f.carrier_offer_price, 'EUR'::text,
        f.status, l.status::text
    FROM public.lunaris_freight_loads f
    LEFT JOIN public.loads l ON l.id = f.linked_load_id
    WHERE f.status = 'published'
       OR f.accepted_carrier_company_id = v_company_id
    ORDER BY f.published_at DESC NULLS LAST, f.created_at DESC;
END;
$$;

-- Kabul islemi Freight satirini kilitleyerek tek kazanan belirler.
CREATE OR REPLACE FUNCTION public.accept_lunaris_freight_load(p_freight_load_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_company_id uuid;
    v_freight public.lunaris_freight_loads%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL OR public.current_app_role() IS DISTINCT FROM 'carrier' THEN
        RAISE EXCEPTION 'Bu işlem yalnızca taşıyıcı hesapları içindir.';
    END IF;

    SELECT cc.id INTO v_company_id
    FROM public.carrier_companies cc
    JOIN public.profiles p ON p.id = cc.owner_profile_id
    WHERE cc.owner_profile_id = auth.uid()
      AND cc.approval_status = 'approved'
      AND p.active = true AND p.role = 'carrier'
    LIMIT 1;

    IF v_company_id IS NULL THEN
        RAISE EXCEPTION 'Aktif ve onaylı taşıyıcı firma bulunamadı.';
    END IF;

    SELECT * INTO v_freight
    FROM public.lunaris_freight_loads
    WHERE id = p_freight_load_id
    FOR UPDATE;

    IF NOT FOUND OR v_freight.status <> 'published'
       OR v_freight.linked_load_id IS NULL THEN
        RAISE EXCEPTION 'Bu Lunaris Freight yükü artık müsait değil.';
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
        selected_payment_type = 'standard',
        quickpay_enabled = false,
        quickpay_price = NULL
    WHERE id = v_freight.linked_load_id
      AND status = 'created'::public.load_status
      AND carrier_company_id IS NULL
      AND carrier_offer_status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Bağlı taşıma kaydı kabul edilemiyor; işlem geri alındı.';
    END IF;
END;
$$;

-- Gercek atama aninda korumali Freight adreslerini loads kaydina aktar.
-- Bekleyen on atamada status created kaldigi icin bu tetikleyici adres acmaz.
CREATE OR REPLACE FUNCTION public.release_lunaris_freight_addresses_on_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_freight public.lunaris_freight_loads%ROWTYPE;
BEGIN
    IF NEW.status = 'assigned'::public.load_status
       AND NEW.driver_id IS NOT NULL
       AND NEW.vehicle_id IS NOT NULL
       AND NEW.driver_addresses_released IS DISTINCT FROM true THEN
        SELECT * INTO v_freight
        FROM public.lunaris_freight_loads
        WHERE linked_load_id = NEW.id
          AND accepted_carrier_company_id = NEW.carrier_company_id
          AND status = 'carrier_accepted'
        FOR UPDATE;

        IF FOUND THEN
            NEW.pickup_address := v_freight.pickup_address;
            NEW.delivery_address := v_freight.delivery_address;
            NEW.customs_location := v_freight.customs_location;
            NEW.driver_addresses_released := true;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_release_lunaris_freight_addresses
BEFORE UPDATE OF status, driver_id, vehicle_id ON public.loads
FOR EACH ROW EXECUTE FUNCTION public.release_lunaris_freight_addresses_on_assignment();

CREATE OR REPLACE FUNCTION public.sync_lunaris_freight_assignment_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
    IF NEW.status = 'assigned'::public.load_status
       AND NEW.driver_id IS NOT NULL
       AND NEW.vehicle_id IS NOT NULL
       AND OLD.status IS DISTINCT FROM NEW.status THEN
        UPDATE public.lunaris_freight_loads
        SET status = 'assigned', assigned_at = now(), updated_at = now()
        WHERE linked_load_id = NEW.id
          AND accepted_carrier_company_id = NEW.carrier_company_id
          AND status = 'carrier_accepted';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_lunaris_freight_assignment_status
AFTER UPDATE OF status ON public.loads
FOR EACH ROW EXECUTE FUNCTION public.sync_lunaris_freight_assignment_status();

REVOKE ALL ON FUNCTION public.admin_publish_freight_load(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_lunaris_freight_loads() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.accept_lunaris_freight_load(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.release_lunaris_freight_addresses_on_assignment() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sync_lunaris_freight_assignment_status() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.admin_publish_freight_load(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_lunaris_freight_loads() TO authenticated;
GRANT EXECUTE ON FUNCTION public.accept_lunaris_freight_load(uuid) TO authenticated;

COMMIT;
