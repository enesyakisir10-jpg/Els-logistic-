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
  v_company_id uuid;
  v_permanent_vehicle_id uuid;
  v_load_vehicle_id uuid;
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

  SELECT d.id, d.company_id, d.vehicle_id
  INTO v_driver_id, v_company_id, v_permanent_vehicle_id
  FROM public.drivers d
  JOIN public.profiles p ON p.id = d.profile_id
  WHERE d.profile_id = auth.uid()
    AND p.role::text = 'driver'
    AND p.active = true
    AND d.active = true
    AND d.gps_sharing_enabled = true
  LIMIT 1;

  IF v_driver_id IS NULL THEN
    RAISE EXCEPTION 'Aktif GPS izni olan sürücü hesabı bulunamadı.';
  END IF;

  SELECT l.id, l.vehicle_id
  INTO v_load_id, v_load_vehicle_id
  FROM public.loads l
  WHERE l.driver_id = v_driver_id
    AND l.vehicle_id IS NOT NULL
    AND l.status IN ('assigned', 'accepted', 'loading', 'in_transit')
  ORDER BY l.created_at DESC
  LIMIT 1;

  v_vehicle_id := COALESCE(v_load_vehicle_id, v_permanent_vehicle_id);

  IF v_vehicle_id IS NULL THEN
    RAISE EXCEPTION 'Aktif sefer veya sürücü için atanmış araç bulunamadı.';
  END IF;

  PERFORM 1
  FROM public.vehicles v
  WHERE v.id = v_vehicle_id
    AND v.company_id = v_company_id
    AND v.active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'GPS için seçilen araç aktif değil veya sürücü şirketine ait değil.';
  END IF;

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
