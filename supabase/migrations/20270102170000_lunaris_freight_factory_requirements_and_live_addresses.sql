BEGIN;

-- 1. Fabrika yükü: ödeme vadesi, gümrükler ve araç gereksinimleri.
ALTER TABLE public.lunaris_freight_loads
  ADD COLUMN IF NOT EXISTS factory_payment_due_at date,
  ADD COLUMN IF NOT EXISTS pickup_customs_location text,
  ADD COLUMN IF NOT EXISTS delivery_customs_location text,
  ADD COLUMN IF NOT EXISTS vehicle_type text,
  ADD COLUMN IF NOT EXISTS required_capacity_tons numeric(10,2),
  ADD COLUMN IF NOT EXISTS required_length_mm integer,
  ADD COLUMN IF NOT EXISTS required_width_mm integer,
  ADD COLUMN IF NOT EXISTS required_height_mm integer,
  ADD COLUMN IF NOT EXISTS required_pallet_capacity integer;

ALTER TABLE public.loads
  ADD COLUMN IF NOT EXISTS vehicle_type text,
  ADD COLUMN IF NOT EXISTS required_capacity_tons numeric(10,2),
  ADD COLUMN IF NOT EXISTS required_length_mm integer,
  ADD COLUMN IF NOT EXISTS required_width_mm integer,
  ADD COLUMN IF NOT EXISTS required_height_mm integer,
  ADD COLUMN IF NOT EXISTS required_pallet_capacity integer;

-- 2. Adres değişikliklerinin denetim geçmişi.
CREATE TABLE IF NOT EXISTS public.lunaris_freight_address_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  freight_load_id uuid NOT NULL REFERENCES public.lunaris_freight_loads(id) ON DELETE CASCADE,
  linked_load_id uuid NOT NULL REFERENCES public.loads(id) ON DELETE CASCADE,
  changed_by uuid NOT NULL,
  old_values jsonb NOT NULL,
  new_values jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.lunaris_freight_address_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lunaris_freight_address_history FROM PUBLIC, anon, authenticated;

-- 3. Fabrika yük oluşturma RPC'sini yeni alanlarla güncelle.
DROP FUNCTION IF EXISTS public.factory_create_freight_load(
  uuid,text,text,text,text,text,text,numeric,text,text,numeric,timestamptz,timestamptz,text
);

CREATE FUNCTION public.factory_create_freight_load(
  p_factory_company_id uuid,
  p_pickup_address text,
  p_pickup_city text,
  p_pickup_country text,
  p_delivery_address text,
  p_delivery_city text,
  p_delivery_country text,
  p_initial_factory_price numeric,
  p_cargo_type text DEFAULT NULL,
  p_cargo_description text DEFAULT NULL,
  p_tonnage numeric DEFAULT NULL,
  p_pickup_at timestamptz DEFAULT NULL,
  p_delivery_at timestamptz DEFAULT NULL,
  p_customs_location text DEFAULT NULL,
  p_factory_payment_due_at date DEFAULT NULL,
  p_pickup_customs_location text DEFAULT NULL,
  p_delivery_customs_location text DEFAULT NULL,
  p_vehicle_type text DEFAULT NULL,
  p_required_capacity_tons numeric DEFAULT NULL,
  p_required_length_mm integer DEFAULT NULL,
  p_required_width_mm integer DEFAULT NULL,
  p_required_height_mm integer DEFAULT NULL,
  p_required_pallet_capacity integer DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_load_id uuid;
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.is_factory_member(p_factory_company_id) THEN
    RAISE EXCEPTION 'Fabrika erişim yetkiniz yok.';
  END IF;

  IF p_initial_factory_price IS NULL
     OR p_initial_factory_price <= 200
     OR mod(p_initial_factory_price, 50) <> 0 THEN
    RAISE EXCEPTION 'Fiyat 200 EUR üzerinde ve 50 EUR katı olmalıdır.';
  END IF;

  IF NULLIF(trim(p_pickup_address), '') IS NULL
     OR NULLIF(trim(p_pickup_city), '') IS NULL
     OR NULLIF(trim(p_pickup_country), '') IS NULL
     OR NULLIF(trim(p_delivery_address), '') IS NULL
     OR NULLIF(trim(p_delivery_city), '') IS NULL
     OR NULLIF(trim(p_delivery_country), '') IS NULL THEN
    RAISE EXCEPTION 'Alış ve teslimat adresleri eksiksiz girilmelidir.';
  END IF;

  IF p_required_capacity_tons IS NOT NULL AND p_required_capacity_tons <= 0
     OR p_required_length_mm IS NOT NULL AND p_required_length_mm <= 0
     OR p_required_width_mm IS NOT NULL AND p_required_width_mm <= 0
     OR p_required_height_mm IS NOT NULL AND p_required_height_mm <= 0
     OR p_required_pallet_capacity IS NOT NULL AND p_required_pallet_capacity <= 0 THEN
    RAISE EXCEPTION 'Araç kapasitesi ve ölçüleri pozitif olmalıdır.';
  END IF;

  INSERT INTO public.lunaris_freight_loads (
    factory_company_id, created_by,
    pickup_address, pickup_city, pickup_country,
    delivery_address, delivery_city, delivery_country,
    initial_factory_price, current_factory_price,
    cargo_type, cargo_description, tonnage,
    pickup_at, delivery_at, customs_location,
    factory_payment_due_at,
    pickup_customs_location, delivery_customs_location,
    vehicle_type, required_capacity_tons,
    required_length_mm, required_width_mm, required_height_mm,
    required_pallet_capacity,
    status, negotiation_turn
  )
  VALUES (
    p_factory_company_id, auth.uid(),
    trim(p_pickup_address), trim(p_pickup_city), trim(p_pickup_country),
    trim(p_delivery_address), trim(p_delivery_city), trim(p_delivery_country),
    p_initial_factory_price, p_initial_factory_price,
    p_cargo_type, p_cargo_description, p_tonnage,
    p_pickup_at, p_delivery_at, p_customs_location,
    p_factory_payment_due_at,
    NULLIF(trim(p_pickup_customs_location), ''),
    NULLIF(trim(p_delivery_customs_location), ''),
    NULLIF(trim(p_vehicle_type), ''),
    p_required_capacity_tons,
    p_required_length_mm, p_required_width_mm, p_required_height_mm,
    p_required_pallet_capacity,
    'submitted', 'admin'
  )
  RETURNING id INTO v_load_id;

  INSERT INTO public.lunaris_freight_price_history (
    freight_load_id, offered_by, offered_by_user_id, offered_price
  )
  VALUES (v_load_id, 'factory', auth.uid(), p_initial_factory_price);

  RETURN v_load_id;
END;
$$;

REVOKE ALL ON FUNCTION public.factory_create_freight_load(
  uuid,text,text,text,text,text,text,numeric,text,text,numeric,timestamptz,timestamptz,text,
  date,text,text,text,numeric,integer,integer,integer,integer
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.factory_create_freight_load(
  uuid,text,text,text,text,text,text,numeric,text,text,numeric,timestamptz,timestamptz,text,
  date,text,text,text,numeric,integer,integer,integer,integer
) TO authenticated;

-- 4. Fabrika kendi yüklerinin yeni alanlarını da okuyabilir.
DROP FUNCTION IF EXISTS public.get_my_factory_freight_loads();

CREATE FUNCTION public.get_my_factory_freight_loads()
RETURNS TABLE (
  id uuid,
  load_number text,
  pickup_address text,
  pickup_city text,
  pickup_country text,
  delivery_address text,
  delivery_city text,
  delivery_country text,
  cargo_type text,
  cargo_description text,
  tonnage numeric,
  pickup_at timestamptz,
  delivery_at timestamptz,
  initial_factory_price numeric,
  current_factory_price numeric,
  agreed_factory_price numeric,
  status text,
  negotiation_turn text,
  published_at timestamptz,
  carrier_accepted_at timestamptz,
  created_at timestamptz,
  factory_payment_due_at date,
  pickup_customs_location text,
  delivery_customs_location text,
  vehicle_type text,
  required_capacity_tons numeric,
  required_length_mm integer,
  required_width_mm integer,
  required_height_mm integer,
  required_pallet_capacity integer,
  linked_load_id uuid,
  load_status text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Oturum gerekli.';
  END IF;

  RETURN QUERY
  SELECT
    f.id, f.load_number,
    f.pickup_address, f.pickup_city, f.pickup_country,
    f.delivery_address, f.delivery_city, f.delivery_country,
    f.cargo_type, f.cargo_description, f.tonnage,
    f.pickup_at, f.delivery_at,
    f.initial_factory_price, f.current_factory_price, f.agreed_factory_price,
    f.status, f.negotiation_turn,
    f.published_at, f.carrier_accepted_at, f.created_at,
    f.factory_payment_due_at,
    f.pickup_customs_location, f.delivery_customs_location,
    f.vehicle_type, f.required_capacity_tons,
    f.required_length_mm, f.required_width_mm, f.required_height_mm,
    f.required_pallet_capacity,
    f.linked_load_id, l.status::text
  FROM public.lunaris_freight_loads f
  LEFT JOIN public.loads l ON l.id = f.linked_load_id
  WHERE public.is_factory_member(f.factory_company_id)
  ORDER BY f.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_factory_freight_loads() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_factory_freight_loads() TO authenticated;

-- 5. Yayınlanan Freight yüküne araç gereksinimlerini ve gümrükleri aktar.
-- Böylece mevcut QuickPay yayın RPC'sinin gövdesini değiştirmek gerekmez.
CREATE OR REPLACE FUNCTION public.copy_lunaris_freight_requirements_to_load()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  f public.lunaris_freight_loads%ROWTYPE;
BEGIN
  SELECT * INTO f
  FROM public.lunaris_freight_loads
  WHERE load_number = NEW.load_number
    AND status = 'agreed'
    AND linked_load_id IS NULL
  LIMIT 1;

  IF FOUND THEN
    NEW.pickup_customs_location := f.pickup_customs_location;
    NEW.delivery_customs_location := f.delivery_customs_location;
    NEW.vehicle_type := f.vehicle_type;
    NEW.required_capacity_tons := f.required_capacity_tons;
    NEW.required_length_mm := f.required_length_mm;
    NEW.required_width_mm := f.required_width_mm;
    NEW.required_height_mm := f.required_height_mm;
    NEW.required_pallet_capacity := f.required_pallet_capacity;
    NEW.customs_location := COALESCE(f.customs_location, f.delivery_customs_location);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_copy_lunaris_freight_requirements ON public.loads;

CREATE TRIGGER trg_copy_lunaris_freight_requirements
BEFORE INSERT ON public.loads
FOR EACH ROW
EXECUTE FUNCTION public.copy_lunaris_freight_requirements_to_load();

-- 6. Fabrika, yalnızca kendi yükü taşımaya başladıktan sonra adresleri güncelleyebilir.
CREATE OR REPLACE FUNCTION public.factory_update_freight_addresses(
  p_freight_load_id uuid,
  p_pickup_customs_location text DEFAULT NULL,
  p_delivery_customs_location text DEFAULT NULL,
  p_delivery_address text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  f public.lunaris_freight_loads%ROWTYPE;
  l public.loads%ROWTYPE;
  v_old jsonb;
  v_new jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Oturum gerekli.';
  END IF;

  SELECT * INTO f
  FROM public.lunaris_freight_loads
  WHERE id = p_freight_load_id
  FOR UPDATE;

  IF NOT FOUND OR NOT public.is_factory_member(f.factory_company_id) THEN
    RAISE EXCEPTION 'Bu yük için fabrika erişim yetkiniz yok.';
  END IF;

  IF f.linked_load_id IS NULL THEN
    RAISE EXCEPTION 'Yük henüz taşıyıcıya bağlanmadı.';
  END IF;

  SELECT * INTO l
  FROM public.loads
  WHERE id = f.linked_load_id
  FOR UPDATE;

  IF NOT FOUND
     OR l.driver_id IS NULL
     OR l.vehicle_id IS NULL
     OR l.driver_addresses_released IS DISTINCT FROM true
     OR l.status <> 'in_transit'::public.load_status THEN
    RAISE EXCEPTION 'Adresler yalnızca taşıma başladıktan sonra güncellenebilir.';
  END IF;

  IF p_delivery_address IS NOT NULL
     AND NULLIF(trim(p_delivery_address), '') IS NULL THEN
    RAISE EXCEPTION 'Yeni teslimat adresi boş bırakılamaz.';
  END IF;

  v_old := jsonb_build_object(
    'pickup_customs_location', l.pickup_customs_location,
    'delivery_customs_location', l.delivery_customs_location,
    'delivery_address', l.delivery_address
  );

  UPDATE public.lunaris_freight_loads
  SET pickup_customs_location =
        CASE WHEN p_pickup_customs_location IS NULL
          THEN pickup_customs_location
          ELSE NULLIF(trim(p_pickup_customs_location), '') END,
      delivery_customs_location =
        CASE WHEN p_delivery_customs_location IS NULL
          THEN delivery_customs_location
          ELSE NULLIF(trim(p_delivery_customs_location), '') END,
      delivery_address =
        CASE WHEN p_delivery_address IS NULL
          THEN delivery_address ELSE trim(p_delivery_address) END,
      updated_at = now()
  WHERE id = p_freight_load_id;

  UPDATE public.loads
  SET pickup_customs_location =
        CASE WHEN p_pickup_customs_location IS NULL
          THEN pickup_customs_location
          ELSE NULLIF(trim(p_pickup_customs_location), '') END,
      delivery_customs_location =
        CASE WHEN p_delivery_customs_location IS NULL
          THEN delivery_customs_location
          ELSE NULLIF(trim(p_delivery_customs_location), '') END,
      delivery_address =
        CASE WHEN p_delivery_address IS NULL
          THEN delivery_address ELSE trim(p_delivery_address) END
  WHERE id = f.linked_load_id;

  v_new := jsonb_build_object(
    'pickup_customs_location',
      CASE WHEN p_pickup_customs_location IS NULL THEN l.pickup_customs_location
           ELSE NULLIF(trim(p_pickup_customs_location), '') END,
    'delivery_customs_location',
      CASE WHEN p_delivery_customs_location IS NULL THEN l.delivery_customs_location
           ELSE NULLIF(trim(p_delivery_customs_location), '') END,
    'delivery_address',
      CASE WHEN p_delivery_address IS NULL THEN l.delivery_address
           ELSE trim(p_delivery_address) END
  );

  INSERT INTO public.lunaris_freight_address_history (
    freight_load_id, linked_load_id, changed_by, old_values, new_values
  )
  VALUES (f.id, l.id, auth.uid(), v_old, v_new);
END;
$$;

REVOKE ALL ON FUNCTION public.factory_update_freight_addresses(uuid,text,text,text)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.factory_update_freight_addresses(uuid,text,text,text)
TO authenticated;

-- 7. Sadece ilgili sürücüye özel Realtime Broadcast.
-- Bildirimde adres veya finansal bilgi taşınmaz; Android güvenli RPC'yi yeniler.
DROP POLICY IF EXISTS "driver_receives_own_load_address_updates" ON realtime.messages;

CREATE POLICY "driver_receives_own_load_address_updates"
ON realtime.messages
FOR SELECT
TO authenticated
USING (
  realtime.topic() = 'driver:' || auth.uid()::text
);

CREATE OR REPLACE FUNCTION public.broadcast_lunaris_driver_address_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_profile_id uuid;
BEGIN
  IF NEW.driver_id IS NULL
     OR NOT (
       OLD.pickup_customs_location IS DISTINCT FROM NEW.pickup_customs_location
       OR OLD.delivery_customs_location IS DISTINCT FROM NEW.delivery_customs_location
       OR OLD.delivery_address IS DISTINCT FROM NEW.delivery_address
     ) THEN
    RETURN NEW;
  END IF;

  SELECT d.profile_id INTO v_profile_id
  FROM public.drivers d
  WHERE d.id = NEW.driver_id
    AND d.active IS TRUE
  LIMIT 1;

  IF v_profile_id IS NOT NULL THEN
    PERFORM realtime.send(
      jsonb_build_object('load_id', NEW.id),
      'load_addresses_updated',
      'driver:' || v_profile_id::text,
      true
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_broadcast_lunaris_driver_address_update ON public.loads;

CREATE TRIGGER trg_broadcast_lunaris_driver_address_update
AFTER UPDATE OF pickup_customs_location, delivery_customs_location, delivery_address
ON public.loads
FOR EACH ROW
EXECUTE FUNCTION public.broadcast_lunaris_driver_address_update();

REVOKE ALL ON FUNCTION public.copy_lunaris_freight_requirements_to_load() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.broadcast_lunaris_driver_address_update() FROM PUBLIC, anon, authenticated;


-- Fabrika kendi yükünün adres değişiklik geçmişini okuyabilir.
CREATE OR REPLACE FUNCTION public.factory_get_freight_address_history(
  p_freight_load_id uuid
)
RETURNS TABLE (
  created_at timestamptz,
  old_values jsonb,
  new_values jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_factory_company_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Oturum açmanız gerekiyor.';
  END IF;

  SELECT f.factory_company_id
  INTO v_factory_company_id
  FROM public.lunaris_freight_loads f
  WHERE f.id = p_freight_load_id;

  IF v_factory_company_id IS NULL
     OR public.is_factory_member(v_factory_company_id) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Bu yükün adres geçmişine erişim yetkiniz yok.';
  END IF;

  RETURN QUERY
  SELECT h.created_at, h.old_values, h.new_values
  FROM public.lunaris_freight_address_history h
  WHERE h.freight_load_id = p_freight_load_id
  ORDER BY h.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.factory_get_freight_address_history(uuid)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.factory_get_freight_address_history(uuid)
TO authenticated;

COMMIT;
