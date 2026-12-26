-- QuickPay: per-offer settings and immutable accepted terms.

ALTER TABLE public.loads
  ADD COLUMN quickpay_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN quickpay_price numeric,
  ADD COLUMN selected_payment_type text NOT NULL DEFAULT 'standard';

ALTER TABLE public.loads
  ADD CONSTRAINT loads_selected_payment_type_check
  CHECK (selected_payment_type IN ('standard', 'quickpay'));

ALTER TABLE public.loads
  ADD CONSTRAINT loads_quickpay_price_check
  CHECK (
    (quickpay_enabled = false AND quickpay_price IS NULL)
    OR
    (quickpay_enabled = true AND quickpay_price IS NOT NULL AND quickpay_price > 0)
  );

ALTER TABLE public.payments
  ADD COLUMN payment_type text NOT NULL DEFAULT 'standard',
  ADD COLUMN due_at timestamptz;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_payment_type_check
  CHECK (payment_type IN ('standard', 'quickpay'));

CREATE OR REPLACE FUNCTION public.guard_quickpay_offer_terms()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF OLD.carrier_offer_status IS DISTINCT FROM 'pending'
     AND (
       NEW.quickpay_enabled IS DISTINCT FROM OLD.quickpay_enabled
       OR NEW.quickpay_price IS DISTINCT FROM OLD.quickpay_price
       OR NEW.agreed_price IS DISTINCT FROM OLD.agreed_price
       OR NEW.currency IS DISTINCT FROM OLD.currency
     ) THEN
    RAISE EXCEPTION 'Kabul edilmiş veya yanıtlanmış teklifin QuickPay koşulları değiştirilemez.';
  END IF;

  IF NEW.selected_payment_type IS DISTINCT FROM OLD.selected_payment_type
     AND NOT (
       OLD.carrier_offer_status = 'pending'
       AND NEW.carrier_offer_status = 'accepted'
     ) THEN
    RAISE EXCEPTION 'Ödeme seçimi yalnızca teklif kabul edilirken yapılabilir.';
  END IF;

  IF NEW.selected_payment_type = 'quickpay'
     AND NOT NEW.quickpay_enabled THEN
    RAISE EXCEPTION 'Bu teklif için QuickPay seçeneği açık değil.';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER trg_guard_quickpay_offer_terms
BEFORE UPDATE ON public.loads
FOR EACH ROW
EXECUTE FUNCTION public.guard_quickpay_offer_terms();

-- Create a load offer with optional QuickPay.
CREATE OR REPLACE FUNCTION public.create_carrier_load_offer(
  p_load_number text,
  p_carrier_company_id uuid,
  p_pickup_address text,
  p_delivery_address text,
  p_agreed_price numeric,
  p_carrier_offer_deadline timestamptz,
  p_cargo_type text,
  p_cargo_description text,
  p_tonnage numeric,
  p_pickup_at timestamptz,
  p_customs_location text,
  p_currency text,
  p_delivery_at timestamptz,
  p_quickpay_enabled boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_load_id uuid;
BEGIN
  IF NOT (
    public.current_app_role() = 'admin'
    OR (
      public.current_app_role() = 'staff'
      AND public.has_permission('create_loads')
    )
  ) THEN
    RAISE EXCEPTION 'Yük oluşturma yetkiniz yok.';
  END IF;

  IF p_load_number IS NULL OR length(trim(p_load_number)) = 0
     OR p_pickup_address IS NULL OR length(trim(p_pickup_address)) = 0
     OR p_delivery_address IS NULL OR length(trim(p_delivery_address)) = 0
     OR p_agreed_price IS NULL OR p_agreed_price <= 0
     OR p_carrier_offer_deadline IS NULL
     OR p_carrier_offer_deadline <= now()
     OR p_pickup_at IS NULL
     OR p_delivery_at IS NULL
     OR p_delivery_at <= p_pickup_at THEN
    RAISE EXCEPTION 'Yük bilgileri, tarihler, fiyat veya teklif son tarihi geçersiz.';
  END IF;

  IF p_tonnage IS NOT NULL AND p_tonnage <= 0 THEN
    RAISE EXCEPTION 'Tonaj sıfırdan büyük olmalıdır.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.carrier_companies cc
    WHERE cc.id = p_carrier_company_id
      AND cc.approval_status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Onaylı taşıyıcı firma bulunamadı.';
  END IF;

  INSERT INTO public.loads (
    load_number, carrier_company_id,
    pickup_address, delivery_address,
    pickup_city, delivery_city,
    agreed_price, currency, cargo_type,
    cargo_description, tonnage, pickup_at,
    delivery_at, customs_location, status,
    carrier_offer_status, carrier_offer_deadline,
    created_by, assigned_by,
    quickpay_enabled, quickpay_price
  )
  VALUES (
    trim(p_load_number), p_carrier_company_id,
    trim(p_pickup_address), trim(p_delivery_address),
    trim(p_pickup_address), trim(p_delivery_address),
    p_agreed_price,
    COALESCE(NULLIF(trim(p_currency), ''), 'EUR'),
    p_cargo_type, p_cargo_description, p_tonnage,
    p_pickup_at, p_delivery_at, p_customs_location,
    'created'::public.load_status, 'pending',
    p_carrier_offer_deadline,
    auth.uid(), auth.uid(),
    COALESCE(p_quickpay_enabled, false),
    CASE
      WHEN COALESCE(p_quickpay_enabled, false)
      THEN round(p_agreed_price * 0.935, 2)
      ELSE NULL
    END
  )
  RETURNING id INTO v_load_id;

  RETURN v_load_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_carrier_load_offer(
  text, uuid, text, text, numeric, timestamptz,
  text, text, numeric, timestamptz, text, text, timestamptz
) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.create_carrier_load_offer(
  text, uuid, text, text, numeric, timestamptz,
  text, text, numeric, timestamptz, text, text, timestamptz, boolean
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_carrier_load_offer(
  text, uuid, text, text, numeric, timestamptz,
  text, text, numeric, timestamptz, text, text, timestamptz, boolean
) TO authenticated;


-- Accept or reject an offer with the carrier's payment choice.
CREATE OR REPLACE FUNCTION public.respond_to_carrier_offer(
  p_load_id uuid,
  p_accept boolean,
  p_rejection_reason text,
  p_payment_option text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_company_id uuid;
BEGIN
  IF public.current_app_role() <> 'carrier' THEN
    RAISE EXCEPTION 'Bu işlem yalnızca taşıyıcı hesapları içindir.';
  END IF;

  SELECT cc.id
  INTO v_company_id
  FROM public.carrier_companies cc
  JOIN public.profiles p ON p.id = cc.owner_profile_id
  WHERE p.id = auth.uid()
    AND p.active IS TRUE
    AND cc.approval_status = 'approved';

  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Onaylı taşıyıcı firma bulunamadı.';
  END IF;

  IF NOT p_accept AND (
    p_rejection_reason IS NULL
    OR length(trim(p_rejection_reason)) < 3
  ) THEN
    RAISE EXCEPTION 'Ret nedeni en az 3 karakter olmalıdır.';
  END IF;

  IF p_accept AND (
    p_payment_option IS NULL
    OR p_payment_option NOT IN ('standard', 'quickpay')
  ) THEN
    RAISE EXCEPTION 'Geçersiz ödeme tercihi.';
  END IF;

  UPDATE public.loads
  SET
    carrier_offer_status = CASE
      WHEN p_accept THEN 'accepted'
      ELSE 'rejected'
    END,
    selected_payment_type = CASE
      WHEN p_accept THEN p_payment_option
      ELSE 'standard'
    END,
    carrier_responded_at = now(),
    carrier_rejection_reason = CASE
      WHEN p_accept THEN NULL
      ELSE trim(p_rejection_reason)
    END
  WHERE id = p_load_id
    AND carrier_company_id = v_company_id
    AND carrier_offer_status = 'pending'
    AND (
      carrier_offer_deadline IS NULL
      OR carrier_offer_deadline > now()
    )
    AND (
      NOT p_accept
      OR p_payment_option <> 'quickpay'
      OR quickpay_enabled IS TRUE
    );

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Teklif bulunamadı, yanıtlanmış, süresi dolmuş veya QuickPay seçeneği kapalı olabilir.';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.respond_to_carrier_offer(
  uuid, boolean, text
) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.respond_to_carrier_offer(
  uuid, boolean, text, text
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.respond_to_carrier_offer(
  uuid, boolean, text, text
) TO authenticated;


-- Create payment only after delivery has been confirmed.
CREATE OR REPLACE FUNCTION public.create_payment_after_delivery()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF NEW.status = 'delivered'::public.load_status
     AND OLD.status IS DISTINCT FROM NEW.status THEN

    INSERT INTO public.payments (
      load_id,
      amount,
      currency,
      paid,
      payment_type,
      due_at
    )
    VALUES (
      NEW.id,
      CASE
        WHEN NEW.selected_payment_type = 'quickpay'
        THEN NEW.quickpay_price
        ELSE NEW.agreed_price
      END,
      NEW.currency,
      false,
      NEW.selected_payment_type,
      CASE
        WHEN NEW.selected_payment_type = 'quickpay'
        THEN now() + interval '4 days'
        ELSE NULL
      END
    )
    ON CONFLICT (load_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$function$;

-- Recreate carrier offer list with QuickPay fields.
DROP FUNCTION public.get_carrier_load_offers_v2();

CREATE FUNCTION public.get_carrier_load_offers_v2()
RETURNS TABLE(
  load_id uuid,
  load_number text,
  pickup_address text,
  delivery_address text,
  cargo_type text,
  cargo_description text,
  tonnage numeric,
  pickup_at timestamptz,
  customs_location text,
  agreed_price numeric,
  currency text,
  offer_status text,
  response_deadline timestamptz,
  created_at timestamptz,
  delivery_at timestamptz,
  pickup_customs_location text,
  delivery_customs_location text,
  quickpay_enabled boolean,
  quickpay_price numeric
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

  SELECT cc.id INTO v_company_id
  FROM public.carrier_companies cc
  JOIN public.profiles p ON p.id = cc.owner_profile_id
  WHERE p.id = auth.uid()
    AND p.active IS TRUE
    AND cc.approval_status = 'approved'
  LIMIT 1;

  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Aktif ve onaylı firma kaydı bulunamadı.';
  END IF;

  RETURN QUERY
  SELECT
    l.id, l.load_number::text,
    l.pickup_address, l.delivery_address,
    l.cargo_type, l.cargo_description,
    l.tonnage, l.pickup_at, l.customs_location,
    l.agreed_price, l.currency,
    l.carrier_offer_status::text,
    l.carrier_offer_deadline, l.created_at,
    l.delivery_at, l.pickup_customs_location,
    l.delivery_customs_location,
    l.quickpay_enabled, l.quickpay_price
  FROM public.loads l
  WHERE l.carrier_company_id = v_company_id
    AND l.carrier_offer_status IS NOT NULL
    AND l.status NOT IN (
      'delivered'::public.load_status,
      'completed'::public.load_status,
      'cancelled'::public.load_status
    )
  ORDER BY l.created_at DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_carrier_load_offers_v2()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_carrier_load_offers_v2()
  TO authenticated;

-- Recreate carrier completed-load history with payment selection.
DROP FUNCTION public.get_my_carrier_completed_loads_v2();

CREATE FUNCTION public.get_my_carrier_completed_loads_v2()
RETURNS TABLE(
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
  created_at timestamptz,
  pickup_customs_location text,
  delivery_customs_location text,
  quickpay_enabled boolean,
  quickpay_price numeric,
  selected_payment_type text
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

  SELECT cc.id INTO v_company_id
  FROM public.carrier_companies cc
  JOIN public.profiles p ON p.id = cc.owner_profile_id
  WHERE p.id = auth.uid()
    AND p.active IS TRUE
    AND cc.approval_status = 'approved'
  LIMIT 1;

  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Aktif ve onaylı firma kaydı bulunamadı.';
  END IF;

  RETURN QUERY
  SELECT
    l.id, l.load_number::text,
    l.pickup_address, l.delivery_address,
    l.cargo_type, l.cargo_description,
    l.tonnage, l.pickup_at, l.delivery_at,
    l.customs_location, l.agreed_price,
    l.currency, l.status::text, l.created_at,
    l.pickup_customs_location,
    l.delivery_customs_location,
    l.quickpay_enabled, l.quickpay_price,
    l.selected_payment_type
  FROM public.loads l
  WHERE l.carrier_company_id = v_company_id
    AND l.status IN (
      'delivered'::public.load_status,
      'completed'::public.load_status
    )
  ORDER BY l.delivery_at DESC NULLS LAST, l.created_at DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_carrier_completed_loads_v2()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_carrier_completed_loads_v2()
  TO authenticated;
