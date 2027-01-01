BEGIN;

-- Admin fiyat teklifi.
CREATE OR REPLACE FUNCTION public.admin_offer_freight_price(
    p_freight_load_id uuid,
    p_offered_price numeric
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_load public.lunaris_freight_loads%ROWTYPE;
    v_role text;
BEGIN
    v_role := public.current_app_role();

    IF auth.uid() IS NULL OR (v_role IS DISTINCT FROM 'admin' AND v_role IS DISTINCT FROM 'staff') THEN
        RAISE EXCEPTION 'Bu işlem için yetkiniz yok.';
    END IF;

    IF v_role = 'staff'
       AND public.has_permission('create_loads') IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Lunaris Freight yönetim yetkiniz yok.';
    END IF;

    IF p_offered_price IS NULL OR p_offered_price <= 200
       OR mod(p_offered_price, 50) <> 0 THEN
        RAISE EXCEPTION 'Fiyat 200 EUR üzerinde ve 50 EUR katı olmalıdır.';
    END IF;

    SELECT * INTO v_load
    FROM public.lunaris_freight_loads
    WHERE id = p_freight_load_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Yük bulunamadı.';
    END IF;

    IF v_load.status NOT IN ('submitted', 'negotiating')
       OR v_load.negotiation_turn <> 'admin' THEN
        RAISE EXCEPTION 'Şu anda admin teklifi verilemez.';
    END IF;

    UPDATE public.lunaris_freight_loads
    SET current_factory_price = p_offered_price,
        status = 'negotiating',
        negotiation_turn = 'factory',
        updated_at = now()
    WHERE id = p_freight_load_id;

    INSERT INTO public.lunaris_freight_price_history
        (freight_load_id, offered_by, offered_by_user_id, offered_price)
    VALUES
        (p_freight_load_id, 'admin', auth.uid(), p_offered_price);
END;
$$;

-- Fabrika karşı teklif verir.
CREATE OR REPLACE FUNCTION public.factory_counter_freight_price(
    p_freight_load_id uuid,
    p_offered_price numeric
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_load public.lunaris_freight_loads%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Oturum gerekli.';
    END IF;

    IF p_offered_price IS NULL OR p_offered_price <= 200
       OR mod(p_offered_price, 50) <> 0 THEN
        RAISE EXCEPTION 'Fiyat 200 EUR üzerinde ve 50 EUR katı olmalıdır.';
    END IF;

    SELECT * INTO v_load
    FROM public.lunaris_freight_loads
    WHERE id = p_freight_load_id
    FOR UPDATE;

    IF NOT FOUND
       OR NOT public.is_factory_member(v_load.factory_company_id) THEN
        RAISE EXCEPTION 'Bu yük için erişim yetkiniz yok.';
    END IF;

    IF v_load.status NOT IN ('submitted', 'negotiating')
       OR v_load.negotiation_turn <> 'factory' THEN
        RAISE EXCEPTION 'Şu anda fabrika karşı teklif veremez.';
    END IF;

    UPDATE public.lunaris_freight_loads
    SET current_factory_price = p_offered_price,
        status = 'negotiating',
        negotiation_turn = 'admin',
        updated_at = now()
    WHERE id = p_freight_load_id;

    INSERT INTO public.lunaris_freight_price_history
        (freight_load_id, offered_by, offered_by_user_id, offered_price)
    VALUES
        (p_freight_load_id, 'factory', auth.uid(), p_offered_price);
END;
$$;

-- Fabrika güncel admin teklifini kabul eder.
CREATE OR REPLACE FUNCTION public.factory_accept_freight_price(
    p_freight_load_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_load public.lunaris_freight_loads%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Oturum gerekli.';
    END IF;

    SELECT * INTO v_load
    FROM public.lunaris_freight_loads
    WHERE id = p_freight_load_id
    FOR UPDATE;

    IF NOT FOUND
       OR NOT public.is_factory_member(v_load.factory_company_id) THEN
        RAISE EXCEPTION 'Bu yük için erişim yetkiniz yok.';
    END IF;

    IF v_load.status NOT IN ('submitted', 'negotiating')
       OR v_load.negotiation_turn <> 'factory' THEN
        RAISE EXCEPTION 'Kabul edilecek aktif bir admin teklifi yok.';
    END IF;

    UPDATE public.lunaris_freight_loads
    SET agreed_factory_price = current_factory_price,
        status = 'agreed',
        negotiation_turn = 'none',
        updated_at = now()
    WHERE id = p_freight_load_id;
END;
$$;

-- Admin fabrikanin son karsi teklifini kabul eder.
CREATE OR REPLACE FUNCTION public.admin_accept_freight_price(
    p_freight_load_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_load public.lunaris_freight_loads%ROWTYPE;
    v_role text;
BEGIN
    v_role := public.current_app_role();

    IF auth.uid() IS NULL OR (v_role IS DISTINCT FROM 'admin' AND v_role IS DISTINCT FROM 'staff') THEN
        RAISE EXCEPTION 'Bu işlem için yetkiniz yok.';
    END IF;

    IF v_role = 'staff'
       AND public.has_permission('create_loads') IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Lunaris Freight yönetim yetkiniz yok.';
    END IF;

    SELECT * INTO v_load
    FROM public.lunaris_freight_loads
    WHERE id = p_freight_load_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Yük bulunamadı.';
    END IF;

    IF v_load.status NOT IN ('submitted', 'negotiating')
       OR v_load.negotiation_turn <> 'admin' THEN
        RAISE EXCEPTION 'Kabul edilecek aktif bir fabrika teklifi yok.';
    END IF;

    UPDATE public.lunaris_freight_loads
    SET agreed_factory_price = current_factory_price,
        status = 'agreed',
        negotiation_turn = 'none',
        updated_at = now()
    WHERE id = p_freight_load_id;
END;
$$;

-- Kabul edilen fiyatın ve taşıyıcı marjının veritabanında
-- değiştirilememesini garanti eder.
CREATE OR REPLACE FUNCTION public.guard_lunaris_freight_agreed_price()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $$
BEGIN
    IF OLD.agreed_factory_price IS NOT NULL
       AND NEW.agreed_factory_price IS DISTINCT FROM OLD.agreed_factory_price THEN
        RAISE EXCEPTION 'Anlaşılan Lunaris Freight fiyatı değiştirilemez.';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_lunaris_freight_agreed_price
BEFORE UPDATE ON public.lunaris_freight_loads
FOR EACH ROW
EXECUTE FUNCTION public.guard_lunaris_freight_agreed_price();

REVOKE ALL ON FUNCTION public.admin_offer_freight_price(uuid,numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.factory_counter_freight_price(uuid,numeric) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.factory_accept_freight_price(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_accept_freight_price(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.guard_lunaris_freight_agreed_price() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.admin_offer_freight_price(uuid,numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.factory_counter_freight_price(uuid,numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.factory_accept_freight_price(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_accept_freight_price(uuid) TO authenticated;

COMMIT;
