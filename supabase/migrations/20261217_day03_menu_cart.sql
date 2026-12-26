-- Day 03: Keep public menu browsing (including Out of Stock labels).
-- The broad public read policy remains; remove the redundant available-only policy.
DROP POLICY IF EXISTS "Public can read available menu items" ON public.menu_items;
