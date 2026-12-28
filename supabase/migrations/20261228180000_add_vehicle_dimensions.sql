ALTER TABLE public.vehicles
  ADD COLUMN IF NOT EXISTS length_mm integer,
  ADD COLUMN IF NOT EXISTS width_mm integer,
  ADD COLUMN IF NOT EXISTS height_mm integer,
  ADD COLUMN IF NOT EXISTS pallet_capacity integer;

ALTER TABLE public.vehicles
  ADD CONSTRAINT vehicles_length_mm_positive
    CHECK (length_mm IS NULL OR length_mm > 0),
  ADD CONSTRAINT vehicles_width_mm_positive
    CHECK (width_mm IS NULL OR width_mm > 0),
  ADD CONSTRAINT vehicles_height_mm_positive
    CHECK (height_mm IS NULL OR height_mm > 0),
  ADD CONSTRAINT vehicles_pallet_capacity_positive
    CHECK (pallet_capacity IS NULL OR pallet_capacity > 0);


-- Başvuruda araç ölçülerini ve Euro palet kapasitesini doğrula.
CREATE OR REPLACE FUNCTION "public"."submit_carrier_application"("p_company_name" "text", "p_contact_name" "text", "p_contact_email" "text", "p_contact_phone" "text", "p_vehicles_data" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
DECLARE
  v_user_id uuid;
  v_role text;
  v_application_id uuid;
  v_vehicle jsonb;
  v_capacity numeric;
  v_year integer;
  v_length_mm integer;
  v_width_mm integer;
  v_height_mm integer;
  v_pallet_capacity integer;
BEGIN
  v_user_id := auth.uid();

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Başvuru için giriş yapmalısınız.';
  END IF;

  SELECT p.role::text
  INTO v_role
  FROM public.profiles p
  WHERE p.id = v_user_id;

  IF v_role IS DISTINCT FROM 'carrier' THEN
    RAISE EXCEPTION 'Bu işlem yalnızca taşıyıcı hesapları içindir.';
  END IF;

  IF length(trim(coalesce(p_company_name, ''))) < 2
     OR length(trim(coalesce(p_contact_name, ''))) < 2
     OR length(trim(coalesce(p_contact_email, ''))) < 5
     OR length(trim(coalesce(p_contact_phone, ''))) < 7 THEN
    RAISE EXCEPTION 'Firma ve iletişim bilgilerini eksiksiz girin.';
  END IF;

  IF jsonb_typeof(p_vehicles_data) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_vehicles_data) < 1
     OR jsonb_array_length(p_vehicles_data) > 3 THEN
    RAISE EXCEPTION 'En az 1, en fazla 3 araç kaydedebilirsiniz.';
  END IF;

  FOR v_vehicle IN
    SELECT value FROM jsonb_array_elements(p_vehicles_data)
  LOOP
    IF coalesce(trim(v_vehicle->>'plate'), '') = ''
       OR coalesce(trim(v_vehicle->>'capacity'), '') !~ '^[0-9]+([.][0-9]+)?$' THEN
      RAISE EXCEPTION 'Her araç için plaka ve geçerli tonaj zorunludur.';
    END IF;

    v_capacity := (v_vehicle->>'capacity')::numeric;


    IF coalesce(trim(v_vehicle->>'length_mm'), '') !~ '^[0-9]+$'
       OR coalesce(trim(v_vehicle->>'width_mm'), '') !~ '^[0-9]+$'
       OR coalesce(trim(v_vehicle->>'height_mm'), '') !~ '^[0-9]+$'
       OR coalesce(trim(v_vehicle->>'pallet_capacity'), '') !~ '^[0-9]+$' THEN
      RAISE EXCEPTION 'Araç ölçüleri ve Euro palet kapasitesi zorunludur.';
    END IF;

    v_length_mm := (v_vehicle->>'length_mm')::integer;
    v_width_mm := (v_vehicle->>'width_mm')::integer;
    v_height_mm := (v_vehicle->>'height_mm')::integer;
    v_pallet_capacity := (v_vehicle->>'pallet_capacity')::integer;

    IF v_length_mm <= 0 OR v_width_mm <= 0
       OR v_height_mm <= 0 OR v_pallet_capacity <= 0 THEN
      RAISE EXCEPTION 'Araç ölçüleri ve palet kapasitesi sıfırdan büyük olmalıdır.';
    END IF;

    IF v_capacity <= 0 THEN
      RAISE EXCEPTION 'Araç tonajı sıfırdan büyük olmalıdır.';
    END IF;

    IF v_capacity > 3.5
       AND coalesce(trim(v_vehicle->>'trailerPlate'), '') = '' THEN
      RAISE EXCEPTION '3,5 ton üzerindeki araçlarda dorse plakası zorunludur.';
    END IF;

    IF coalesce(trim(v_vehicle->>'year'), '') <> '' THEN
      IF trim(v_vehicle->>'year') !~ '^[0-9]{4}$' THEN
        RAISE EXCEPTION 'Araç yılı geçersiz.';
      END IF;

      v_year := (v_vehicle->>'year')::integer;

      IF v_year < 1950 OR v_year > 2100 THEN
        RAISE EXCEPTION 'Araç yılı geçersiz.';
      END IF;
    END IF;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM public.carrier_applications a
    WHERE a.applicant_profile_id = v_user_id
      AND a.application_status IN ('pending', 'approved')
  ) THEN
    RAISE EXCEPTION 'Bekleyen veya onaylanmış bir başvurunuz zaten var.';
  END IF;

  INSERT INTO public.carrier_applications (
    applicant_profile_id,
    company_name,
    contact_name,
    contact_email,
    contact_phone,
    application_status,
    vehicles_data
  )
  VALUES (
    v_user_id,
    trim(p_company_name),
    trim(p_contact_name),
    lower(trim(p_contact_email)),
    trim(p_contact_phone),
    'pending',
    p_vehicles_data
  )
  RETURNING id INTO v_application_id;

  RETURN v_application_id;
END;
$_$;

-- Başvuru onayında araç ölçülerini vehicles tablosuna aktar.
CREATE OR REPLACE FUNCTION "public"."create_carrier_company_on_approval"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
DECLARE
    v_company_id uuid;
    v_vehicle jsonb;
    v_capacity numeric;
    v_year integer;
    v_length_mm integer;
    v_width_mm integer;
    v_height_mm integer;
    v_pallet_capacity integer;
BEGIN
    IF NEW.application_status = 'approved'
       AND OLD.application_status IS DISTINCT FROM 'approved' THEN

        IF jsonb_typeof(NEW.vehicles_data) IS DISTINCT FROM 'array' THEN
            RAISE EXCEPTION 'Araç bilgileri geçersiz.';
        END IF;

        IF jsonb_array_length(NEW.vehicles_data) < 1
           OR jsonb_array_length(NEW.vehicles_data) > 3 THEN
            RAISE EXCEPTION 'Bir firma en fazla 3 araç kaydedebilir.';
        END IF;

        SELECT id INTO v_company_id
        FROM public.carrier_companies
        WHERE owner_profile_id = NEW.applicant_profile_id
        LIMIT 1
        FOR UPDATE;

        IF v_company_id IS NULL THEN
            INSERT INTO public.carrier_companies (
                owner_profile_id,
                company_name,
                company_email,
                company_phone,
                approval_status,
                approved_by,
                approved_at
            )
            VALUES (
                NEW.applicant_profile_id,
                NEW.company_name,
                NEW.contact_email,
                NEW.contact_phone,
                'approved',
                auth.uid(),
                now()
            )
            RETURNING id INTO v_company_id;
        ELSE
            UPDATE public.carrier_companies
            SET company_name = NEW.company_name,
                company_email = NEW.contact_email,
                company_phone = NEW.contact_phone,
                approval_status = 'approved',
                approved_by = auth.uid(),
                approved_at = now()
            WHERE id = v_company_id;
        END IF;

        IF EXISTS (
            SELECT 1 FROM public.vehicles
            WHERE company_id = v_company_id
        ) THEN
            RAISE EXCEPTION 'Bu firmaya ait araç kayıtları zaten mevcut.';
        END IF;

        FOR v_vehicle IN
            SELECT value
            FROM jsonb_array_elements(NEW.vehicles_data)
        LOOP
            IF coalesce(trim(v_vehicle->>'plate'), '') = ''
               OR coalesce(trim(v_vehicle->>'capacity'), '')
                  !~ '^[0-9]+([.][0-9]+)?$' THEN
                RAISE EXCEPTION 'Araç plakası veya tonaj bilgisi geçersiz.';
            END IF;

            v_capacity := (v_vehicle->>'capacity')::numeric;


            IF coalesce(trim(v_vehicle->>'length_mm'), '') !~ '^[0-9]+$'
               OR coalesce(trim(v_vehicle->>'width_mm'), '') !~ '^[0-9]+$'
               OR coalesce(trim(v_vehicle->>'height_mm'), '') !~ '^[0-9]+$'
               OR coalesce(trim(v_vehicle->>'pallet_capacity'), '') !~ '^[0-9]+$' THEN
                RAISE EXCEPTION 'Araç ölçüleri ve Euro palet kapasitesi zorunludur.';
            END IF;

            v_length_mm := (v_vehicle->>'length_mm')::integer;
            v_width_mm := (v_vehicle->>'width_mm')::integer;
            v_height_mm := (v_vehicle->>'height_mm')::integer;
            v_pallet_capacity := (v_vehicle->>'pallet_capacity')::integer;

            IF v_length_mm <= 0 OR v_width_mm <= 0
               OR v_height_mm <= 0 OR v_pallet_capacity <= 0 THEN
                RAISE EXCEPTION 'Araç ölçüleri ve palet kapasitesi sıfırdan büyük olmalıdır.';
            END IF;

            IF v_capacity <= 0 THEN
                RAISE EXCEPTION 'Araç tonajı sıfırdan büyük olmalıdır.';
            END IF;

            IF v_capacity > 3.5
               AND coalesce(trim(v_vehicle->>'trailerPlate'), '') = '' THEN
                RAISE EXCEPTION '3,5 ton üzerindeki araçlarda dorse plakası zorunludur.';
            END IF;

            IF coalesce(trim(v_vehicle->>'year'), '') <> '' THEN
                IF trim(v_vehicle->>'year') !~ '^[0-9]{4}$' THEN
                    RAISE EXCEPTION 'Araç yılı geçersiz.';
                END IF;

                v_year := (v_vehicle->>'year')::integer;

                IF v_year < 1950 OR v_year > 2100 THEN
                    RAISE EXCEPTION 'Araç yılı geçersiz.';
                END IF;
            ELSE
                v_year := NULL;
            END IF;

            INSERT INTO public.vehicles (
                company_id,
                plate_number,
                trailer_plate,
                registration_serial,
                brand,
                model,
                manufacture_year,
                capacity_tons,
                length_mm,
                width_mm,
                height_mm,
                pallet_capacity
            )
            VALUES (
                v_company_id,
                upper(trim(v_vehicle->>'plate')),
                CASE
                    WHEN v_capacity > 3.5
                    THEN nullif(trim(v_vehicle->>'trailerPlate'), '')
                    ELSE NULL
                END,
                nullif(trim(v_vehicle->>'registrationSerial'), ''),
                nullif(trim(v_vehicle->>'make'), ''),
                nullif(trim(v_vehicle->>'model'), ''),
                v_year,
                v_capacity,
                v_length_mm,
                v_width_mm,
                v_height_mm,
                v_pallet_capacity
            );
        END LOOP;

        UPDATE public.profiles
        SET company_id = v_company_id,
            active = true
        WHERE id = NEW.applicant_profile_id
          AND role = 'carrier';
    END IF;

    RETURN NEW;
END;
$_$;
