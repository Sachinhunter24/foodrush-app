CREATE TABLE IF NOT EXISTS public.chakho_webhook_events (
  event_id text PRIMARY KEY,
  event_type text NOT NULL,
  razorpay_order_id text,
  razorpay_payment_id text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chakho_webhook_events_order_idx
  ON public.chakho_webhook_events(razorpay_order_id);

CREATE TABLE IF NOT EXISTS public.chakho_order_audits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL,
  actor_role text NOT NULL,
  action text NOT NULL,
  old_status text,
  new_status text,
  old_payment_status text,
  new_payment_status text,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS chakho_order_audits_order_idx
  ON public.chakho_order_audits(order_id, created_at DESC);

ALTER TABLE public.chakho_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chakho_order_audits ENABLE ROW LEVEL SECURITY;
