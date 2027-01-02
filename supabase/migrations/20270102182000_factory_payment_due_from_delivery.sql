BEGIN;

ALTER TABLE public.lunaris_freight_loads
  ADD COLUMN IF NOT EXISTS factory_payment_due_days smallint;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'lunaris_freight_factory_due_days_check'
      AND conrelid = 'public.lunaris_freight_loads'::regclass
  ) THEN
    ALTER TABLE public.lunaris_freight_loads
      ADD CONSTRAINT lunaris_freight_factory_due_days_check
      CHECK (factory_payment_due_days IS NULL OR factory_payment_due_days IN (1, 7, 10, 15, 30));
  END IF;
END $$;

-- Yeni RPC imzası gün sayısını alır; mevcut oluşturma fonksiyonunu korur.
CREATE OR REPLACE FUNCTION public.factory_create_freight_load(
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
  p_factory_payment_due_days smallint DEFAULT NULL,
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
  IF p_factory_payment_due_days IS NOT NULL
     AND p_factory_payment_due_days NOT IN (1, 7, 10, 15, 30) THEN
    RAISE EXCEPTION 'Fabrika ödeme vadesi 1, 7, 10, 15 veya 30 gün olmalıdır.';
  END IF;

  v_load_id := public.factory_create_freight_load(
    p_factory_company_id,
    p_pickup_address, p_pickup_city, p_pickup_country,
    p_delivery_address, p_delivery_city, p_delivery_country,
    p_initial_factory_price, p_cargo_type, p_cargo_description,
    p_tonnage, p_pickup_at, p_delivery_at, p_customs_location,
    NULL::date,
    p_pickup_customs_location, p_delivery_customs_location,
    p_vehicle_type, p_required_capacity_tons,
    p_required_length_mm, p_required_width_mm, p_required_height_mm,
    p_required_pallet_capacity
  );

  UPDATE public.lunaris_freight_loads
  SET factory_payment_due_days = p_factory_payment_due_days
  WHERE id = v_load_id;

  RETURN v_load_id;
END;
$$;

REVOKE ALL ON FUNCTION public.factory_create_freight_load(
  uuid,text,text,text,text,text,text,numeric,text,text,numeric,
  timestamptz,timestamptz,text,smallint,text,text,text,numeric,
  integer,integer,integer,integer
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.factory_create_freight_load(
  uuid,text,text,text,text,text,text,numeric,text,text,numeric,
  timestamptz,timestamptz,text,smallint,text,text,text,numeric,
  integer,integer,integer,integer
) TO authenticated;

-- CMR onayıyla loads.status delivered olur; fabrika vadesi aynı işlemde başlatılır.
CREATE OR REPLACE FUNCTION public.set_factory_payment_due_after_delivery()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  IF NEW.status = 'delivered'::public.load_status
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    UPDATE public.lunaris_freight_loads
    SET factory_payment_due_at =
          CURRENT_DATE + factory_payment_due_days,
        updated_at = now()
    WHERE linked_load_id = NEW.id
      AND factory_payment_due_days IS NOT NULL
      AND factory_payment_due_at IS NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_factory_payment_due_after_delivery ON public.loads;

CREATE TRIGGER trg_factory_payment_due_after_delivery
AFTER UPDATE OF status ON public.loads
FOR EACH ROW
EXECUTE FUNCTION public.set_factory_payment_due_after_delivery();

COMMIT;
