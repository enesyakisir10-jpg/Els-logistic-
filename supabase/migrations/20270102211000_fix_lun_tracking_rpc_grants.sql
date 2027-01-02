BEGIN;
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.secure_lun_tracking_lookup(text) TO anon, authenticated;
COMMIT;
