-- Lunaris: Bir aktif yük + bir sıradaki yük.
-- Sıradaki yük, mevcut yük teslimatı yönetici tarafından onaylanana
-- kadar loads tablosunda aktif duruma geçirilmez.

CREATE TABLE public.load_preassignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  load_id uuid NOT NULL UNIQUE REFERENCES public.loads(id) ON DELETE CASCADE,
  carrier_company_id uuid NOT NULL REFERENCES public.carrier_companies(id),
  driver_id uuid NOT NULL REFERENCES public.drivers(id),
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'activated', 'cancelled')),
  created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  activated_at timestamptz
);

CREATE UNIQUE INDEX load_preassignments_one_pending_driver
  ON public.load_preassignments(driver_id)
  WHERE status = 'pending';

CREATE UNIQUE INDEX load_preassignments_one_pending_vehicle
  ON public.load_preassignments(vehicle_id)
  WHERE status = 'pending';

ALTER TABLE public.load_preassignments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.load_preassignments FROM PUBLIC, anon, authenticated;


-- Taşıyıcı sürücü listesi: aktif yük ve bekleyen ön atama bilgileri.
CREATE OR REPLACE FUNCTION public.get_my_company_drivers()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_company_id uuid;
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Giriş yapmanız gerekiyor.';
  END IF;

  SELECT c.id INTO v_company_id
  FROM public.carrier_companies c
  JOIN public.profiles p ON p.id = c.owner_profile_id
  WHERE c.owner_profile_id = auth.uid()
    AND c.approval_status = 'approved'
    AND p.role = 'carrier'
    AND p.active = true;

  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Onaylı taşıyıcı firma bulunamadı.';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'profile_id', d.profile_id,
        'full_name', p.full_name,
        'phone', d.phone,
        'active', d.active,
        'active_load_count', (
          SELECT count(*)::integer
          FROM public.loads l
          WHERE l.driver_id = d.id
            AND l.status IN (
              'assigned'::public.load_status,
              'accepted'::public.load_status,
              'loading'::public.load_status,
              'in_transit'::public.load_status
            )
        ),
        'has_pending_preassignment', EXISTS (
          SELECT 1
          FROM public.load_preassignments lp
          WHERE lp.driver_id = d.id
            AND lp.status = 'pending'
        ),
        'current_active_load_id', (
          SELECT l.id
          FROM public.loads l
          WHERE l.driver_id = d.id
            AND l.status IN (
              'assigned'::public.load_status,
              'accepted'::public.load_status,
              'loading'::public.load_status,
              'in_transit'::public.load_status
            )
          ORDER BY l.created_at
          LIMIT 1
        ),
        'current_active_vehicle_id', (
          SELECT l.vehicle_id
          FROM public.loads l
          WHERE l.driver_id = d.id
            AND l.status IN (
              'assigned'::public.load_status,
              'accepted'::public.load_status,
              'loading'::public.load_status,
              'in_transit'::public.load_status
            )
          ORDER BY l.created_at
          LIMIT 1
        ),
        'is_available',
          d.active IS TRUE
          AND p.active IS TRUE
          AND (
            SELECT count(*)
            FROM public.loads l
            WHERE l.driver_id = d.id
              AND l.status IN (
                'assigned'::public.load_status,
                'accepted'::public.load_status,
                'loading'::public.load_status,
                'in_transit'::public.load_status
              )
          ) < 2
          AND NOT EXISTS (
            SELECT 1
            FROM public.load_preassignments lp
            WHERE lp.driver_id = d.id
              AND lp.status = 'pending'
          ),
        'vehicle_id', d.vehicle_id,
        'plate_number', v.plate_number,
        'brand', v.brand,
        'model', v.model,
        'capacity_tons', v.capacity_tons
      )
      ORDER BY p.full_name
    ),
    '[]'::jsonb
  )
  INTO v_result
  FROM public.drivers d
  JOIN public.profiles p ON p.id = d.profile_id
  LEFT JOIN public.vehicles v ON v.id = d.vehicle_id
  WHERE d.company_id = v_company_id;

  RETURN v_result;
END;
$function$;


-- Taşıyıcı ataması:
-- 0 aktif yük varsa normal atama.
-- 1 aktif yük varsa aynı sürücü + aynı araç için ön atama.
-- Diğer kombinasyonlar reddedilir.
CREATE OR REPLACE FUNCTION public.assign_my_carrier_load_to_driver(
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
  v_company_level smallint;
  v_driver_id uuid;
  v_load_company_id uuid;
  v_offer_status text;
  v_load_status text;
  v_vehicle_company_id uuid;
  v_vehicle_assigned_driver_id uuid;
  v_driver_active_load_count integer;
  v_vehicle_active_load_count integer;
BEGIN
  IF auth.uid() IS NULL
     OR public.current_app_role() <> 'carrier' THEN
    RAISE EXCEPTION 'Bu işlem için taşıyıcı firma yetkisi gereklidir.';
  END IF;

  SELECT cc.id, cc.carrier_level
  INTO v_company_id, v_company_level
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

  -- Kilit sırası: sürücü, araç, hedef yük.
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

  SELECT l.carrier_company_id, l.carrier_offer_status, l.status::text
  INTO v_load_company_id, v_offer_status, v_load_status
  FROM public.loads l
  WHERE l.id = p_load_id
  FOR UPDATE;

  IF NOT FOUND OR v_load_company_id IS DISTINCT FROM v_company_id THEN
    RAISE EXCEPTION 'Bu yük firmanıza ait değil veya bulunamadı.';
  END IF;

  IF v_company_level = 3 THEN
    IF EXISTS (
      SELECT 1
      FROM public.load_carrier_offers o
      WHERE o.load_id = p_load_id
    ) THEN
      RAISE EXCEPTION 'L3 firmasının doğrudan atama yükünde teklif kaydı bulunamaz.';
    END IF;

    UPDATE public.loads
    SET carrier_offer_status = 'accepted',
        selected_payment_type = 'standard',
        standard_maturity_days = 30
    WHERE id = p_load_id;
  ELSE
    IF v_offer_status IS DISTINCT FROM 'accepted' THEN
      RAISE EXCEPTION 'Yük teklifiniz kabul edilmiş olmalıdır.';
    END IF;
  END IF;

  IF v_load_status NOT IN ('created', 'rejected') THEN
    RAISE EXCEPTION 'Bu yük için atama yapılamaz. Mevcut durum: %', v_load_status;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.load_preassignments lp
    WHERE lp.status = 'pending'
      AND (lp.driver_id = v_driver_id OR lp.vehicle_id = p_vehicle_id)
  ) THEN
    RAISE EXCEPTION 'Bu sürücü veya araç için zaten sıradaki yük atanmış.';
  END IF;

  SELECT count(*)::integer INTO v_driver_active_load_count
  FROM public.loads l
  WHERE l.driver_id = v_driver_id
    AND l.status IN (
      'assigned'::public.load_status,
      'accepted'::public.load_status,
      'loading'::public.load_status,
      'in_transit'::public.load_status
    );

  SELECT count(*)::integer INTO v_vehicle_active_load_count
  FROM public.loads l
  WHERE l.vehicle_id = p_vehicle_id
    AND l.status IN (
      'assigned'::public.load_status,
      'accepted'::public.load_status,
      'loading'::public.load_status,
      'in_transit'::public.load_status
    );

  IF v_driver_active_load_count = 0
     AND v_vehicle_active_load_count = 0 THEN

    UPDATE public.loads
    SET driver_id = v_driver_id,
        vehicle_id = p_vehicle_id,
        status = 'assigned'::public.load_status,
        assigned_at = now(),
        assigned_by = auth.uid(),
        response_deadline = now() + interval '1 hour',
        accepted_at = NULL,
        rejection_reason = NULL
    WHERE id = p_load_id;

  ELSIF v_driver_active_load_count = 1
     AND v_vehicle_active_load_count = 1
     AND EXISTS (
       SELECT 1
       FROM public.loads l
       WHERE l.driver_id = v_driver_id
         AND l.vehicle_id = p_vehicle_id
         AND l.status IN (
           'assigned'::public.load_status,
           'accepted'::public.load_status,
           'loading'::public.load_status,
           'in_transit'::public.load_status
         )
     ) THEN

    INSERT INTO public.load_preassignments (
      load_id, carrier_company_id, driver_id, vehicle_id, created_by
    )
    VALUES (
      p_load_id, v_company_id, v_driver_id, p_vehicle_id, auth.uid()
    );

  ELSE
    RAISE EXCEPTION
      'Bu sürücü ve araç için uygun kapasite yok. Yalnızca boş araç veya aynı araçtaki tek aktif yük için ön atama yapılabilir.';
  END IF;
END;
$function$;


-- Yönetici ataması yalnızca boş sürücü ve boş araca yapılabilir.
CREATE OR REPLACE FUNCTION public.assign_load_to_driver(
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
  v_driver_company_id uuid;
  v_vehicle_company_id uuid;
  v_vehicle_driver_id uuid;
  v_offer_status text;
  v_driver_active_load_count integer;
  v_vehicle_active_load_count integer;
BEGIN
  IF auth.uid() IS NULL
     OR NOT COALESCE(
       public.current_app_role() = 'admin'
       OR (
         public.current_app_role() = 'staff'
         AND public.has_permission('assign_loads')
       ),
       false
     )
  THEN
    RAISE EXCEPTION 'Bu işlem için yetkiniz yok.';
  END IF;

  SELECT d.company_id INTO v_driver_company_id
  FROM public.drivers d
  JOIN public.profiles p ON p.id = d.profile_id
  WHERE d.id = p_driver_id
    AND d.active = true
    AND p.active = true
    AND p.role = 'driver'
  FOR UPDATE OF d;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Aktif sürücü hesabı bulunamadı.';
  END IF;

  SELECT v.company_id, v.assigned_driver_id
  INTO v_vehicle_company_id, v_vehicle_driver_id
  FROM public.vehicles v
  WHERE v.id = p_vehicle_id
    AND v.active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Aktif araç bulunamadı.';
  END IF;

  SELECT l.carrier_company_id, l.carrier_offer_status
  INTO v_company_id, v_offer_status
  FROM public.loads l
  WHERE l.id = p_load_id
    AND l.status IN (
      'created'::public.load_status,
      'rejected'::public.load_status
    )
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Yük bulunamadı veya atanabilecek durumda değil.';
  END IF;

  IF v_offer_status IS DISTINCT FROM 'accepted' THEN
    RAISE EXCEPTION 'Firma teklifi kabul etmeden sürücü ataması yapılamaz.';
  END IF;

  IF v_company_id IS NULL
     OR v_driver_company_id IS DISTINCT FROM v_company_id
     OR v_vehicle_company_id IS DISTINCT FROM v_company_id THEN
    RAISE EXCEPTION 'Yük, sürücü ve araç aynı taşıyıcı şirkete ait olmalıdır.';
  END IF;

  IF v_vehicle_driver_id IS NOT NULL
     AND v_vehicle_driver_id <> p_driver_id THEN
    RAISE EXCEPTION 'Bu araç başka bir sürücüye atanmış.';
  END IF;

  SELECT count(*)::integer INTO v_driver_active_load_count
  FROM public.loads l
  WHERE l.driver_id = p_driver_id
    AND l.status IN (
      'assigned'::public.load_status,
      'accepted'::public.load_status,
      'loading'::public.load_status,
      'in_transit'::public.load_status
    );

  SELECT count(*)::integer INTO v_vehicle_active_load_count
  FROM public.loads l
  WHERE l.vehicle_id = p_vehicle_id
    AND l.status IN (
      'assigned'::public.load_status,
      'accepted'::public.load_status,
      'loading'::public.load_status,
      'in_transit'::public.load_status
    );

  IF v_driver_active_load_count > 0
     OR v_vehicle_active_load_count > 0
     OR EXISTS (
       SELECT 1 FROM public.load_preassignments lp
       WHERE lp.status = 'pending'
         AND (lp.driver_id = p_driver_id OR lp.vehicle_id = p_vehicle_id)
     ) THEN
    RAISE EXCEPTION 'Yönetici ataması için sürücü ve araç tamamen boş olmalıdır.';
  END IF;

  UPDATE public.loads
  SET driver_id = p_driver_id,
      vehicle_id = p_vehicle_id,
      status = 'assigned'::public.load_status,
      assigned_at = now(),
      assigned_by = auth.uid(),
      response_deadline = now() + interval '1 hour',
      accepted_at = NULL,
      rejection_reason = NULL
  WHERE id = p_load_id;
END;
$function$;


-- Sürücüye sıradaki yükün yalnızca güvenli özet bilgilerini döndürür.
-- Tam adresleri ve yük üzerinde işlem yapma yetkisini vermez.
CREATE OR REPLACE FUNCTION public.get_my_driver_next_load()
RETURNS TABLE (
  id uuid,
  load_number text,
  pickup_city text,
  delivery_city text,
  cargo_type text,
  cargo_description text,
  tonnage numeric,
  pickup_at timestamptz,
  delivery_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_driver_id uuid;
BEGIN
  IF auth.uid() IS NULL
     OR public.current_app_role() IS DISTINCT FROM 'driver' THEN
    RAISE EXCEPTION 'Bu işlem için sürücü yetkisi gereklidir.';
  END IF;

  SELECT d.id INTO v_driver_id
  FROM public.drivers d
  JOIN public.profiles p ON p.id = d.profile_id
  WHERE d.profile_id = auth.uid()
    AND d.active IS TRUE
    AND p.active IS TRUE
    AND p.role = 'driver'
  LIMIT 1;

  IF v_driver_id IS NULL THEN
    RAISE EXCEPTION 'Aktif sürücü kaydı bulunamadı.';
  END IF;

  RETURN QUERY
  SELECT
    l.id,
    l.load_number::text,
    l.pickup_city,
    l.delivery_city,
    l.cargo_type,
    l.cargo_description,
    l.tonnage,
    l.pickup_at,
    l.delivery_at
  FROM public.load_preassignments lp
  JOIN public.loads l ON l.id = lp.load_id
  WHERE lp.driver_id = v_driver_id
    AND lp.status = 'pending'
    AND EXISTS (
      SELECT 1
      FROM public.loads current_load
      WHERE current_load.driver_id = v_driver_id
        AND current_load.vehicle_id = lp.vehicle_id
        AND current_load.status IN (
          'assigned'::public.load_status,
          'accepted'::public.load_status,
          'loading'::public.load_status,
          'in_transit'::public.load_status
        )
    )
  ORDER BY lp.created_at
  LIMIT 1;
END;
$function$;


-- Teslimat onayı: yedi belge onayını korur.
-- Ardından sıradaki yükü aynı transaction içinde aktif hale getirir.
CREATE OR REPLACE FUNCTION public.confirm_load_delivery(p_load_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_status public.load_status;
  v_driver_id uuid;
  v_vehicle_id uuid;
  v_locked_id uuid;
  v_preassignment_id uuid;
  v_next_load_id uuid;
  v_created_by uuid;
  v_next_status public.load_status;
  v_next_offer_status text;
  v_next_company_id uuid;
  v_preassignment_company_id uuid;
BEGIN
  IF auth.uid() IS NULL
     OR NOT COALESCE(
       public.current_app_role() = 'admin'
       OR (
         public.current_app_role() = 'staff'
         AND public.has_permission('review_departures')
         AND public.has_permission('review_invoices')
       ),
       false
     )
  THEN
    RAISE EXCEPTION 'Teslimatı onaylama yetkiniz yok.';
  END IF;

  -- Kilit sırası atama fonksiyonlarıyla aynıdır: sürücü, araç, yük.
  SELECT l.driver_id, l.vehicle_id
  INTO v_driver_id, v_vehicle_id
  FROM public.loads l
  WHERE l.id = p_load_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Yük bulunamadı.';
  END IF;

  IF v_driver_id IS NOT NULL THEN
    SELECT d.id INTO v_locked_id
    FROM public.drivers d
    WHERE d.id = v_driver_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Yükün sürücü kaydı bulunamadı.';
    END IF;
  END IF;

  IF v_vehicle_id IS NOT NULL THEN
    SELECT v.id INTO v_locked_id
    FROM public.vehicles v
    WHERE v.id = v_vehicle_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Yükün araç kaydı bulunamadı.';
    END IF;
  END IF;

  SELECT l.status, l.driver_id, l.vehicle_id
  INTO v_status, v_locked_id, v_next_load_id
  FROM public.loads l
  WHERE l.id = p_load_id
  FOR UPDATE;

  IF v_status IS DISTINCT FROM 'in_transit'::public.load_status THEN
    RAISE EXCEPTION 'Yük teslimat onayı için uygun durumda değil.';
  END IF;

  IF v_locked_id IS DISTINCT FROM v_driver_id
     OR v_next_load_id IS DISTINCT FROM v_vehicle_id THEN
    RAISE EXCEPTION 'Yükün sürücü veya araç ataması değişti. Yeniden deneyin.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.load_stage_evidence
    WHERE load_id = p_load_id
      AND stage = 'loading'
      AND evidence_type = 'loading_photo'
      AND review_status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Onaylanmış yükleme fotoğrafı eksik.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.load_stage_evidence
    WHERE load_id = p_load_id
      AND stage = 'loading'
      AND evidence_type = 'delivery_note'
      AND review_status = 'approved'
  ) THEN
    RAISE EXCEPTION 'İrsaliye eksik veya onaylanmamış.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.load_stage_evidence
    WHERE load_id = p_load_id
      AND stage = 'customs'
      AND evidence_type = 'packing_list'
      AND review_status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Packing List eksik veya onaylanmamış.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.load_stage_evidence
    WHERE load_id = p_load_id
      AND stage = 'customs'
      AND evidence_type = 'customs_document'
      AND review_status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Onaylanmış gümrük evrakı eksik.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.load_stage_evidence
    WHERE load_id = p_load_id
      AND stage = 'delivery'
      AND evidence_type = 'unloading_photo'
      AND review_status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Teslimat fotoğrafı eksik veya onaylanmamış.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.load_stage_evidence
    WHERE load_id = p_load_id
      AND stage = 'delivery'
      AND evidence_type = 'signed_cmr'
      AND review_status = 'approved'
  ) THEN
    RAISE EXCEPTION 'İmzalı CMR eksik veya onaylanmamış.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.load_stage_evidence
    WHERE load_id = p_load_id
      AND stage = 'delivery'
      AND evidence_type = 'carrier_invoice'
      AND review_status = 'approved'
  ) THEN
    RAISE EXCEPTION 'Taşıyıcı faturası onaylanmamış.';
  END IF;

  -- Bu güncelleme mevcut QuickPay/ödeme trigger'ını çalıştırır.
  UPDATE public.loads
  SET status = 'delivered'::public.load_status
  WHERE id = p_load_id;

  -- Aynı sürücü ve araca bağlı sıradaki yük varsa etkinleştir.
  SELECT lp.id, lp.load_id, lp.created_by, lp.carrier_company_id
  INTO v_preassignment_id, v_next_load_id, v_created_by, v_preassignment_company_id
  FROM public.load_preassignments lp
  WHERE lp.driver_id = v_driver_id
    AND lp.vehicle_id = v_vehicle_id
    AND lp.status = 'pending'
  FOR UPDATE;

  IF FOUND THEN
    SELECT l.status, l.carrier_offer_status, l.carrier_company_id
    INTO v_next_status, v_next_offer_status, v_next_company_id
    FROM public.loads l
    WHERE l.id = v_next_load_id
    FOR UPDATE;

    IF NOT FOUND
       OR v_next_status NOT IN (
         'created'::public.load_status,
         'rejected'::public.load_status
       )
       OR v_next_offer_status IS DISTINCT FROM 'accepted'
       OR v_next_company_id IS DISTINCT FROM v_preassignment_company_id THEN
      RAISE EXCEPTION 'Sıradaki yük etkinleştirilemiyor. Ön atama bilgilerini kontrol edin.';
    END IF;

    UPDATE public.loads
    SET driver_id = v_driver_id,
        vehicle_id = v_vehicle_id,
        status = 'assigned'::public.load_status,
        assigned_at = now(),
        assigned_by = v_created_by,
        response_deadline = now() + interval '1 hour',
        accepted_at = NULL,
        rejection_reason = NULL
    WHERE id = v_next_load_id;

    UPDATE public.load_preassignments
    SET status = 'activated',
        activated_at = now()
    WHERE id = v_preassignment_id;
  END IF;
END;
$function$;


-- Fonksiyon erişimleri.
REVOKE ALL ON FUNCTION public.get_my_company_drivers() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_company_drivers() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.assign_my_carrier_load_to_driver(uuid, uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_my_carrier_load_to_driver(uuid, uuid, uuid)
  TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.assign_load_to_driver(uuid, uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_load_to_driver(uuid, uuid, uuid)
  TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_my_driver_next_load() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_driver_next_load() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.confirm_load_delivery(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_load_delivery(uuid)
  TO authenticated, service_role;
