-- Lunaris Group Logistics: secure device push token registration

CREATE TABLE IF NOT EXISTS public.device_push_tokens (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    expo_push_token text NOT NULL UNIQUE,
    platform text NOT NULL CHECK (platform IN ('android', 'ios')),
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.device_push_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own push tokens"
ON public.device_push_tokens;

REVOKE ALL ON public.device_push_tokens FROM anon, authenticated;
GRANT ALL ON public.device_push_tokens TO service_role;

CREATE INDEX IF NOT EXISTS device_push_tokens_user_active_idx
ON public.device_push_tokens (user_id, active);

CREATE OR REPLACE FUNCTION public.register_my_push_token(
    p_token text,
    p_platform text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid := auth.uid();
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Oturum açmanız gerekiyor.';
    END IF;

    IF p_token IS NULL OR length(trim(p_token)) = 0 THEN
        RAISE EXCEPTION 'Push token boş olamaz.';
    END IF;

    IF p_platform NOT IN ('android', 'ios') THEN
        RAISE EXCEPTION 'Geçersiz cihaz platformu.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = v_user_id
          AND p.active = true
          AND p.role::text IN ('carrier', 'driver')
    ) THEN
        RAISE EXCEPTION 'Bu hesap push bildirimi alamaz.';
    END IF;

    INSERT INTO public.device_push_tokens (
        user_id,
        expo_push_token,
        platform,
        active,
        updated_at,
        last_used_at
    )
    VALUES (
        v_user_id,
        trim(p_token),
        p_platform,
        true,
        now(),
        now()
    )
    ON CONFLICT (expo_push_token)
    DO UPDATE SET
        user_id = EXCLUDED.user_id,
        platform = EXCLUDED.platform,
        active = true,
        updated_at = now(),
        last_used_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.unregister_my_push_token(
    p_token text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid := auth.uid();
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Oturum açmanız gerekiyor.';
    END IF;

    UPDATE public.device_push_tokens
    SET active = false,
        updated_at = now()
    WHERE user_id = v_user_id
      AND expo_push_token = p_token;
END;
$$;

REVOKE ALL ON FUNCTION public.register_my_push_token(text, text)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.unregister_my_push_token(text)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.register_my_push_token(text, text)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.unregister_my_push_token(text)
TO authenticated;
