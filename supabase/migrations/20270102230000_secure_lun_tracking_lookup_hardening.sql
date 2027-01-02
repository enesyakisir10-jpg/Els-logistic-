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
  v_vehicle jsonb;
  v_location jsonb;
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
      OR v_role = 'staff'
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

  SELECT COALESCE(
    jsonb_agg(
      CASE
        WHEN v_role = 'factory' THEN jsonb_build_object(
          'id', e.id,
          'load_id', e.load_id,
          'stage', e.stage,
          'evidence_type', e.evidence_type,
          'file_path', e.file_path,
          'uploaded_at', e.uploaded_at,
          'review_status', e.review_status
        )
        ELSE to_jsonb(e)
      END
      ORDER BY e.uploaded_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_evidence
  FROM public.load_stage_evidence e
  WHERE e.load_id = v_load.id
    AND (
      v_role = 'admin'
      OR (
        v_role = 'staff'
        AND (
          public.has_permission('review_departures') IS TRUE
          OR public.has_permission('review_invoices') IS TRUE
        )
      )
      OR (
        v_role = 'factory'
        AND e.review_status = 'approved'
        AND e.evidence_type <> 'carrier_invoice'
      )
    );

  IF v_role = 'factory' THEN
    v_result := jsonb_build_object(
      'id', v_load.id,
      'load_number', v_load.load_number,
      'status', v_load.status,
      'cargo_type', v_load.cargo_type,
      'cargo_description', v_load.cargo_description,
      'tonnage', v_load.tonnage,
      'pickup_at', v_load.pickup_at,
      'delivery_at', v_load.delivery_at,
      'created_at', v_load.created_at,
      'pickup_address', v_load.pickup_address,
      'pickup_city', v_load.pickup_city,
      'delivery_address', v_load.delivery_address,
      'delivery_city', v_load.delivery_city,
      'customs_location', v_load.customs_location,
      'pickup_customs_location', v_load.pickup_customs_location,
      'delivery_customs_location', v_load.delivery_customs_location,
      'driver_name', (
        SELECT p.full_name
        FROM public.drivers d
        JOIN public.profiles p ON p.id = d.profile_id
        WHERE d.id = v_load.driver_id
          AND d.active = true
          AND p.active = true
        LIMIT 1
      )
    );
  ELSE
    v_result := to_jsonb(v_load);
  END IF;

  IF v_role = 'factory' AND v_load.vehicle_id IS NOT NULL THEN
    SELECT jsonb_build_object(
      'id', v.id,
      'plate_number', v.plate_number,
      'trailer_plate', v.trailer_plate,
      'length_mm', v.length_mm,
      'width_mm', v.width_mm,
      'height_mm', v.height_mm,
      'pallet_capacity', v.pallet_capacity,
      'gps_sharing_enabled', COALESCE(d.active AND d.gps_sharing_enabled, false)
    )
    INTO v_vehicle
    FROM public.vehicles v
    LEFT JOIN public.drivers d
      ON d.id = v_load.driver_id
     AND d.vehicle_id = v.id
     AND d.active = true
    WHERE v.id = v_load.vehicle_id
      AND v.active = true
    LIMIT 1;

    IF v_load.status = 'in_transit'
       AND COALESCE((v_vehicle->>'gps_sharing_enabled')::boolean, false) THEN
      SELECT jsonb_build_object(
        'vehicle_id', h.vehicle_id,
        'latitude', h.latitude,
        'longitude', h.longitude,
        'accuracy_m', h.accuracy_m,
        'speed_mps', h.speed_mps,
        'heading_deg', h.heading_deg,
        'recorded_at', h.recorded_at,
        'load_id', h.load_id
      )
      INTO v_location
      FROM public.vehicle_location_history h
      WHERE h.vehicle_id = v_load.vehicle_id
        AND h.driver_id = v_load.driver_id
        AND h.load_id = v_load.id
      ORDER BY h.recorded_at DESC
      LIMIT 1;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'load', v_result,
    'evidence', v_evidence,
    'vehicle', v_vehicle,
    'location', v_location
  );
END;
$$;

REVOKE ALL ON FUNCTION public.secure_lun_tracking_lookup(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.secure_lun_tracking_lookup(text) TO authenticated;

COMMIT;
