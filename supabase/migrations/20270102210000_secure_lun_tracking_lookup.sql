BEGIN;
CREATE OR REPLACE FUNCTION public.secure_lun_tracking_lookup(p_load_number text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_load public.loads%ROWTYPE;
  v_result jsonb;
  v_evidence jsonb;
BEGIN
  IF auth.uid() IS NULL OR NULLIF(trim(p_load_number), '') IS NULL THEN
    RAISE EXCEPTION 'Geçersiz sorgu veya oturum.';
  END IF;

  v_role := public.current_app_role();

  SELECT l.* INTO v_load
  FROM public.loads l
  WHERE lower(trim(l.load_number)) = lower(trim(p_load_number))
    AND (
      v_role = 'admin'
      OR (v_role = 'staff' AND public.has_permission('create_loads') IS TRUE)
      OR (
        v_role = 'factory'
        AND EXISTS (
          SELECT 1
          FROM public.lunaris_freight_loads f
          WHERE f.linked_load_id = l.id
            AND public.is_factory_member(f.factory_company_id)
        )
      )
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(e) ORDER BY e.uploaded_at DESC), '[]'::jsonb)
  INTO v_evidence
  FROM public.load_stage_evidence e
  WHERE e.load_id = v_load.id
    AND (v_role <> 'factory' OR e.review_status = 'approved');

  v_result := to_jsonb(v_load);

  IF v_role = 'factory' THEN
    v_result := v_result - ARRAY[
      'agreed_price', 'quickpay_price', 'selected_payment_type',
      'carrier_company_id', 'carrier_offer_price'
    ];
  END IF;

  RETURN jsonb_build_object('load', v_result, 'evidence', v_evidence);
END;
$$;
REVOKE ALL ON FUNCTION public.secure_lun_tracking_lookup(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.secure_lun_tracking_lookup(text) TO authenticated;
COMMIT;
