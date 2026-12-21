-- Sürücüye tam adres gösterilmesi için yönetici onay alanı.
ALTER TABLE public.loads
ADD COLUMN IF NOT EXISTS driver_addresses_released boolean NOT NULL DEFAULT false;

-- Yönetici adresleri her değiştirdiğinde önceki onayı kaldır.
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
    IF public.has_permission('assign_loads') IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Bu işlem için yetkiniz bulunmuyor.';
    END IF;
  ELSIF v_role IS DISTINCT FROM 'admin' THEN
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
      customs_location = NULLIF(trim(coalesce(p_delivery_customs_location, '')), ''),
      driver_addresses_released = CASE
        WHEN pickup_address IS DISTINCT FROM trim(p_pickup_address)
          OR delivery_address IS DISTINCT FROM trim(p_delivery_address)
          OR pickup_customs_location IS DISTINCT FROM NULLIF(trim(coalesce(p_pickup_customs_location, '')), '')
          OR delivery_customs_location IS DISTINCT FROM NULLIF(trim(coalesce(p_delivery_customs_location, '')), '')
        THEN false
        ELSE driver_addresses_released
      END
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

-- Yönetici/staff tam adresleri sürücüye açabilir.
CREATE OR REPLACE FUNCTION public.release_load_addresses_to_driver(
  p_load_id uuid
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
    IF public.has_permission('assign_loads') IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Bu işlem için yetkiniz bulunmuyor.';
    END IF;
  ELSIF v_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Bu işlem için yönetici yetkisi gereklidir.';
  END IF;

  UPDATE public.loads
  SET driver_addresses_released = true
  WHERE id = p_load_id
    AND carrier_offer_status = 'accepted'
    AND driver_id IS NOT NULL
    AND length(trim(coalesce(pickup_address, ''))) > 0
    AND length(trim(coalesce(delivery_address, ''))) > 0
    AND status IN (
      'assigned'::public.load_status,
      'accepted'::public.load_status,
      'loading'::public.load_status,
      'in_transit'::public.load_status
    );

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sürücü atanmamış veya adresleri henüz hazır olmayan taşıma.';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.release_load_addresses_to_driver(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.release_load_addresses_to_driver(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.release_load_addresses_to_driver(uuid) TO authenticated;

-- Sürücü RPC'si: onay yoksa yalnızca şehirleri döndürür.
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
  IF auth.uid() IS NULL OR public.current_app_role() IS DISTINCT FROM 'driver' THEN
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
    CASE
      WHEN l.driver_addresses_released THEN l.pickup_address
      ELSE COALESCE(NULLIF(l.pickup_city, ''), 'Tam adres yönetici onayı bekliyor')
    END,
    CASE
      WHEN l.driver_addresses_released THEN l.delivery_address
      ELSE COALESCE(NULLIF(l.delivery_city, ''), 'Tam adres yönetici onayı bekliyor')
    END,
    l.cargo_type,
    l.cargo_description,
    l.tonnage,
    l.pickup_at,
    l.delivery_at,
    CASE WHEN l.driver_addresses_released THEN l.customs_location ELSE NULL END,
    l.status::text,
    CASE WHEN l.driver_addresses_released THEN l.pickup_customs_location ELSE NULL END,
    CASE WHEN l.driver_addresses_released THEN l.delivery_customs_location ELSE NULL END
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

-- Eski RPC tam adresleri onaysız döndürdüğü için erişimini tamamen kapat.
REVOKE ALL ON FUNCTION public.get_my_driver_loads() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_my_driver_loads() FROM anon;
REVOKE ALL ON FUNCTION public.get_my_driver_loads() FROM authenticated;

-- Eski adres güncelleme sürümlerini tamamen devre dışı bırak.
REVOKE ALL ON FUNCTION public.update_load_addresses(uuid, text, text)
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.update_load_addresses(uuid, text, text, text)
FROM PUBLIC, anon, authenticated;

-- Yalnızca onay sıfırlama mantığı bulunan güncel sürüme izin ver.
REVOKE ALL ON FUNCTION public.update_load_addresses(uuid, text, text, text, text)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.update_load_addresses(uuid, text, text, text, text)
TO authenticated;
