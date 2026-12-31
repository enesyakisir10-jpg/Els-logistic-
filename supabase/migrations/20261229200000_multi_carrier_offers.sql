BEGIN;

CREATE TABLE IF NOT EXISTS public.load_carrier_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  load_id uuid NOT NULL REFERENCES public.loads(id) ON DELETE CASCADE,
  carrier_company_id uuid NOT NULL REFERENCES public.carrier_companies(id) ON DELETE CASCADE,
  offer_status text NOT NULL DEFAULT 'pending'
    CHECK (offer_status IN ('pending','accepted','rejected','unavailable','expired')),
  payment_option text
    CHECK (payment_option IS NULL OR payment_option IN ('standard','quickpay')),
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  deadline timestamptz NOT NULL,
  UNIQUE (load_id, carrier_company_id),
  CHECK (offer_status <> 'accepted' OR payment_option IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_load_carrier_offers_company_status
  ON public.load_carrier_offers(carrier_company_id, offer_status);

CREATE INDEX IF NOT EXISTS idx_load_carrier_offers_load_status
  ON public.load_carrier_offers(load_id, offer_status);

CREATE INDEX IF NOT EXISTS idx_load_carrier_offers_deadline
  ON public.load_carrier_offers(deadline)
  WHERE offer_status = 'pending';

ALTER TABLE public.load_carrier_offers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.load_carrier_offers FROM anon, authenticated;


-- L1/L2 firmalarına aynı yük için teklif oluşturur.
-- L3 firmaları hiçbir zaman teklif havuzuna alınmaz.
CREATE OR REPLACE FUNCTION public.publish_load_to_carriers(
  p_load_id uuid,
  p_deadline timestamptz
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(
    public.current_app_role() = 'admin'
    OR (
      public.current_app_role() = 'staff'
      AND public.has_permission('create_loads')
    ), false
  ) THEN
    RAISE EXCEPTION 'Bu işlem için yetkiniz yok.';
  END IF;

  IF p_deadline IS NULL OR p_deadline <= now() THEN
    RAISE EXCEPTION 'Teklif son tarihi gelecekte olmalıdır.';
  END IF;

  PERFORM 1
  FROM public.loads l
  WHERE l.id = p_load_id
    AND l.status IN (
      'created'::public.load_status,
      'rejected'::public.load_status
    )
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Teklif oluşturulabilecek yük bulunamadı.';
  END IF;

  INSERT INTO public.load_carrier_offers (
    load_id, carrier_company_id, deadline
  )
  SELECT
    p_load_id, cc.id, p_deadline
  FROM public.carrier_companies cc
  WHERE cc.approval_status = 'approved'
    AND cc.carrier_level IN (1,2)
  ON CONFLICT (load_id, carrier_company_id) DO UPDATE
  SET offer_status = 'pending',
      payment_option = NULL,
      rejection_reason = NULL,
      responded_at = NULL,
      deadline = EXCLUDED.deadline
  WHERE public.load_carrier_offers.offer_status IN (
    'rejected','expired','unavailable'
  );

  GET DIAGNOSTICS v_count = ROW_COUNT;

  UPDATE public.loads
  SET carrier_offer_status = 'pending'
  WHERE id = p_load_id;

  IF v_count = 0 AND NOT EXISTS (
    SELECT 1
    FROM public.load_carrier_offers o
    WHERE o.load_id = p_load_id
      AND o.offer_status IN ('pending','accepted')
  ) THEN
    RAISE EXCEPTION 'Teklif gönderilebilecek onaylı L1/L2 firması bulunamadı.';
  END IF;

  RETURN v_count;
END;
$function$;


-- Taşıyıcı yalnızca kendi firmasına gönderilmiş teklifi yanıtlayabilir.
-- Kabul, yükü firmaya rezerve etmez.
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
  v_quickpay_enabled boolean;
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() <> 'carrier' THEN
    RAISE EXCEPTION 'Bu işlem için yetkiniz yok.';
  END IF;

  SELECT cc.id INTO v_company_id
  FROM public.carrier_companies cc
  JOIN public.profiles p ON p.id = cc.owner_profile_id
  WHERE cc.owner_profile_id = auth.uid()
    AND cc.approval_status = 'approved'
    AND p.active IS TRUE
    AND p.role = 'carrier'
  LIMIT 1;

  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Aktif ve onaylı firma kaydı bulunamadı.';
  END IF;

  IF p_accept IS TRUE THEN
    IF p_payment_option NOT IN ('standard','quickpay') THEN
      RAISE EXCEPTION 'Geçerli ödeme seçeneği belirtilmelidir.';
    END IF;

    SELECT l.quickpay_enabled INTO v_quickpay_enabled
    FROM public.loads l
    WHERE l.id = p_load_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Yük bulunamadı.';
    END IF;

    IF p_payment_option = 'quickpay'
       AND v_quickpay_enabled IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION 'Bu yükte QuickPay seçeneği bulunmuyor.';
    END IF;
  ELSE
    IF p_rejection_reason IS NULL OR length(trim(p_rejection_reason)) < 3 THEN
      RAISE EXCEPTION 'Ret nedeni en az 3 karakter olmalıdır.';
    END IF;
  END IF;

  UPDATE public.load_carrier_offers o
  SET offer_status = CASE WHEN p_accept THEN 'accepted' ELSE 'rejected' END,
      payment_option = CASE WHEN p_accept THEN p_payment_option ELSE NULL END,
      rejection_reason = CASE WHEN p_accept THEN NULL ELSE trim(p_rejection_reason) END,
      responded_at = now()
  WHERE o.load_id = p_load_id
    AND o.carrier_company_id = v_company_id
    AND o.offer_status = 'pending'
    AND o.deadline > now()
    AND EXISTS (
      SELECT 1 FROM public.loads l
      WHERE l.id = o.load_id
        AND l.status IN (
          'created'::public.load_status,
          'rejected'::public.load_status
        )
    );

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bu firmaya ait bekleyen ve süresi geçmemiş teklif bulunamadı.';
  END IF;
END;
$function$;


-- Taşıyıcı paneli: yalnızca kendi firmasının tekliflerini döndürür.
-- Eski fonksiyonun dönüş tipi değiştiği için önce kaldırılır.
DROP FUNCTION IF EXISTS public.get_carrier_load_offers_v2();

CREATE FUNCTION public.get_carrier_load_offers_v2()
RETURNS TABLE (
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
  IF auth.uid() IS NULL OR public.current_app_role() <> 'carrier' THEN
    RAISE EXCEPTION 'Bu işlem için yetkiniz yok.';
  END IF;

  SELECT cc.id INTO v_company_id
  FROM public.carrier_companies cc
  JOIN public.profiles p ON p.id = cc.owner_profile_id
  WHERE cc.owner_profile_id = auth.uid()
    AND cc.approval_status = 'approved'
    AND p.active IS TRUE
    AND p.role = 'carrier'
  LIMIT 1;

  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Aktif ve onaylı firma kaydı bulunamadı.';
  END IF;

  RETURN QUERY
  SELECT
    l.id,
    l.load_number,
    l.pickup_address,
    l.delivery_address,
    l.cargo_type,
    l.cargo_description,
    l.tonnage,
    l.pickup_at,
    l.customs_location,
    l.agreed_price,
    l.currency,
    o.offer_status,
    o.deadline,
    l.created_at,
    l.delivery_at,
    l.pickup_customs_location,
    l.delivery_customs_location,
    l.quickpay_enabled,
    l.quickpay_price,
    l.standard_maturity_days
  FROM public.load_carrier_offers o
  JOIN public.loads l ON l.id = o.load_id
  WHERE o.carrier_company_id = v_company_id
    AND o.offer_status IN ('pending','accepted')
    AND l.status NOT IN (
      'delivered'::public.load_status,
      'completed'::public.load_status,
      'cancelled'::public.load_status
    )
  ORDER BY o.created_at DESC;
END;
$function$;


-- L1/L2: ilk başarılı sürücü/araç ataması yükü kazanır.
-- Var olan sürücü/araç kapasite ve ön atama kontrollerini kullanır.
CREATE OR REPLACE FUNCTION public.claim_multi_carrier_load_for_driver(
  p_load_id uuid,
  p_driver_profile_id uuid,
  p_vehicle_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_company_id uuid;
  v_driver_id uuid;
  v_vehicle_company_id uuid;
  v_vehicle_assigned_driver_id uuid;
  v_offer_status text;
  v_payment_option text;
  v_quickpay_enabled boolean;
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() <> 'carrier' THEN
    RAISE EXCEPTION 'Bu işlem için yetkiniz yok.';
  END IF;

  SELECT cc.id INTO v_company_id
  FROM public.carrier_companies cc
  JOIN public.profiles p ON p.id = cc.owner_profile_id
  WHERE cc.owner_profile_id = auth.uid()
    AND cc.approval_status = 'approved'
    AND p.active IS TRUE
    AND p.role = 'carrier'
  LIMIT 1;

  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Aktif ve onaylı firma kaydı bulunamadı.';
  END IF;

  -- Ortak kilit sırası: sürücü, araç, yük, teklif.
  SELECT d.id INTO v_driver_id
  FROM public.drivers d
  JOIN public.profiles p ON p.id = d.profile_id
  WHERE d.profile_id = p_driver_profile_id
    AND d.company_id = v_company_id
    AND d.active IS TRUE
    AND p.active IS TRUE
    AND p.role = 'driver'
  LIMIT 1
  FOR UPDATE OF d;

  IF v_driver_id IS NULL THEN
    RAISE EXCEPTION 'Seçilen sürücü firmanıza ait aktif bir sürücü değil.';
  END IF;

  SELECT v.company_id, v.assigned_driver_id
  INTO v_vehicle_company_id, v_vehicle_assigned_driver_id
  FROM public.vehicles v
  WHERE v.id = p_vehicle_id
    AND v.active IS TRUE
  FOR UPDATE;

  IF NOT FOUND OR v_vehicle_company_id IS DISTINCT FROM v_company_id THEN
    RAISE EXCEPTION 'Seçilen araç firmanıza ait aktif bir araç değil.';
  END IF;

  IF v_vehicle_assigned_driver_id IS NOT NULL
     AND v_vehicle_assigned_driver_id <> v_driver_id THEN
    RAISE EXCEPTION 'Seçilen araç başka bir sürücüye atanmış.';
  END IF;

  -- Sürücü ve araç kilitlendikten sonra yük kilitlenir.
  PERFORM 1
  FROM public.loads l
  WHERE l.id = p_load_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Yük bulunamadı.';
  END IF;

  SELECT o.offer_status, o.payment_option, l.quickpay_enabled
  INTO v_offer_status, v_payment_option, v_quickpay_enabled
  FROM public.load_carrier_offers o
  JOIN public.loads l ON l.id = o.load_id
  WHERE o.load_id = p_load_id
    AND o.carrier_company_id = v_company_id
  FOR UPDATE OF o;

  IF NOT FOUND OR v_offer_status <> 'accepted' THEN
    RAISE EXCEPTION 'Önce firmanıza gönderilen teklifi kabul etmelisiniz.';
  END IF;

  IF v_payment_option = 'quickpay'
     AND v_quickpay_enabled IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Bu yükte QuickPay seçeneği bulunmuyor.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.loads l
    WHERE l.id = p_load_id
      AND l.status NOT IN (
        'created'::public.load_status,
        'rejected'::public.load_status
      )
  ) THEN
    RAISE EXCEPTION 'Bu yük başka bir firma tarafından alınmış veya atanmış.';
  END IF;

  -- Sahiplik ve ödeme tercihi, atama fonksiyonu başarılı olursa kalıcı olur.
  UPDATE public.loads
  SET carrier_company_id = v_company_id,
      carrier_offer_status = 'accepted',
      selected_payment_type = v_payment_option
  WHERE id = p_load_id;

  -- Mevcut sürücü/araç sahipliği, kapasite ve ön atama kontrolleri.
  PERFORM public.assign_my_carrier_load_to_driver(
    p_load_id,
    p_driver_profile_id,
    p_vehicle_id
  );

  -- Kazanan firma dışındaki tüm teklifler kapatılır.
  UPDATE public.load_carrier_offers
  SET offer_status = 'unavailable',
      responded_at = now()
  WHERE load_id = p_load_id
    AND carrier_company_id <> v_company_id
    AND offer_status IN ('pending','accepted');
END;
$function$;


-- L3: teklif havuzu yoktur. Yönetici mevcut admin atama kontrollerini kullanır.
CREATE OR REPLACE FUNCTION public.assign_l3_load_to_driver(
  p_load_id uuid,
  p_driver_id uuid,
  p_vehicle_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_company_id uuid;
  v_level smallint;
  v_driver_company_id uuid;
  v_vehicle_company_id uuid;
  v_vehicle_driver_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(
    public.current_app_role() = 'admin'
    OR (
      public.current_app_role() = 'staff'
      AND public.has_permission('assign_loads')
    ), false
  ) THEN
    RAISE EXCEPTION 'Bu işlem için yetkiniz yok.';
  END IF;

  -- Ortak kilit sırası: sürücü, araç, yük.
  SELECT d.company_id INTO v_driver_company_id
  FROM public.drivers d
  JOIN public.profiles p ON p.id = d.profile_id
  WHERE d.id = p_driver_id
    AND d.active IS TRUE
    AND p.active IS TRUE
    AND p.role = 'driver'
  FOR UPDATE OF d;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Aktif sürücü hesabı bulunamadı.';
  END IF;

  SELECT v.company_id, v.assigned_driver_id
  INTO v_vehicle_company_id, v_vehicle_driver_id
  FROM public.vehicles v
  WHERE v.id = p_vehicle_id
    AND v.active IS TRUE
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Aktif araç bulunamadı.';
  END IF;

  SELECT l.carrier_company_id, cc.carrier_level
  INTO v_company_id, v_level
  FROM public.loads l
  JOIN public.carrier_companies cc ON cc.id = l.carrier_company_id
  WHERE l.id = p_load_id
    AND l.status IN (
      'created'::public.load_status,
      'rejected'::public.load_status
    )
  FOR UPDATE OF l;

  IF NOT FOUND OR v_level IS DISTINCT FROM 3 THEN
    RAISE EXCEPTION 'Yalnızca L3 firmasına ait yükler doğrudan atanabilir.';
  END IF;

  IF v_company_id IS DISTINCT FROM v_driver_company_id
     OR v_company_id IS DISTINCT FROM v_vehicle_company_id THEN
    RAISE EXCEPTION 'Yük, sürücü ve araç aynı taşıyıcı şirkete ait olmalıdır.';
  END IF;

  IF v_vehicle_driver_id IS NOT NULL
     AND v_vehicle_driver_id <> p_driver_id THEN
    RAISE EXCEPTION 'Bu araç başka bir sürücüye atanmış.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.load_carrier_offers o
    WHERE o.load_id = p_load_id
  ) THEN
    RAISE EXCEPTION 'L3 doğrudan atama yükünde teklif kaydı bulunamaz.';
  END IF;

  UPDATE public.loads
  SET carrier_offer_status = 'accepted',
      selected_payment_type = 'standard',
      standard_maturity_days = 30
  WHERE id = p_load_id;

  -- Var olan yönetici ataması firma/sürücü/araç ve kapasite kontrollerini yapar.
  PERFORM public.assign_load_to_driver(
    p_load_id,
    p_driver_id,
    p_vehicle_id
  );
END;
$function$;


REVOKE ALL ON FUNCTION public.publish_load_to_carriers(uuid,timestamptz)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_load_to_carriers(uuid,timestamptz)
  TO authenticated;

REVOKE ALL ON FUNCTION public.respond_to_carrier_offer(uuid,boolean,text,text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_carrier_offer(uuid,boolean,text,text)
  TO authenticated;

REVOKE ALL ON FUNCTION public.get_carrier_load_offers_v2()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_carrier_load_offers_v2()
  TO authenticated;

REVOKE ALL ON FUNCTION public.claim_multi_carrier_load_for_driver(uuid,uuid,uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_multi_carrier_load_for_driver(uuid,uuid,uuid)
  TO authenticated;

REVOKE ALL ON FUNCTION public.assign_l3_load_to_driver(uuid,uuid,uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_l3_load_to_driver(uuid,uuid,uuid)
  TO authenticated;

COMMIT;
