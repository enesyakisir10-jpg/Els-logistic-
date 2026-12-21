-- 1. Separate customs locations; preserve the legacy column.
ALTER TABLE public.loads
  ADD COLUMN IF NOT EXISTS pickup_customs_location text,
  ADD COLUMN IF NOT EXISTS delivery_customs_location text;

UPDATE public.loads
SET delivery_customs_location = customs_location
WHERE delivery_customs_location IS NULL
  AND customs_location IS NOT NULL;


-- 2. Carrier self-assignment.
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
    AND d.is_available IS TRUE
    AND p.active IS TRUE
    AND p.role = 'driver'
  LIMIT 1
  FOR UPDATE OF d;

  IF v_driver_id IS NULL THEN
    RAISE EXCEPTION 'Seçilen sürücü firmanıza ait aktif ve müsait bir sürücü değil.';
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

REVOKE ALL ON FUNCTION public.assign_my_carrier_load_to_driver(uuid, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.assign_my_carrier_load_to_driver(uuid, uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.assign_my_carrier_load_to_driver(uuid, uuid, uuid) TO authenticated;


-- 3. Carrier offers with both customs locations.
CREATE OR REPLACE FUNCTION public.get_carrier_load_offers_v2()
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
  delivery_customs_location text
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
    l.id,
    l.load_number::text,
    l.pickup_address,
    l.delivery_address,
    l.cargo_type,
    l.cargo_description,
    l.tonnage,
    l.pickup_at,
    l.customs_location,
    l.agreed_price,
    l.currency,
    l.carrier_offer_status::text,
    l.response_deadline,
    l.created_at,
    l.delivery_at,
    l.pickup_customs_location,
    l.delivery_customs_location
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

REVOKE ALL ON FUNCTION public.get_carrier_load_offers_v2() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_carrier_load_offers_v2() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_carrier_load_offers_v2() TO authenticated;


-- 4. Carrier completed-load history with both customs locations.
CREATE OR REPLACE FUNCTION public.get_my_carrier_completed_loads_v2()
RETURNS TABLE (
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
  delivery_customs_location text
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
    l.id,
    l.load_number::text,
    l.pickup_address,
    l.delivery_address,
    l.cargo_type,
    l.cargo_description,
    l.tonnage,
    l.pickup_at,
    l.delivery_at,
    l.customs_location,
    l.agreed_price,
    l.currency,
    l.status::text,
    l.created_at,
    l.pickup_customs_location,
    l.delivery_customs_location
  FROM public.loads l
  WHERE l.carrier_company_id = v_company_id
    AND l.status IN (
      'delivered'::public.load_status,
      'completed'::public.load_status
    )
  ORDER BY l.delivery_at DESC NULLS LAST, l.created_at DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_carrier_completed_loads_v2() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_carrier_completed_loads_v2() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_my_carrier_completed_loads_v2() TO authenticated;


-- 5. Driver loads with both customs locations; never expose agreed_price.
CREATE OR REPLACE FUNCTION public.get_my_driver_loads_v3()
RETURNS TABLE (
  id uuid,
  load_number text,
  pickup_address text,
  delivery_address text,
  cargo_type text,
  cargo_description text,
  tonnage numeric,
  pickup_at timestamptz,
  delivery_at timestamptz,
  customs_location text,
  status text,
  pickup_customs_location text,
  delivery_customs_location text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_driver_id uuid;
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() <> 'driver' THEN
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
    l.pickup_address,
    l.delivery_address,
    l.cargo_type,
    l.cargo_description,
    l.tonnage,
    l.pickup_at,
    l.delivery_at,
    l.customs_location,
    l.status::text,
    l.pickup_customs_location,
    l.delivery_customs_location
  FROM public.loads l
  WHERE l.driver_id = v_driver_id
    AND l.status IN (
      'assigned'::public.load_status,
      'accepted'::public.load_status,
      'loading'::public.load_status,
      'in_transit'::public.load_status,
      'delivered'::public.load_status,
      'completed'::public.load_status
    )
  ORDER BY l.created_at DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_driver_loads_v3() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_driver_loads_v3() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_my_driver_loads_v3() TO authenticated;


-- 6. Admin/staff address editing with two separate customs locations.
CREATE OR REPLACE FUNCTION public.update_load_addresses(
  p_load_id uuid,
  p_pickup_address text,
  p_delivery_address text,
  p_pickup_customs_location text,
  p_delivery_customs_location text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_role text;
BEGIN
  v_role := public.current_app_role();

  IF v_role = 'staff' THEN
    IF NOT public.has_permission('assign_loads') THEN
      RAISE EXCEPTION 'Bu işlem için yetkiniz bulunmuyor.';
    END IF;
  ELSIF v_role <> 'admin' THEN
    RAISE EXCEPTION 'Bu işlem için yönetici yetkisi gereklidir.';
  END IF;

  IF p_pickup_address IS NULL OR length(trim(p_pickup_address)) = 0
     OR p_delivery_address IS NULL OR length(trim(p_delivery_address)) = 0 THEN
    RAISE EXCEPTION 'Alış ve teslimat adresleri zorunludur.';
  END IF;

  UPDATE public.loads
  SET pickup_address = trim(p_pickup_address),
      delivery_address = trim(p_delivery_address),
      pickup_customs_location = NULLIF(trim(coalesce(p_pickup_customs_location, '')), ''),
      delivery_customs_location = NULLIF(trim(coalesce(p_delivery_customs_location, '')), ''),
      customs_location = NULLIF(trim(coalesce(p_delivery_customs_location, '')), '')
  WHERE id = p_load_id
    AND carrier_offer_status = 'accepted'
    AND status IN (
      'created'::public.load_status,
      'rejected'::public.load_status,
      'assigned'::public.load_status,
      'accepted'::public.load_status,
      'loading'::public.load_status,
      'in_transit'::public.load_status
    );

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Yük bulunamadı veya adresleri düzenlenebilir durumda değil.';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_load_addresses(uuid, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_load_addresses(uuid, text, text, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.update_load_addresses(uuid, text, text, text, text) TO authenticated;
