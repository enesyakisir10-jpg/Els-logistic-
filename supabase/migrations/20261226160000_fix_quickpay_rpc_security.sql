-- Disable legacy RPC overloads that bypass the QuickPay selection flow.
REVOKE ALL ON FUNCTION public.create_carrier_load_offer(
  text, uuid, text, text, numeric, timestamptz,
  text, text, numeric, timestamptz, text, text, timestamptz
) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.respond_to_carrier_offer(
  uuid, boolean, text
) FROM PUBLIC, anon, authenticated;

-- Reject NULL payment options when accepting a carrier offer.
CREATE OR REPLACE FUNCTION public.respond_to_carrier_offer(
  p_load_id uuid,
  p_accept boolean,
  p_rejection_reason text,
  p_payment_option text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_company_id uuid;
BEGIN
  IF public.current_app_role() <> 'carrier' THEN
    RAISE EXCEPTION 'Bu işlem yalnızca taşıyıcı hesapları içindir.';
  END IF;

  SELECT cc.id
  INTO v_company_id
  FROM public.carrier_companies cc
  JOIN public.profiles p ON p.id = cc.owner_profile_id
  WHERE p.id = auth.uid()
    AND p.active IS TRUE
    AND cc.approval_status = 'approved';

  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Onaylı taşıyıcı firma bulunamadı.';
  END IF;

  IF NOT p_accept AND (
    p_rejection_reason IS NULL
    OR length(trim(p_rejection_reason)) < 3
  ) THEN
    RAISE EXCEPTION 'Ret nedeni en az 3 karakter olmalıdır.';
  END IF;

  IF p_accept AND (
    p_payment_option IS NULL
    OR p_payment_option NOT IN ('standard', 'quickpay')
  ) THEN
    RAISE EXCEPTION 'Geçersiz ödeme tercihi.';
  END IF;

  UPDATE public.loads
  SET
    carrier_offer_status = CASE
      WHEN p_accept THEN 'accepted'
      ELSE 'rejected'
    END,
    selected_payment_type = CASE
      WHEN p_accept THEN p_payment_option
      ELSE 'standard'
    END,
    carrier_responded_at = now(),
    carrier_rejection_reason = CASE
      WHEN p_accept THEN NULL
      ELSE trim(p_rejection_reason)
    END
  WHERE id = p_load_id
    AND carrier_company_id = v_company_id
    AND carrier_offer_status = 'pending'
    AND (
      carrier_offer_deadline IS NULL
      OR carrier_offer_deadline > now()
    )
    AND (
      NOT p_accept
      OR p_payment_option <> 'quickpay'
      OR quickpay_enabled IS TRUE
    );

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Teklif bulunamadı, yanıtlanmış, süresi dolmuş veya QuickPay seçeneği kapalı olabilir.';
  END IF;
END;
$function$;
