-- 1. Firma seviyeleri
ALTER TABLE public.carrier_companies
ADD COLUMN IF NOT EXISTS carrier_level smallint NOT NULL DEFAULT 1;

UPDATE public.carrier_companies
SET carrier_level = 1
WHERE approval_status = 'approved'
  AND carrier_level IS DISTINCT FROM 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'carrier_companies_carrier_level_check'
      AND conrelid = 'public.carrier_companies'::regclass
  ) THEN
    ALTER TABLE public.carrier_companies
    ADD CONSTRAINT carrier_companies_carrier_level_check
    CHECK (carrier_level IN (1, 2, 3));
  END IF;
END;
$$;

-- 2. Boş araç bildirimleri
CREATE TABLE IF NOT EXISTS public.vehicle_availability_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.carrier_companies(id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  country text NOT NULL,
  city text NOT NULL,
  available_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS vehicle_availability_company_idx
ON public.vehicle_availability_reports(company_id);

CREATE INDEX IF NOT EXISTS vehicle_availability_date_idx
ON public.vehicle_availability_reports(available_date);

ALTER TABLE public.vehicle_availability_reports ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.vehicle_availability_reports FROM PUBLIC, anon;
GRANT SELECT, INSERT ON TABLE public.vehicle_availability_reports TO authenticated;

-- 3. Firma kendi bildirimlerini yalnızca Seviye 1 iken görebilir.
DROP POLICY IF EXISTS carrier_level1_read_own_availability
ON public.vehicle_availability_reports;

CREATE POLICY carrier_level1_read_own_availability
ON public.vehicle_availability_reports
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.carrier_companies c ON c.id = p.company_id
    WHERE p.id = auth.uid()
      AND p.role = 'carrier'
      AND p.active = true
      AND c.id = vehicle_availability_reports.company_id
      AND c.approval_status = 'approved'
      AND c.carrier_level = 1
  )
);

-- 4. Firma yalnızca kendi aktif aracını bildirime ekleyebilir.
DROP POLICY IF EXISTS carrier_level1_insert_own_availability
ON public.vehicle_availability_reports;

CREATE POLICY carrier_level1_insert_own_availability
ON public.vehicle_availability_reports
FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.carrier_companies c ON c.id = p.company_id
    JOIN public.vehicles v ON v.company_id = c.id
    WHERE p.id = auth.uid()
      AND p.role = 'carrier'
      AND p.active = true
      AND c.id = vehicle_availability_reports.company_id
      AND c.approval_status = 'approved'
      AND c.carrier_level = 1
      AND v.id = vehicle_availability_reports.vehicle_id
      AND v.active = true
  )
);

-- 5. Yönetici tüm bildirimleri okuyabilir.
DROP POLICY IF EXISTS admin_read_all_availability
ON public.vehicle_availability_reports;

CREATE POLICY admin_read_all_availability
ON public.vehicle_availability_reports
FOR SELECT TO authenticated
USING (public.current_app_role() = 'admin');

-- 6. Firma seviyesini yalnızca yönetici değiştirebilir.
CREATE OR REPLACE FUNCTION public.set_carrier_company_level(
  p_company_id uuid,
  p_level smallint
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.current_app_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Bu işlem için yönetici yetkisi gereklidir.';
  END IF;

  IF p_level NOT IN (1, 2, 3) THEN
    RAISE EXCEPTION 'Firma seviyesi 1, 2 veya 3 olmalıdır.';
  END IF;

  UPDATE public.carrier_companies
  SET carrier_level = p_level
  WHERE id = p_company_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Firma bulunamadı.';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.set_carrier_company_level(uuid, smallint)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.set_carrier_company_level(uuid, smallint)
TO authenticated;
