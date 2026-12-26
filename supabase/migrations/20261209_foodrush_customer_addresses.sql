CREATE TABLE IF NOT EXISTS public.foodrush_customer_addresses (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  address_line TEXT NOT NULL,
  pincode TEXT NOT NULL,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.foodrush_customer_addresses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "customer_read_own_foodrush_address"
ON public.foodrush_customer_addresses;

CREATE POLICY "customer_read_own_foodrush_address"
ON public.foodrush_customer_addresses
FOR SELECT TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "customer_insert_own_foodrush_address"
ON public.foodrush_customer_addresses;

CREATE POLICY "customer_insert_own_foodrush_address"
ON public.foodrush_customer_addresses
FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "customer_update_own_foodrush_address"
ON public.foodrush_customer_addresses;

CREATE POLICY "customer_update_own_foodrush_address"
ON public.foodrush_customer_addresses
FOR UPDATE TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE
ON public.foodrush_customer_addresses TO authenticated;
