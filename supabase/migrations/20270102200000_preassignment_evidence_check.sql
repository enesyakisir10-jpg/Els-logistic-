DO $$
DECLARE
  v_definition text;
BEGIN
  v_definition := pg_get_functiondef(
    'public.assign_my_carrier_load_to_driver(uuid,uuid,uuid)'::regprocedure
  );

  IF position('    INSERT INTO public.load_preassignments (' IN v_definition) = 0 THEN
    RAISE EXCEPTION 'Atama fonksiyonu beklenen yapıda değil.';
  END IF;

  v_definition := replace(
    v_definition,
    '    INSERT INTO public.load_preassignments (',
    $patch$
    IF NOT EXISTS (
      SELECT 1
      FROM public.loads active_load
      WHERE active_load.driver_id = v_driver_id
        AND active_load.vehicle_id = p_vehicle_id
        AND active_load.status IN (
          'assigned'::public.load_status,
          'accepted'::public.load_status,
          'loading'::public.load_status,
          'in_transit'::public.load_status
        )
        AND (
          SELECT count(DISTINCT e.evidence_type)
          FROM public.load_stage_evidence e
          WHERE e.load_id = active_load.id
            AND e.review_status = 'approved'
            AND (
              (e.stage = 'loading' AND e.evidence_type IN ('loading_photo', 'delivery_note'))
              OR (e.stage = 'customs' AND e.evidence_type IN ('packing_list', 'customs_document'))
              OR (e.stage = 'delivery' AND e.evidence_type IN ('unloading_photo', 'carrier_invoice'))
            )
        ) = 6
        AND NOT EXISTS (
          SELECT 1
          FROM public.load_stage_evidence e
          WHERE e.load_id = active_load.id
            AND e.evidence_type = 'signed_cmr'
        )
    ) THEN
      RAISE EXCEPTION 'Ön atama için mevcut seferin tüm evrakları onaylanmış olmalı; yalnızca imzalı CMR eksik kalabilir.';
    END IF;

    INSERT INTO public.load_preassignments (
    $patch$
  );

  EXECUTE v_definition;
END;
$$;
