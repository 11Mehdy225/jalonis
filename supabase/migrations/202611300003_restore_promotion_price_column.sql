-- Keep the administration dashboard compatible with databases where the
-- training-offer migration was only partially applied.
alter table public.promotion_codes
  add column if not exists price_xof numeric(12,2) not null default 0;

alter table public.promotion_codes
  drop constraint if exists promotion_codes_price_xof_check;

alter table public.promotion_codes
  add constraint promotion_codes_price_xof_check check(price_xof >= 0);

notify pgrst, 'reload schema';
