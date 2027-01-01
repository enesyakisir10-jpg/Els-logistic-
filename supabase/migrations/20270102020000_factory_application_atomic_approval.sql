BEGIN;

CREATE OR REPLACE FUNCTION public.admin_approve_factory_application(
    p_application_id uuid,
    p_user_id uuid,
    p_admin_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_application public.factory_applications%ROWTYPE;
    v_company_id uuid;
    v_existing_role public.app_role;
BEGIN
    IF auth.role() <> 'service_role' THEN
        RAISE EXCEPTION 'Yetkisiz işlem.';
    END IF;

    SELECT *
    INTO v_application
    FROM public.factory_applications
    WHERE id = p_application_id
    FOR UPDATE;

    IF NOT FOUND OR v_application.status <> 'pending' THEN
        RAISE EXCEPTION 'Bekleyen başvuru bulunamadı veya daha önce işleme alındı.';
    END IF;

    SELECT role
    INTO v_existing_role
    FROM public.profiles
    WHERE id = p_user_id;

    IF v_existing_role IN ('admin', 'staff') THEN
        RAISE EXCEPTION 'Bu kullanıcı hesabı fabrika hesabına dönüştürülemez.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.factory_members
        WHERE user_id = p_user_id
          AND active = true
    ) THEN
        RAISE EXCEPTION 'Bu kullanıcı zaten aktif bir fabrikaya bağlı.';
    END IF;

    INSERT INTO public.factory_companies (
        company_name,
        company_email,
        company_phone,
        created_by
    )
    VALUES (
        v_application.company_name,
        v_application.email,
        v_application.phone,
        p_admin_id
    )
    RETURNING id INTO v_company_id;

    INSERT INTO public.profiles (id, full_name, role, active)
    VALUES (
        p_user_id,
        v_application.contact_full_name,
        'factory'::public.app_role,
        true
    )
    ON CONFLICT (id) DO UPDATE
    SET full_name = EXCLUDED.full_name,
        role = EXCLUDED.role,
        active = true;

    INSERT INTO public.factory_members (
        factory_company_id,
        user_id,
        active
    )
    VALUES (v_company_id, p_user_id, true);

    UPDATE public.factory_applications
    SET status = 'approved',
        reviewed_by = p_admin_id,
        reviewed_at = now(),
        factory_company_id = v_company_id
    WHERE id = p_application_id
      AND status = 'pending';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Başvuru durumu güncellenemedi.';
    END IF;

    RETURN v_company_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_approve_factory_application(uuid, uuid, uuid)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_approve_factory_application(uuid, uuid, uuid)
TO service_role;

COMMIT;
