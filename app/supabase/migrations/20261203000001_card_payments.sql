-- Card payments at the table (Neelaryan table service).
-- On its own so the new enum value is committed before later migrations use it.
alter type public.payment_method add value if not exists 'card';
