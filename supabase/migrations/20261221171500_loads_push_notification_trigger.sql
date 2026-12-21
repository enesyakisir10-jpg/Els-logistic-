CREATE OR REPLACE FUNCTION public.notify_load_push_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_secret text;
  v_target_user_id uuid;
  v_url text := 'https://blnijoelcqwmhzghzlwr.supabase.co/functions/v1/send-push-notification';
  v_payload jsonb;
BEGIN
  SELECT decrypted_secret
    INTO v_secret
    FROM vault.decrypted_secrets
   WHERE name = 'lunaris_webhook_secret'
   ORDER BY created_at DESC
   LIMIT 1;

  IF v_secret IS NULL OR length(trim(v_secret)) = 0 THEN
    RAISE WARNING 'notify_load_push_event: lunaris_webhook_secret not found in vault';
    RETURN NEW;
  END IF;

  IF NEW.carrier_company_id IS NOT NULL
     AND NEW.carrier_offer_status = 'pending'
     AND (
       TG_OP = 'INSERT'
       OR OLD.carrier_company_id IS DISTINCT FROM NEW.carrier_company_id
       OR OLD.carrier_offer_status IS DISTINCT FROM NEW.carrier_offer_status
     )
  THEN
    SELECT owner_profile_id
      INTO v_target_user_id
      FROM public.carrier_companies
     WHERE id = NEW.carrier_company_id;

    IF v_target_user_id IS NOT NULL THEN
      v_payload := jsonb_build_object(
        'user_id', v_target_user_id,
        'load_id', NEW.id,
        'event', 'carrier_offer'
      );

      PERFORM extensions.http_post(
        url := v_url,
        body := v_payload,
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-lunaris-webhook-secret', v_secret
        )
      );
    END IF;
  END IF;

  IF NEW.driver_id IS NOT NULL
     AND (
       TG_OP = 'INSERT'
       OR OLD.driver_id IS DISTINCT FROM NEW.driver_id
     )
  THEN
    SELECT profile_id
      INTO v_target_user_id
      FROM public.drivers
     WHERE id = NEW.driver_id;

    IF v_target_user_id IS NOT NULL THEN
      v_payload := jsonb_build_object(
        'user_id', v_target_user_id,
        'load_id', NEW.id,
        'event', 'driver_assignment'
      );

      PERFORM extensions.http_post(
        url := v_url,
        body := v_payload,
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-lunaris-webhook-secret', v_secret
        )
      );
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'notify_load_push_event failed for load %: %', NEW.id, SQLERRM;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_load_push_event ON public.loads;

CREATE TRIGGER trg_notify_load_push_event
AFTER INSERT OR UPDATE ON public.loads
FOR EACH ROW
EXECUTE FUNCTION public.notify_load_push_event();
