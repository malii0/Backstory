-- Backstory Supabase schema
-- Columns match the live public.media_logs table.
-- Lines marked with "-- Inferred:" indicate constraints or naming inferred
-- from application usage (e.g. upsert conflict target and foreign key).

create table if not exists public.media_logs (
  key text not null,
  is_completed boolean default false,
  is_watchlist boolean default false,
  rating numeric default 0,
  watch_count integer default 0,
  item_data jsonb,
  runtime integer default 0,
  updated_at bigint,
  -- Inferred: foreign key reference to auth.users with cascade delete
  user_id uuid not null references auth.users (id) on delete cascade,

  -- Inferred: composite primary key matching upsert(..., { onConflict: "user_id, key" })
  primary key (user_id, key)
);

alter table public.media_logs enable row level security;

-- Inferred: policy name ("Users can manage their own media logs").
-- Policy scope and expressions match the live policy:
-- FOR ALL, TO authenticated, USING and WITH CHECK (select auth.uid()) = user_id.
drop policy if exists "Users can manage their own media logs" on public.media_logs;

create policy "Users can manage their own media logs"
  on public.media_logs
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
