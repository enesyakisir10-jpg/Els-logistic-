BEGIN;

CREATE OR REPLACE FUNCTION public.admin_create_factory_company(p_company_name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_company_id uuid;
BEGIN
    IF public.current_app_role() IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Bu işlem için admin yetkisi gereklidir.';
    END IF;

    IF NULLIF(trim(p_company_name), '') IS NULL THEN
        RAISE EXCEPTION 'Fabrika şirket adı boş olamaz.';
    END IF;

    INSERT INTO public.factory_companies (company_name, created_by)
    VALUES (trim(p_company_name), auth.uid())
    RETURNING id INTO v_company_id;

    RETURN v_company_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_add_factory_member(
    p_factory_company_id uuid,
    p_user_email text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
    v_user_id uuid;
    v_role public.app_role;
    v_company_active boolean;
BEGIN
    IF public.current_app_role() IS DISTINCT FROM 'admin' THEN
        RAISE EXCEPTION 'Bu işlem için admin yetkisi gereklidir.';
    END IF;

    IF NULLIF(trim(p_user_email), '') IS NULL THEN
        RAISE EXCEPTION 'E-posta adresi boş olamaz.';
    END IF;

    SELECT active INTO v_company_active
    FROM public.factory_companies
    WHERE id = p_factory_company_id;

    IF v_company_active IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Fabrika bulunamadı veya aktif değil.';
    END IF;

    SELECT u.id, p.role
    INTO v_user_id, v_role
    FROM auth.users u
    JOIN public.profiles p ON p.id = u.id
    WHERE lower(u.email) = lower(trim(p_user_email))
    LIMIT 1;

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Bu e-posta ile kayıtlı kullanıcı bulunamadı. Önce kullanıcı hesabı oluşturulmalıdır.';
    END IF;

    IF v_role IS DISTINCT FROM 'factory' THEN
        RAISE EXCEPTION 'Admin veya staff hesabı fabrika hesabına dönüştürülemez.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM public.factory_members
        WHERE user_id = v_user_id AND active = true
    ) THEN
        RAISE EXCEPTION 'Bu kullanıcı zaten aktif bir fabrikaya bağlı.';
    END IF;

    INSERT INTO public.factory_members (
        factory_company_id, user_id, active
    )
    VALUES (p_factory_company_id, v_user_id, true)
    ON CONFLICT (user_id)
    DO UPDATE SET
        factory_company_id = EXCLUDED.factory_company_id,
        active = true;

    RETURN v_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_factory_company(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_add_factory_member(uuid, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.admin_create_factory_company(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_add_factory_member(uuid, text) TO authenticated;

COMMIT;
