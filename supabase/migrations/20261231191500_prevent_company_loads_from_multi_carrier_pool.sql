BEGIN;

CREATE OR REPLACE FUNCTION public.publish_load_to_carriers(
  p_load_id uuid,
  p_deadline timestamptz
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(
    public.current_app_role() = 'admin'
    OR (
      public.current_app_role() = 'staff'
      AND public.has_permission('create_loads')
    ), false
  ) THEN
    RAISE EXCEPTION 'Bu işlem için yetkiniz yok.';
  END IF;

  IF p_deadline IS NULL OR p_deadline <= now() THEN
    RAISE EXCEPTION 'Teklif son tarihi gelecekte olmalıdır.';
  END IF;

  PERFORM 1
  FROM public.loads l
  WHERE l.id = p_load_id
    AND l.carrier_company_id IS NULL
    AND l.status IN (
      'created'::public.load_status,
      'rejected'::public.load_status
    )
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ortak havuza gönderilebilecek, uygun durumda bir firma bağımsız yük bulunamadı.';
  END IF;

  INSERT INTO public.load_carrier_offers (
    load_id, carrier_company_id, deadline
  )
  SELECT
    p_load_id, cc.id, p_deadline
  FROM public.carrier_companies cc
  WHERE cc.approval_status = 'approved'
    AND cc.carrier_level IN (1,2)
  ON CONFLICT (load_id, carrier_company_id) DO UPDATE
  SET offer_status = 'pending',
      payment_option = NULL,
      rejection_reason = NULL,
      responded_at = NULL,
      deadline = EXCLUDED.deadline
  WHERE public.load_carrier_offers.offer_status IN (
    'rejected','expired','unavailable'
  );

  GET DIAGNOSTICS v_count = ROW_COUNT;

  UPDATE public.loads
  SET carrier_offer_status = 'pending'
  WHERE id = p_load_id;

  IF v_count = 0 AND NOT EXISTS (
    SELECT 1
    FROM public.load_carrier_offers o
    WHERE o.load_id = p_load_id
      AND o.offer_status IN ('pending','accepted')
  ) THEN
    RAISE EXCEPTION 'Teklif gönderilebilecek onaylı L1/L2 firması bulunamadı.';
  END IF;

  RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.publish_load_to_carriers(uuid,timestamptz)
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.publish_load_to_carriers(uuid,timestamptz)
  TO authenticated;

COMMIT;
