-- Enforce Level 3 standard maturity.
CREATE OR REPLACE FUNCTION public.enforce_level3_standard_maturity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.carrier_companies cc
    WHERE cc.id = NEW.carrier_company_id
      AND cc.carrier_level = 3
  ) THEN
    NEW.standard_maturity_days := 30;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS enforce_level3_standard_maturity
ON public.loads;

CREATE TRIGGER enforce_level3_standard_maturity
BEFORE INSERT OR UPDATE OF carrier_company_id, standard_maturity_days
ON public.loads
FOR EACH ROW
EXECUTE FUNCTION public.enforce_level3_standard_maturity();

-- Calculate actual payment due dates.
CREATE OR REPLACE FUNCTION public.create_payment_after_delivery()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_level smallint;
  v_days integer;
BEGIN
  IF NEW.status = 'delivered'::public.load_status
     AND OLD.status IS DISTINCT FROM NEW.status THEN

    SELECT cc.carrier_level INTO v_level
    FROM public.carrier_companies cc
    WHERE cc.id = NEW.carrier_company_id;

    v_days := CASE
      WHEN v_level = 3 THEN 30
      ELSE NEW.standard_maturity_days
    END;

    INSERT INTO public.payments (
      load_id, amount, currency, paid, payment_type, due_at
    )
    VALUES (
      NEW.id,
      CASE WHEN NEW.selected_payment_type = 'quickpay'
        THEN NEW.quickpay_price ELSE NEW.agreed_price END,
      NEW.currency,
      false,
      NEW.selected_payment_type,
      CASE
        WHEN NEW.selected_payment_type = 'quickpay'
          THEN now() + interval '4 days'
        WHEN v_days IS NOT NULL
          THEN now() + make_interval(days => v_days)
        ELSE NULL
      END
    )
    ON CONFLICT (load_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$function$;

-- Recreate the existing automatic payment trigger.
DROP TRIGGER IF EXISTS trg_create_payment_after_delivery ON public.loads;

CREATE TRIGGER trg_create_payment_after_delivery
AFTER UPDATE OF status ON public.loads
FOR EACH ROW
EXECUTE FUNCTION public.create_payment_after_delivery();
