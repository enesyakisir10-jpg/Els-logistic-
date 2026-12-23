CREATE OR REPLACE FUNCTION public.get_carrier_load_offers_v2()
RETURNS TABLE (
  load_id uuid,
  load_number text,
  pickup_address text,
  delivery_address text,
  cargo_type text,
  cargo_description text,
  tonnage numeric,
  pickup_at timestamptz,
  customs_location text,
  agreed_price numeric,
  currency text,
  offer_status text,
  response_deadline timestamptz,
  created_at timestamptz,
  delivery_at timestamptz,
  pickup_customs_location text,
  delivery_customs_location text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_company_id uuid;
BEGIN
  IF public.current_app_role() <> 'carrier' THEN
    RAISE EXCEPTION 'Bu işlem için taşıyıcı firma yetkisi gereklidir.';
  END IF;

  SELECT cc.id INTO v_company_id
  FROM public.carrier_companies cc
  JOIN public.profiles p ON p.id = cc.owner_profile_id
  WHERE p.id = auth.uid()
    AND p.active IS TRUE
    AND cc.approval_status = 'approved'
  LIMIT 1;

  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Aktif ve onaylı firma kaydı bulunamadı.';
  END IF;

  RETURN QUERY
  SELECT
    l.id,
    l.load_number::text,
    l.pickup_address,
    l.delivery_address,
    l.cargo_type,
    l.cargo_description,
    l.tonnage,
    l.pickup_at,
    l.customs_location,
    l.agreed_price,
    l.currency,
    l.carrier_offer_status::text,
    l.carrier_offer_deadline,
    l.created_at,
    l.delivery_at,
    l.pickup_customs_location,
    l.delivery_customs_location
  FROM public.loads l
  WHERE l.carrier_company_id = v_company_id
    AND l.carrier_offer_status IS NOT NULL
    AND l.status NOT IN (
      'delivered'::public.load_status,
      'completed'::public.load_status,
      'cancelled'::public.load_status
    )
  ORDER BY l.created_at DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_carrier_load_offers_v2() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_carrier_load_offers_v2() FROM anon;
GRANT EXECUTE ON FUNCTION public.get_carrier_load_offers_v2() TO authenticated;
