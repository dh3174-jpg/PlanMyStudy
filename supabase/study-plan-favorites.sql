begin;

-- Copy the exact type of the live run ID, including a domain if one is used.
do $$
declare
  run_id_type text;
begin
  select pg_catalog.format_type(atttypid, atttypmod)
    into strict run_id_type
  from pg_catalog.pg_attribute
  where attrelid = 'public.prompt_chain_runs'::regclass
    and attname = 'id' and attnum > 0 and not attisdropped;

  execute format($ddl$
    create table public.study_plan_favorites (
      run_id %s not null references public.prompt_chain_runs(id) on delete cascade,
      user_id uuid not null references auth.users(id) on delete cascade,
      created_at timestamptz not null default now(),
      primary key (run_id, user_id)
    )
  $ddl$, run_id_type);
end $$;

alter table public.study_plan_favorites enable row level security;

revoke all on public.study_plan_favorites from public, anon, authenticated;
grant select on public.study_plan_favorites to authenticated;
grant insert (run_id, user_id) on public.study_plan_favorites to authenticated;
grant delete on public.study_plan_favorites to authenticated;

create policy study_plan_favorites_select_own
on public.study_plan_favorites for select to authenticated
using (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.prompt_chain_runs r
    where r.id = study_plan_favorites.run_id and r.user_id = (select auth.uid())
  )
);

create policy study_plan_favorites_insert_own
on public.study_plan_favorites for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.prompt_chain_runs r
    where r.id = study_plan_favorites.run_id and r.user_id = (select auth.uid())
  )
);

create policy study_plan_favorites_delete_own
on public.study_plan_favorites for delete to authenticated
using (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.prompt_chain_runs r
    where r.id = study_plan_favorites.run_id and r.user_id = (select auth.uid())
  )
);

commit;
