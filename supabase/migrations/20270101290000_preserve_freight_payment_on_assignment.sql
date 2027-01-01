BEGIN;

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
  v_company_level smallint;
  v_driver_id uuid;
  v_load_company_id uuid;
  v_offer_status text;
  v_load_status text;
  v_vehicle_company_id uuid;
  v_vehicle_assigned_driver_id uuid;
  v_driver_active_load_count integer;
  v_vehicle_active_load_count integer;
BEGIN
  IF auth.uid() IS NULL
     OR public.current_app_role() <> 'carrier' THEN
    RAISE EXCEPTION 'Bu işlem için taşıyıcı firma yetkisi gereklidir.';
  END IF;

  SELECT cc.id, cc.carrier_level
  INTO v_company_id, v_company_level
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

  -- Kilit sırası: sürücü, araç, hedef yük.
  SELECT d.id INTO v_driver_id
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

  SELECT l.carrier_company_id, l.carrier_offer_status, l.status::text
  INTO v_load_company_id, v_offer_status, v_load_status
  FROM public.loads l
  WHERE l.id = p_load_id
  FOR UPDATE;

  IF NOT FOUND OR v_load_company_id IS DISTINCT FROM v_company_id THEN
    RAISE EXCEPTION 'Bu yük firmanıza ait değil veya bulunamadı.';
  END IF;

  IF v_company_level = 3 THEN
    IF EXISTS (
      SELECT 1
      FROM public.load_carrier_offers o
      WHERE o.load_id = p_load_id
    ) THEN
      RAISE EXCEPTION 'L3 firmasının doğrudan atama yükünde teklif kaydı bulunamaz.';
    END IF;

    UPDATE public.loads
    SET carrier_offer_status = 'accepted',
        selected_payment_type = CASE
          WHEN EXISTS (
            SELECT 1 FROM public.lunaris_freight_loads f
            WHERE f.linked_load_id = p_load_id
              AND f.accepted_carrier_company_id = v_company_id
              AND f.status = 'carrier_accepted'
              AND f.selected_payment_type = 'quickpay'
          ) THEN selected_payment_type
          ELSE 'standard'
        END,
        standard_maturity_days = CASE
          WHEN EXISTS (
            SELECT 1 FROM public.lunaris_freight_loads f
            WHERE f.linked_load_id = p_load_id
              AND f.accepted_carrier_company_id = v_company_id
              AND f.status = 'carrier_accepted'
              AND f.selected_payment_type = 'quickpay'
          ) THEN standard_maturity_days
          ELSE 30
        END
    WHERE id = p_load_id;
  ELSE
    IF v_offer_status IS DISTINCT FROM 'accepted' THEN
      RAISE EXCEPTION 'Yük teklifiniz kabul edilmiş olmalıdır.';
    END IF;
  END IF;

  IF v_load_status NOT IN ('created', 'rejected') THEN
    RAISE EXCEPTION 'Bu yük için atama yapılamaz. Mevcut durum: %', v_load_status;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.load_preassignments lp
    WHERE lp.status = 'pending'
      AND (lp.driver_id = v_driver_id OR lp.vehicle_id = p_vehicle_id)
  ) THEN
    RAISE EXCEPTION 'Bu sürücü veya araç için zaten sıradaki yük atanmış.';
  END IF;

  SELECT count(*)::integer INTO v_driver_active_load_count
  FROM public.loads l
  WHERE l.driver_id = v_driver_id
    AND l.status IN (
      'assigned'::public.load_status,
      'accepted'::public.load_status,
      'loading'::public.load_status,
      'in_transit'::public.load_status
    );

  SELECT count(*)::integer INTO v_vehicle_active_load_count
  FROM public.loads l
  WHERE l.vehicle_id = p_vehicle_id
    AND l.status IN (
      'assigned'::public.load_status,
      'accepted'::public.load_status,
      'loading'::public.load_status,
      'in_transit'::public.load_status
    );

  IF v_driver_active_load_count = 0
     AND v_vehicle_active_load_count = 0 THEN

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

  ELSIF v_driver_active_load_count = 1
     AND v_vehicle_active_load_count = 1
     AND EXISTS (
       SELECT 1
       FROM public.loads l
       WHERE l.driver_id = v_driver_id
         AND l.vehicle_id = p_vehicle_id
         AND l.status IN (
           'assigned'::public.load_status,
           'accepted'::public.load_status,
           'loading'::public.load_status,
           'in_transit'::public.load_status
         )
     ) THEN

    INSERT INTO public.load_preassignments (
      load_id, carrier_company_id, driver_id, vehicle_id, created_by
    )
    VALUES (
      p_load_id, v_company_id, v_driver_id, p_vehicle_id, auth.uid()
    );

  ELSE
    RAISE EXCEPTION
      'Bu sürücü ve araç için uygun kapasite yok. Yalnızca boş araç veya aynı araçtaki tek aktif yük için ön atama yapılabilir.';
  END IF;
END;
$function$;


COMMIT;
