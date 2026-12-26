BEGIN;

-- Add multiple-address support.
ALTER TABLE public.foodrush_customer_addresses
  ADD COLUMN IF NOT EXISTS id uuid,
  ADD COLUMN IF NOT EXISTS tag text NOT NULL DEFAULT 'Home',
  ADD COLUMN IF NOT EXISTS label text NOT NULL DEFAULT 'Home',
  ADD COLUMN IF NOT EXISTS is_default boolean NOT NULL DEFAULT true;

UPDATE public.foodrush_customer_addresses
SET id = gen_random_uuid()
WHERE id IS NULL;

ALTER TABLE public.foodrush_customer_addresses
  ALTER COLUMN id SET DEFAULT gen_random_uuid(),
  ALTER COLUMN id SET NOT NULL;

-- Replace user_id primary key with address id.
DO $$
DECLARE
  pk_name text;
BEGIN
  SELECT conname INTO pk_name
  FROM pg_constraint
  WHERE conrelid = 'public.foodrush_customer_addresses'::regclass
    AND contype = 'p';

  IF pk_name IS NOT NULL THEN
    EXECUTE format(
      'ALTER TABLE public.foodrush_customer_addresses DROP CONSTRAINT %I',
      pk_name
    );
  END IF;

  ALTER TABLE public.foodrush_customer_addresses
    ADD CONSTRAINT foodrush_customer_addresses_pkey PRIMARY KEY (id);
END $$;

-- One default address per customer.
CREATE INDEX IF NOT EXISTS foodrush_customer_addresses_user_idx
  ON public.foodrush_customer_addresses(user_id);

CREATE UNIQUE INDEX IF NOT EXISTS foodrush_customer_one_default_address
  ON public.foodrush_customer_addresses(user_id)
  WHERE is_default = true;

-- Rebuild address policies.
ALTER TABLE public.foodrush_customer_addresses
  ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  p record;
BEGIN
  FOR p IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'foodrush_customer_addresses'
  LOOP
    EXECUTE format(
      'DROP POLICY %I ON public.foodrush_customer_addresses',
      p.policyname
    );
  END LOOP;
END $$;

CREATE POLICY customer_addresses_select_own
  ON public.foodrush_customer_addresses
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY customer_addresses_insert_own
  ON public.foodrush_customer_addresses
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY customer_addresses_update_own
  ON public.foodrush_customer_addresses
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY customer_addresses_delete_own
  ON public.foodrush_customer_addresses
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- Minimum permissions.
REVOKE ALL ON TABLE public.foodrush_customer_addresses
  FROM anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.foodrush_customer_addresses
  TO authenticated;

-- Profile fields editable by authenticated customers.
GRANT UPDATE (full_name, phone)
  ON TABLE public.profiles TO authenticated;


-- Atomically change the customer's default address.
CREATE OR REPLACE FUNCTION public.foodrush_set_default_address(
  p_address_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.foodrush_customer_addresses
  SET is_default = false,
      updated_at = now()
  WHERE user_id = auth.uid()
    AND is_default = true;

  UPDATE public.foodrush_customer_addresses
  SET is_default = true,
      updated_at = now()
  WHERE id = p_address_id
    AND user_id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Address not found';
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.foodrush_set_default_address(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.foodrush_set_default_address(uuid)
  TO authenticated;

COMMIT;
