-- Private UPI checkout intents. No customer order is created before capture.
CREATE TABLE IF NOT EXISTS public.chakho_checkout_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL,
  idempotency_key text NOT NULL,
  checkout_fingerprint text NOT NULL,
  razorpay_order_id text NOT NULL UNIQUE,
  total_amount numeric NOT NULL CHECK (total_amount > 0),
  order_payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'CREATED'
    CHECK (status IN ('CREATED','CAPTURED','FAILED','FINALIZED','REVIEW_REQUIRED')),
  razorpay_payment_id text UNIQUE,
  razorpay_signature text,
  order_id uuid,
  failure_code text,
  failure_description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (auth_user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS chakho_checkout_intents_user_idx
  ON public.chakho_checkout_intents(auth_user_id, created_at DESC);

ALTER TABLE public.chakho_checkout_intents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.chakho_checkout_intents FROM anon, authenticated;
GRANT ALL ON TABLE public.chakho_checkout_intents TO service_role;

-- Atomically create the real order once a captured payment is verified.
CREATE OR REPLACE FUNCTION public.chakho_finalize_checkout_intent(
  p_razorpay_order_id text,
  p_razorpay_payment_id text,
  p_razorpay_signature text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_intent public.chakho_checkout_intents%ROWTYPE;
  v_order public.chakho_orders%ROWTYPE;
  v_columns text;
  v_values text;
BEGIN
  SELECT * INTO v_intent
  FROM public.chakho_checkout_intents
  WHERE razorpay_order_id = p_razorpay_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'CHECKOUT_INTENT_NOT_FOUND';
  END IF;

  IF v_intent.razorpay_payment_id IS NOT NULL
     AND v_intent.razorpay_payment_id <> p_razorpay_payment_id THEN
    RAISE EXCEPTION 'PAYMENT_ID_CONFLICT';
  END IF;

  IF v_intent.status = 'FINALIZED' AND v_intent.order_id IS NOT NULL THEN
    SELECT * INTO v_order
    FROM public.chakho_orders WHERE id = v_intent.order_id;
    RETURN jsonb_build_object('created', false, 'order', to_jsonb(v_order));
  END IF;

  IF v_intent.status NOT IN ('CREATED','CAPTURED') THEN
    RAISE EXCEPTION 'CHECKOUT_INTENT_NOT_FINALIZABLE';
  END IF;

  -- Build an insert from only real, non-generated columns supplied in payload.
  SELECT
    string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum),
    string_agg(format('(s.r).%I', a.attname), ', ' ORDER BY a.attnum)
  INTO v_columns, v_values
  FROM pg_attribute a
  WHERE a.attrelid = 'public.chakho_orders'::regclass
    AND a.attnum > 0
    AND NOT a.attisdropped
    AND a.attgenerated = ''
    AND v_intent.order_payload ? a.attname;

  IF v_columns IS NULL THEN
    RAISE EXCEPTION 'CHECKOUT_ORDER_PAYLOAD_EMPTY';
  END IF;

  EXECUTE format(
    'INSERT INTO public.chakho_orders (%s)
     SELECT %s
     FROM (SELECT jsonb_populate_record(NULL::public.chakho_orders, $1) AS r) s
     RETURNING *',
    v_columns, v_values
  )
  INTO v_order
  USING v_intent.order_payload || jsonb_build_object(
    'payment_status', 'PAID',
    'status', 'CONFIRMED',
    'razorpay_order_id', p_razorpay_order_id,
    'razorpay_payment_id', p_razorpay_payment_id,
    'payment_id', p_razorpay_payment_id,
    'razorpay_signature', p_razorpay_signature,
    'payment_verified_at', now(),
    'updated_at', now()
  );

  UPDATE public.chakho_checkout_intents
  SET status = 'FINALIZED',
      razorpay_payment_id = p_razorpay_payment_id,
      razorpay_signature = p_razorpay_signature,
      order_id = v_order.id,
      updated_at = now()
  WHERE id = v_intent.id;

  RETURN jsonb_build_object('created', true, 'order', to_jsonb(v_order));
END;
$$;

REVOKE ALL ON FUNCTION public.chakho_finalize_checkout_intent(text,text,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.chakho_finalize_checkout_intent(text,text,text)
  TO service_role;
