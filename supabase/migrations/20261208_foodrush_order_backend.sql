-- FoodRush order backend foundation.
-- Apply this migration in Supabase SQL Editor before live checkout.

ALTER TABLE public.chakho_orders
  ADD COLUMN IF NOT EXISTS auth_user_id uuid,
  ADD COLUMN IF NOT EXISTS idempotency_key text,
  ADD COLUMN IF NOT EXISTS payment_id text,
  ADD COLUMN IF NOT EXISTS payment_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz,
  ADD COLUMN IF NOT EXISTS cash_collected_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now(),
  ADD COLUMN IF NOT EXISTS item_total numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delivery_fee numeric NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS chakho_orders_auth_user_idx
  ON public.chakho_orders(auth_user_id);

CREATE INDEX IF NOT EXISTS chakho_orders_status_created_idx
  ON public.chakho_orders(status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS chakho_orders_user_idempotency_uidx
  ON public.chakho_orders(auth_user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.chakho_menu_items (
  item_id text PRIMARY KEY,
  name text NOT NULL,
  price integer NOT NULL CHECK (price >= 0),
  available boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.foodrush_user_roles (
  user_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('owner', 'rider', 'kitchen', 'admin')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role)
);

CREATE TABLE IF NOT EXISTS public.chakho_order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL,
  actor_user_id uuid,
  event_type text NOT NULL,
  event_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chakho_order_events_order_idx
  ON public.chakho_order_events(order_id, created_at);

-- These tables are accessed by trusted server routes using service-role credentials.
ALTER TABLE public.chakho_menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.foodrush_user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chakho_order_events ENABLE ROW LEVEL SECURITY;
