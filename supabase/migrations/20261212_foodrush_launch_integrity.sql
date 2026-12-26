-- Chakho launch integrity: one order ledger, payment uniqueness, private operational records.
-- Apply after the existing 20261208/09 migrations and before enabling live checkout.

ALTER TABLE public.chakho_orders
  ADD COLUMN IF NOT EXISTS checkout_fingerprint text,
  ADD COLUMN IF NOT EXISTS razorpay_order_id text,
  ADD COLUMN IF NOT EXISTS razorpay_payment_id text,
  ADD COLUMN IF NOT EXISTS razorpay_signature text,
  ADD COLUMN IF NOT EXISTS payment_id text,
  ADD COLUMN IF NOT EXISTS payment_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz,
  ADD COLUMN IF NOT EXISTS cash_collected_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS item_total numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delivery_fee numeric NOT NULL DEFAULT 0;

-- Refuse to silently create uniqueness guarantees over already-duplicated gateway references.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.chakho_orders
    WHERE razorpay_order_id IS NOT NULL
    GROUP BY razorpay_order_id HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate razorpay_order_id values exist in chakho_orders; reconcile them before applying launch migration.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.chakho_orders
    WHERE razorpay_payment_id IS NOT NULL
    GROUP BY razorpay_payment_id HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate razorpay_payment_id values exist in chakho_orders; reconcile them before applying launch migration.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.chakho_orders
    WHERE COALESCE(NULLIF(razorpay_payment_id, ''), NULLIF(payment_id, '')) IS NOT NULL
    GROUP BY COALESCE(NULLIF(razorpay_payment_id, ''), NULLIF(payment_id, ''))
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate payment references exist in chakho_orders; reconcile them before applying launch migration.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS chakho_orders_razorpay_order_uidx
  ON public.chakho_orders(razorpay_order_id)
  WHERE razorpay_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS chakho_orders_razorpay_payment_uidx
  ON public.chakho_orders(razorpay_payment_id)
  WHERE razorpay_payment_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS chakho_orders_payment_reference_uidx
  ON public.chakho_orders ((COALESCE(NULLIF(razorpay_payment_id, ''), NULLIF(payment_id, ''))))
  WHERE COALESCE(NULLIF(razorpay_payment_id, ''), NULLIF(payment_id, '')) IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS chakho_orders_user_idempotency_uidx
  ON public.chakho_orders(auth_user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS chakho_orders_customer_history_idx
  ON public.chakho_orders(auth_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS chakho_orders_operations_idx
  ON public.chakho_orders(status, created_at DESC);

-- Order records and internal audit/event ledgers are only accessed by trusted server routes.
ALTER TABLE public.chakho_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chakho_order_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chakho_order_audits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chakho_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.foodrush_user_roles ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.foodrush_user_roles FROM anon, authenticated;
GRANT ALL ON TABLE public.foodrush_user_roles TO service_role;

REVOKE ALL ON TABLE public.chakho_orders FROM anon, authenticated;
REVOKE ALL ON TABLE public.chakho_order_events FROM anon, authenticated;
REVOKE ALL ON TABLE public.chakho_order_audits FROM anon, authenticated;
REVOKE ALL ON TABLE public.chakho_webhook_events FROM anon, authenticated;

GRANT ALL ON TABLE public.chakho_orders TO service_role;
GRANT ALL ON TABLE public.chakho_order_events TO service_role;
GRANT ALL ON TABLE public.chakho_order_audits TO service_role;
GRANT ALL ON TABLE public.chakho_webhook_events TO service_role;


-- Server-only Vault accessor. Secrets are never exposed to anon/authenticated users.
CREATE OR REPLACE FUNCTION public.get_chakho_vault_secret(p_name text)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, vault
AS $$
  SELECT decrypted_secret
  FROM vault.decrypted_secrets
  WHERE name = p_name
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_chakho_vault_secret(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_chakho_vault_secret(text) TO service_role;

NOTIFY pgrst, 'reload schema';
