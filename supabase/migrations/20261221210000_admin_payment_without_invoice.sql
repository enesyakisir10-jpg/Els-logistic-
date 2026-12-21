CREATE OR REPLACE FUNCTION public.mark_payment_as_paid(p_payment_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_load_id uuid;
BEGIN
  IF public.current_app_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Ödeme işaretleme yetkisi yalnızca yöneticidedir.';
  END IF;

  SELECT p.load_id
  INTO v_load_id
  FROM public.payments p
  WHERE p.id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ödeme kaydı bulunamadı.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.payments p
    WHERE p.id = p_payment_id
      AND p.paid = true
  ) THEN
    RAISE EXCEPTION 'Bu ödeme daha önce tamamlanmış.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.loads l
    WHERE l.id = v_load_id
      AND l.status = 'delivered'::public.load_status
  ) THEN
    RAISE EXCEPTION 'Yük henüz teslimat onayından geçmemiş.';
  END IF;

  UPDATE public.payments
  SET
    paid = true,
    paid_at = now(),
    marked_paid_by = auth.uid()
  WHERE id = p_payment_id
    AND paid = false;
END;
$function$;
