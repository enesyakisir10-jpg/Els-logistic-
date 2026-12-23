-- Sürücü müsaitliğini eski is_available değerinden değil,
-- aktif sefer durumlarından hesapla.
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
        'is_available',
          (
            d.active IS TRUE
            AND p.active IS TRUE
            AND NOT EXISTS (
              SELECT 1
              FROM public.loads l
              WHERE l.driver_id = d.id
                AND l.status IN (
                  'assigned'::public.load_status,
                  'accepted'::public.load_status,
                  'loading'::public.load_status,
                  'in_transit'::public.load_status
                )
            )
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


-- Eski is_available=false değeri atamayı engellemesin.
-- Aktif sefer kontrolü korunur.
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

  IF EXISTS (
    SELECT 1
    FROM public.loads l
    WHERE l.driver_id = v_driver_id
      AND l.id <> p_load_id
      AND l.status IN (
        'assigned'::public.load_status,
        'accepted'::public.load_status,
        'loading'::public.load_status,
        'in_transit'::public.load_status
      )
  ) THEN
    RAISE EXCEPTION 'Seçilen sürücünün devam eden başka bir seferi var.';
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

  IF EXISTS (
    SELECT 1
    FROM public.loads l
    WHERE l.vehicle_id = p_vehicle_id
      AND l.id <> p_load_id
      AND l.status IN (
        'assigned'::public.load_status,
        'accepted'::public.load_status,
        'loading'::public.load_status,
        'in_transit'::public.load_status
      )
  ) THEN
    RAISE EXCEPTION 'Seçilen araç başka bir aktif seferde kullanılıyor.';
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
