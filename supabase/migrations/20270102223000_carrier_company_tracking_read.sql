BEGIN;

-- Aktif ve onaylı taşıyıcının şirket kimliğini güvenli biçimde döndürür.
CREATE OR REPLACE FUNCTION public.get_my_approved_carrier_company_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.company_id
  FROM public.profiles p
  JOIN public.carrier_companies c ON c.id = p.company_id
  WHERE p.id = auth.uid()
    AND p.role::text = 'carrier'
    AND p.active = true
    AND c.approval_status = 'approved'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_my_approved_carrier_company_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_approved_carrier_company_id() TO authenticated;

-- Sürücüler: yalnızca kendi şirketi.
CREATE POLICY carrier_read_own_company_drivers
ON public.drivers
FOR SELECT TO authenticated
USING (
  company_id = (SELECT public.get_my_approved_carrier_company_id())
);

-- Yükler: yalnızca kendi şirketine atanmış yükler.
CREATE POLICY carrier_read_own_company_loads
ON public.loads
FOR SELECT TO authenticated
USING (
  carrier_company_id = (SELECT public.get_my_approved_carrier_company_id())
);

-- Sürücü profilleri: yalnızca kendi şirketinin aktif sürücüleri.
CREATE POLICY carrier_read_own_company_profiles
ON public.profiles
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.drivers d
    WHERE d.profile_id = profiles.id
      AND d.company_id =
        (SELECT public.get_my_approved_carrier_company_id())
      AND d.active = true
  )
);

-- Yük kanıtları: yalnızca kendi şirketinin yükleri.
CREATE POLICY carrier_read_own_company_load_evidence
ON public.load_stage_evidence
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.loads l
    WHERE l.id = load_stage_evidence.load_id
      AND l.carrier_company_id =
        (SELECT public.get_my_approved_carrier_company_id())
  )
);

COMMIT;
