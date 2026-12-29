
-- Lunaris: Her sürücü ve araç için en fazla iki aktif yük.
-- Her iki atama fonksiyonu da önce sürücüyü, sonra aracı kilitler.
-- Böylece aynı sürücü veya araç için eşzamanlı atamalar sıralanır.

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

  SELECT c.id
  INTO v_company_id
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
        'is_available',
          (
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
  v_driver_id uuid;
  v_load_company_id uuid;
  v_offer_status text;
  v_load_status text;
  v_vehicle_company_id uuid;
  v_vehicle_assigned_driver_id uuid;
  v_driver_active_load_count integer;
  v_vehicle_active_load_count integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Oturum açmanız gerekiyor.';
  END IF;

  IF public.current_app_role() <> 'carrier' THEN
    RAISE EXCEPTION 'Bu işlem için taşıyıcı firma yetkisi gereklidir.';
  END IF;

  SELECT cc.id
  INTO v_company_id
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

  SELECT l.carrier_company_id, l.carrier_offer_status, l.status::text
  INTO v_load_company_id, v_offer_status, v_load_status
  FROM public.loads l
  WHERE l.id = p_load_id
  FOR UPDATE;

  IF NOT FOUND OR v_load_company_id IS DISTINCT FROM v_company_id THEN
    RAISE EXCEPTION 'Bu yük firmanıza ait değil veya bulunamadı.';
  END IF;

  IF v_offer_status <> 'accepted' THEN
    RAISE EXCEPTION 'Yük teklifiniz kabul edilmiş olmalıdır.';
  END IF;

  IF v_load_status NOT IN ('created', 'rejected') THEN
    RAISE EXCEPTION 'Bu yük için sürücü ve araç ataması yapılamaz. Mevcut durum: %', v_load_status;
  END IF;

  -- Kilit sırası: önce sürücü.
  SELECT d.id
  INTO v_driver_id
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

  -- Ardından araç kilitlenir.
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

  -- Kilitler alındıktan sonra aktif yükler sayılır.
  SELECT count(*)::integer
  INTO v_driver_active_load_count
  FROM public.loads l
  WHERE l.driver_id = v_driver_id
    AND l.id <> p_load_id
    AND l.status IN (
      'assigned'::public.load_status,
      'accepted'::public.load_status,
      'loading'::public.load_status,
      'in_transit'::public.load_status
    );

  IF v_driver_active_load_count >= 2 THEN
    RAISE EXCEPTION 'Seçilen sürücünün zaten 2 aktif yükü var.';
  END IF;

  SELECT count(*)::integer
  INTO v_vehicle_active_load_count
  FROM public.loads l
  WHERE l.vehicle_id = p_vehicle_id
    AND l.id <> p_load_id
    AND l.status IN (
      'assigned'::public.load_status,
      'accepted'::public.load_status,
      'loading'::public.load_status,
      'in_transit'::public.load_status
    );

  IF v_vehicle_active_load_count >= 2 THEN
    RAISE EXCEPTION 'Seçilen aracın zaten 2 aktif yükü var.';
  END IF;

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
END;
$function$;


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
  IF NOT (
    public.current_app_role() = 'admin'
    OR (
      public.current_app_role() = 'staff'
      AND public.has_permission('assign_loads')
    )
  ) THEN
    RAISE EXCEPTION 'Bu işlem için yetkiniz yok.';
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

  -- Kilit sırası taşıyıcı fonksiyonuyla aynıdır: sürücü, sonra araç.
  SELECT d.company_id
  INTO v_driver_company_id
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

  IF v_company_id IS NULL
     OR v_driver_company_id IS DISTINCT FROM v_company_id
     OR v_vehicle_company_id IS DISTINCT FROM v_company_id THEN
    RAISE EXCEPTION 'Yük, sürücü ve araç aynı taşıyıcı şirkete ait olmalıdır.';
  END IF;

  IF v_vehicle_driver_id IS NOT NULL
     AND v_vehicle_driver_id <> p_driver_id THEN
    RAISE EXCEPTION 'Bu araç başka bir sürücüye atanmış.';
  END IF;

  SELECT count(*)::integer
  INTO v_driver_active_load_count
  FROM public.loads l
  WHERE l.driver_id = p_driver_id
    AND l.id <> p_load_id
    AND l.status IN (
      'assigned'::public.load_status,
      'accepted'::public.load_status,
      'loading'::public.load_status,
      'in_transit'::public.load_status
    );

  IF v_driver_active_load_count >= 2 THEN
    RAISE EXCEPTION 'Seçilen sürücünün zaten 2 aktif yükü var.';
  END IF;

  SELECT count(*)::integer
  INTO v_vehicle_active_load_count
  FROM public.loads l
  WHERE l.vehicle_id = p_vehicle_id
    AND l.id <> p_load_id
    AND l.status IN (
      'assigned'::public.load_status,
      'accepted'::public.load_status,
      'loading'::public.load_status,
      'in_transit'::public.load_status
    );

  IF v_vehicle_active_load_count >= 2 THEN
    RAISE EXCEPTION 'Seçilen aracın zaten 2 aktif yükü var.';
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
