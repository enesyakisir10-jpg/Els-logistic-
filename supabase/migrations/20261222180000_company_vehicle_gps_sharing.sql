-- Sefer olmadan da manuel GPS paylaşımına izin ver.
ALTER TABLE public.vehicle_location_history
  ALTER COLUMN load_id DROP NOT NULL;

-- Sürücünün GPS paylaşım iznini kendi hesabı üzerinden yönet.
CREATE OR REPLACE FUNCTION public.set_my_gps_sharing(p_enabled boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_updated integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Oturum bulunamadı.';
  END IF;

  UPDATE public.drivers d
  SET
    gps_sharing_enabled = p_enabled,
    location_consent_at = CASE
      WHEN p_enabled THEN now()
      ELSE d.location_consent_at
    END
  FROM public.profiles p
  WHERE d.profile_id = auth.uid()
    AND p.id = d.profile_id
    AND p.role::text = 'driver'
    AND p.active = true
    AND d.active = true;

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  IF v_updated = 0 THEN
    RAISE EXCEPTION 'Aktif sürücü hesabı bulunamadı.';
  END IF;
END;
$function$;

-- Konum kaydı yalnızca paylaşım izni açık olan sürücünün kendi aktif aracına yazılır.
-- Aktif sefer yoksa load_id NULL kalır.
CREATE OR REPLACE FUNCTION public.record_my_vehicle_location(
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_m double precision DEFAULT NULL,
  p_speed_mps double precision DEFAULT NULL,
  p_heading_deg double precision DEFAULT NULL,
  p_recorded_at timestamp with time zone DEFAULT now()
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_driver_id uuid;
  v_vehicle_id uuid;
  v_load_id uuid;
  v_location_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Oturum bulunamadı.';
  END IF;

  IF p_latitude IS NULL OR p_longitude IS NULL
     OR p_latitude < -90 OR p_latitude > 90
     OR p_longitude < -180 OR p_longitude > 180 THEN
    RAISE EXCEPTION 'Geçersiz konum bilgisi.';
  END IF;

  SELECT d.id, d.vehicle_id
  INTO v_driver_id, v_vehicle_id
  FROM public.drivers d
  JOIN public.profiles p ON p.id = d.profile_id
  JOIN public.vehicles v ON v.id = d.vehicle_id
  WHERE d.profile_id = auth.uid()
    AND p.role::text = 'driver'
    AND p.active = true
    AND d.active = true
    AND d.gps_sharing_enabled = true
    AND v.active = true
  LIMIT 1;

  IF v_driver_id IS NULL OR v_vehicle_id IS NULL THEN
    RAISE EXCEPTION 'Aktif GPS izni veya sürücüye atanmış araç bulunamadı.';
  END IF;

  SELECT l.id
  INTO v_load_id
  FROM public.loads l
  WHERE l.driver_id = v_driver_id
    AND l.vehicle_id = v_vehicle_id
    AND l.status IN ('assigned', 'accepted', 'loading', 'in_transit')
  ORDER BY l.created_at DESC
  LIMIT 1;

  INSERT INTO public.vehicle_location_history (
    driver_id, vehicle_id, load_id,
    latitude, longitude, accuracy_m,
    speed_mps, heading_deg, recorded_at
  )
  VALUES (
    v_driver_id, v_vehicle_id, v_load_id,
    p_latitude, p_longitude, p_accuracy_m,
    p_speed_mps, p_heading_deg,
    COALESCE(p_recorded_at, now())
  )
  RETURNING id INTO v_location_id;

  UPDATE public.drivers
  SET last_location_at = COALESCE(p_recorded_at, now())
  WHERE id = v_driver_id;

  RETURN v_location_id;
END;
$function$;

-- Taşıyıcı yalnızca kendi şirketinin araçlarının son konumlarını görebilir.
-- company_id parametresi yoktur; şirket oturum profilinden belirlenir.
CREATE OR REPLACE FUNCTION public.get_my_company_vehicle_locations()
RETURNS TABLE(
  vehicle_id uuid,
  plate_number text,
  driver_name text,
  company_name text,
  latitude double precision,
  longitude double precision,
  accuracy_m double precision,
  speed_mps double precision,
  heading_deg double precision,
  recorded_at timestamp with time zone,
  load_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_company_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Oturum bulunamadı.';
  END IF;

  SELECT p.company_id
  INTO v_company_id
  FROM public.profiles p
  WHERE p.id = auth.uid()
    AND p.role::text = 'carrier'
    AND p.active = true;

  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Aktif taşıyıcı şirket hesabı bulunamadı.';
  END IF;

  RETURN QUERY
  SELECT DISTINCT ON (v.id)
    v.id,
    v.plate_number::text,
    COALESCE(dp.full_name, '')::text,
    COALESCE(cc.company_name, '')::text,
    h.latitude,
    h.longitude,
    h.accuracy_m,
    h.speed_mps,
    h.heading_deg,
    h.recorded_at,
    h.load_id
  FROM public.vehicle_location_history h
  JOIN public.vehicles v ON v.id = h.vehicle_id
  LEFT JOIN public.drivers d ON d.id = h.driver_id
  LEFT JOIN public.profiles dp ON dp.id = d.profile_id
  LEFT JOIN public.carrier_companies cc ON cc.id = v.company_id
  WHERE v.company_id = v_company_id
    AND v.active = true
  ORDER BY v.id, h.recorded_at DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_my_gps_sharing(boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_company_vehicle_locations() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.set_my_gps_sharing(boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_company_vehicle_locations() TO authenticated;

GRANT EXECUTE ON FUNCTION public.record_my_vehicle_location(
  double precision, double precision, double precision,
  double precision, double precision, timestamp with time zone
) TO authenticated;
