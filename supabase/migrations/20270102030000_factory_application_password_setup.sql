BEGIN;

ALTER TABLE public.factory_applications
ADD COLUMN auth_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX factory_applications_auth_user_id_uidx
ON public.factory_applications(auth_user_id)
WHERE auth_user_id IS NOT NULL;

COMMIT;
