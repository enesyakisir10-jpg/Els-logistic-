BEGIN;

-- LUN numaralari veritabaninda atomik uretilir.
CREATE SEQUENCE public.lunaris_freight_number_seq;

CREATE OR REPLACE FUNCTION public.generate_lunaris_freight_number()
RETURNS text
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path TO ''
AS $$
    SELECT 'LUN-' || nextval('public.lunaris_freight_number_seq')::text;
$$;


-- Fabrika şirketleri: carrier_companies tablosundan tamamen bağımsız.
CREATE TABLE public.factory_companies (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_name text NOT NULL,
    company_email text,
    company_phone text,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid REFERENCES auth.users(id)
);

-- Bir fabrikaya birden fazla kullanıcı bağlanabilir.
CREATE TABLE public.factory_members (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    factory_company_id uuid NOT NULL
        REFERENCES public.factory_companies(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (factory_company_id, user_id),
    UNIQUE (user_id)
);

-- Fabrikanın tam adresleri ve ticari fiyatı bu korumalı tabloda tutulur.
CREATE TABLE public.lunaris_freight_loads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    load_number text NOT NULL UNIQUE DEFAULT public.generate_lunaris_freight_number(),

    factory_company_id uuid NOT NULL
        REFERENCES public.factory_companies(id),

    created_by uuid NOT NULL REFERENCES auth.users(id),

    pickup_address text NOT NULL,
    pickup_city text NOT NULL,
    pickup_country text NOT NULL,
    delivery_address text NOT NULL,
    delivery_city text NOT NULL,
    delivery_country text NOT NULL,

    cargo_type text,
    cargo_description text,
    tonnage numeric(12,2),
    pickup_at timestamptz,
    delivery_at timestamptz,
    customs_location text,

    initial_factory_price numeric(12,2) NOT NULL,
    current_factory_price numeric(12,2) NOT NULL,
    agreed_factory_price numeric(12,2),
    carrier_offer_price numeric(12,2)
        GENERATED ALWAYS AS (
            CASE
                WHEN agreed_factory_price IS NOT NULL
                THEN agreed_factory_price - 200
                ELSE NULL
            END
        ) STORED,

    status text NOT NULL DEFAULT 'submitted'
        CHECK (status IN (
            'submitted',
            'negotiating',
            'agreed',
            'published',
            'carrier_accepted',
            'assigned',
            'completed',
            'cancelled'
        )),

    negotiation_turn text NOT NULL DEFAULT 'admin'
        CHECK (negotiation_turn IN ('admin', 'factory', 'none')),

    accepted_carrier_company_id uuid
        REFERENCES public.carrier_companies(id),

    linked_load_id uuid UNIQUE
        REFERENCES public.loads(id),

    published_at timestamptz,
    carrier_accepted_at timestamptz,
    assigned_at timestamptz,

    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT lunaris_freight_initial_price_check
        CHECK (initial_factory_price > 200
           AND mod(initial_factory_price, 50) = 0),

    CONSTRAINT lunaris_freight_current_price_check
        CHECK (current_factory_price > 200
           AND mod(current_factory_price, 50) = 0),

    CONSTRAINT lunaris_freight_agreed_price_check
        CHECK (
            agreed_factory_price IS NULL
            OR (
                agreed_factory_price > 200
                AND mod(agreed_factory_price, 50) = 0
            )
        )
);

-- Her fabrika/admin teklifini denetim geçmişinde sakla.
CREATE TABLE public.lunaris_freight_price_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    freight_load_id uuid NOT NULL
        REFERENCES public.lunaris_freight_loads(id) ON DELETE CASCADE,
    offered_by text NOT NULL
        CHECK (offered_by IN ('factory', 'admin')),
    offered_by_user_id uuid NOT NULL REFERENCES auth.users(id),
    offered_price numeric(12,2) NOT NULL
        CHECK (offered_price > 200 AND mod(offered_price, 50) = 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX lunaris_freight_factory_loads_idx
    ON public.lunaris_freight_loads(factory_company_id, created_at DESC);

CREATE INDEX lunaris_freight_carrier_list_idx
    ON public.lunaris_freight_loads(status, published_at DESC);

CREATE INDEX lunaris_freight_price_history_idx
    ON public.lunaris_freight_price_history(freight_load_id, created_at);

-- Doğrudan tablo erişimi kapalı: erişim yalnızca kontrollü RPC'lerle.
ALTER TABLE public.factory_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.factory_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lunaris_freight_loads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lunaris_freight_price_history ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.factory_companies FROM anon, authenticated;
REVOKE ALL ON public.factory_members FROM anon, authenticated;
REVOKE ALL ON public.lunaris_freight_loads FROM anon, authenticated;
REVOKE ALL ON public.lunaris_freight_price_history FROM anon, authenticated;

GRANT ALL ON public.factory_companies TO service_role;
GRANT ALL ON public.factory_members TO service_role;
GRANT ALL ON public.lunaris_freight_loads TO service_role;
GRANT ALL ON public.lunaris_freight_price_history TO service_role;

COMMIT;
