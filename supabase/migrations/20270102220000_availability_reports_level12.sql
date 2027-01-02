BEGIN;

DROP POLICY IF EXISTS carrier_level1_read_own_availability
ON public.vehicle_availability_reports;

DROP POLICY IF EXISTS carrier_level1_insert_own_availability
ON public.vehicle_availability_reports;

CREATE POLICY carrier_level12_read_own_availability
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
      AND c.carrier_level IN (1, 2)
  )
);

CREATE POLICY carrier_level12_insert_own_availability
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
      AND c.carrier_level IN (1, 2)
      AND v.id = vehicle_availability_reports.vehicle_id
      AND v.active = true
  )
);

COMMIT;
