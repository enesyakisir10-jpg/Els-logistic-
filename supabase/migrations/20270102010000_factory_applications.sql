BEGIN;

CREATE TABLE public.factory_applications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_name text NOT NULL,
    contact_full_name text NOT NULL,
    email text NOT NULL,
    phone text NOT NULL,
    country text NOT NULL,
    address text NOT NULL,
    tax_number text NOT NULL,
    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected')),
    reviewed_by uuid REFERENCES auth.users(id),
    reviewed_at timestamptz,
    rejection_reason text,
    factory_company_id uuid REFERENCES public.factory_companies(id),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX factory_applications_status_created_idx
ON public.factory_applications(status, created_at DESC);

ALTER TABLE public.factory_applications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.factory_applications FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.factory_applications TO service_role;

COMMIT;
