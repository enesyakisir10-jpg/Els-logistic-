-- Six-digit numeric driver invitation codes.
-- Existing long tokens remain valid until their original expiry.

CREATE TABLE IF NOT EXISTS public.driver_invitation_attempts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0
);

REVOKE ALL ON TABLE public.driver_invitation_attempts
FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_driver_invitation(
  p_email text,
  p_full_name text,
  p_phone text DEFAULT NULL,
  p_vehicle_id uuid DEFAULT NULL
)
RETURNS TABLE(
  invitation_id uuid,
  invitation_token text,
  expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_company_id uuid;
  v_token text;
  v_hash text;
  v_random_bytes bytea;
  v_number bigint;
  v_invitation_id uuid;
  v_expires_at timestamptz;
BEGIN
  SELECT c.id
  INTO v_company_id
  FROM public.profiles p
  JOIN public.carrier_companies c
    ON c.id = p.company_id
  WHERE p.id = auth.uid()
    AND p.role = 'carrier'::public.app_role
    AND p.active = true
    AND c.owner_profile_id = auth.uid()
    AND c.approval_status = 'approved';

  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Aktif ve onaylı firma sahibi hesabı gerekli.';
  END IF;

  IF p_email IS NULL
     OR length(trim(p_email)) < 5
     OR position('@' IN trim(p_email)) = 0 THEN
    RAISE EXCEPTION 'Geçerli bir e-posta adresi girin.';
  END IF;

  IF p_full_name IS NULL OR length(trim(p_full_name)) < 2 THEN
    RAISE EXCEPTION 'Sürücünün adı ve soyadı gerekli.';
  END IF;

  IF p_vehicle_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.vehicles v
    WHERE v.id = p_vehicle_id
      AND v.company_id = v_company_id
      AND v.active = true
  ) THEN
    RAISE EXCEPTION 'Seçilen araç bu firmaya ait değil veya aktif değil.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.driver_invitations i
    WHERE i.company_id = v_company_id
      AND lower(i.email) = lower(trim(p_email))
      AND i.accepted_at IS NULL
      AND i.expires_at > now()
  ) THEN
    RAISE EXCEPTION 'Bu e-posta için zaten geçerli bir davet var.';
  END IF;

  -- Serialize code generation and avoid reusing any historical token hash.
  PERFORM pg_catalog.pg_advisory_xact_lock(781234567);

  LOOP
    v_random_bytes := extensions.gen_random_bytes(4);

    v_number :=
        pg_catalog.get_byte(v_random_bytes, 0)::bigint * 16777216
      + pg_catalog.get_byte(v_random_bytes, 1)::bigint * 65536
      + pg_catalog.get_byte(v_random_bytes, 2)::bigint * 256
      + pg_catalog.get_byte(v_random_bytes, 3)::bigint;

    v_token := pg_catalog.lpad((v_number % 1000000)::text, 6, '0');
    v_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');

    EXIT WHEN NOT EXISTS (
      SELECT 1
      FROM public.driver_invitations i
      WHERE i.token_hash = v_hash
    );
  END LOOP;

  v_expires_at := now() + interval '7 days';

  INSERT INTO public.driver_invitations (
    company_id,
    email,
    full_name,
    phone,
    vehicle_id,
    token_hash,
    expires_at,
    created_by
  )
  VALUES (
    v_company_id,
    lower(trim(p_email)),
    trim(p_full_name),
    nullif(trim(p_phone), ''),
    p_vehicle_id,
    v_hash,
    v_expires_at,
    auth.uid()
  )
  RETURNING id INTO v_invitation_id;

  RETURN QUERY
  SELECT v_invitation_id, v_token, v_expires_at;
END;
$function$;


CREATE OR REPLACE FUNCTION public.accept_driver_invitation(p_token text)
RETURNS TABLE(company_id uuid, driver_name text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid;
  v_user_email text;
  v_invitation public.driver_invitations%ROWTYPE;
  v_attempts integer;
  v_is_six_digit boolean := false;
BEGIN
  v_user_id := auth.uid();

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Önce giriş yapmalısınız.';
  END IF;

  IF p_token IS NULL THEN
    RAISE EXCEPTION 'Geçersiz davet kodu.';
  END IF;

  -- Six-digit codes are rate-limited. Legacy long tokens remain supported.
  v_is_six_digit :=
    length(trim(p_token)) = 6
    AND trim(p_token) ~ '^[0-9]{6}$';

  IF v_is_six_digit THEN

    INSERT INTO public.driver_invitation_attempts (
      user_id,
      window_started_at,
      attempts
    )
    VALUES (v_user_id, now(), 1)
    ON CONFLICT (user_id) DO UPDATE
    SET
      window_started_at = CASE
        WHEN public.driver_invitation_attempts.window_started_at
             <= now() - interval '15 minutes'
        THEN now()
        ELSE public.driver_invitation_attempts.window_started_at
      END,
      attempts = CASE
        WHEN public.driver_invitation_attempts.window_started_at
             <= now() - interval '15 minutes'
        THEN 1
        ELSE public.driver_invitation_attempts.attempts + 1
      END;

    SELECT a.attempts
    INTO v_attempts
    FROM public.driver_invitation_attempts a
    WHERE a.user_id = v_user_id;

    IF v_attempts > 10 THEN
      RETURN;
    END IF;

  ELSIF length(trim(p_token)) < 20 THEN
    RAISE EXCEPTION 'Geçersiz davet kodu.';
  END IF;

  SELECT lower(u.email)
  INTO v_user_email
  FROM auth.users u
  WHERE u.id = v_user_id;

  SELECT i.*
  INTO v_invitation
  FROM public.driver_invitations i
  WHERE i.token_hash = encode(
    extensions.digest(trim(p_token), 'sha256'),
    'hex'
  )
  FOR UPDATE;

  IF NOT FOUND THEN
    -- Return normally so the failed-attempt counter is committed.
    RETURN;
  END IF;

  IF v_invitation.accepted_at IS NOT NULL THEN
    IF v_is_six_digit THEN RETURN; END IF;
    RAISE EXCEPTION 'Bu davet daha önce kullanılmış.';
  END IF;

  IF v_invitation.expires_at <= now() THEN
    IF v_is_six_digit THEN RETURN; END IF;
    RAISE EXCEPTION 'Davetin süresi dolmuş.';
  END IF;

  IF v_user_email IS NULL
     OR v_user_email <> lower(v_invitation.email) THEN
    IF v_is_six_digit THEN RETURN; END IF;
    RAISE EXCEPTION 'Giriş yaptığınız e-posta davet edilen e-posta ile eşleşmiyor.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.carrier_companies c
    WHERE c.id = v_invitation.company_id
      AND c.approval_status = 'approved'
  ) THEN
    IF v_is_six_digit THEN RETURN; END IF;
    RAISE EXCEPTION 'Firma onaylı değil.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.drivers d
    WHERE d.profile_id = v_user_id
  ) THEN
    IF v_is_six_digit THEN RETURN; END IF;
    RAISE EXCEPTION 'Bu hesabın zaten sürücü kaydı var.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = v_user_id
      AND p.role = 'carrier'::public.app_role
      AND p.active = false
  ) THEN
    IF v_is_six_digit THEN RETURN; END IF;
    RAISE EXCEPTION 'Bu hesap sürücü kaydı için uygun değil.';
  END IF;

  UPDATE public.profiles
  SET
    role = 'driver'::public.app_role,
    active = true,
    company_id = v_invitation.company_id,
    full_name = v_invitation.full_name
  WHERE id = v_user_id;

  INSERT INTO public.drivers (
    profile_id,
    phone,
    vehicle_id,
    company_id,
    active
  )
  VALUES (
    v_user_id,
    v_invitation.phone,
    v_invitation.vehicle_id,
    v_invitation.company_id,
    true
  );

  UPDATE public.driver_invitations
  SET accepted_at = now()
  WHERE id = v_invitation.id;

  DELETE FROM public.driver_invitation_attempts
  WHERE user_id = v_user_id;

  RETURN QUERY
  SELECT v_invitation.company_id, v_invitation.full_name;
END;
$function$;
