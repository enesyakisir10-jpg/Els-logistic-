-- Standard maturity is informational only. It does not create payment dates.

ALTER TABLE public.loads
ADD COLUMN standard_maturity_days integer;

ALTER TABLE public.loads
ADD CONSTRAINT loads_standard_maturity_days_check
CHECK (
  standard_maturity_days IS NULL
  OR standard_maturity_days > 0
);

-- Recreate the active QuickPay-aware offer creation function.
DROP FUNCTION public.create_carrier_load_offer(
  text, uuid, text, text, numeric, timestamptz,
  text, text, numeric, timestamptz, text, text, timestamptz, boolean
);

CREATE FUNCTION public.create_carrier_load_offer(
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
  p_quickpay_enabled boolean,
  p_standard_maturity_days integer DEFAULT NULL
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

  IF p_standard_maturity_days IS NOT NULL
     AND p_standard_maturity_days <= 0 THEN
    RAISE EXCEPTION 'Standart vade günü sıfırdan büyük olmalıdır.';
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
    quickpay_enabled, quickpay_price,
    standard_maturity_days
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
    END,
    p_standard_maturity_days
  )
  RETURNING id INTO v_load_id;

  RETURN v_load_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_carrier_load_offer(
  text, uuid, text, text, numeric, timestamptz,
  text, text, numeric, timestamptz, text, text, timestamptz,
  boolean, integer
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_carrier_load_offer(
  text, uuid, text, text, numeric, timestamptz,
  text, text, numeric, timestamptz, text, text, timestamptz,
  boolean, integer
) TO authenticated;

-- Return the informational maturity value to carrier apps.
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
  quickpay_price numeric,
  standard_maturity_days integer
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
    l.quickpay_enabled, l.quickpay_price,
    l.standard_maturity_days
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
