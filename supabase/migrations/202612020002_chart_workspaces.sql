begin;

create table if not exists public.chart_workspaces (
  user_id uuid not null references auth.users(id) on delete cascade,
  symbol text not null,
  interval text not null,
  indicator_config jsonb not null default '{}'::jsonb,
  drawings jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, symbol, interval)
);

drop trigger if exists chart_workspaces_touch_updated_at
  on public.chart_workspaces;
create trigger chart_workspaces_touch_updated_at
before update on public.chart_workspaces
for each row execute function public.touch_updated_at();

alter table public.chart_workspaces enable row level security;

drop policy if exists "chart_workspaces_own_all"
  on public.chart_workspaces;
create policy "chart_workspaces_own_all"
on public.chart_workspaces for all
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "chart_workspaces_admin_read"
  on public.chart_workspaces;
create policy "chart_workspaces_admin_read"
on public.chart_workspaces for select
to authenticated
using (public.is_admin());

revoke all on table public.chart_workspaces from anon;
grant select, insert, update, delete
  on table public.chart_workspaces to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chart_workspaces'
  ) then
    alter publication supabase_realtime add table public.chart_workspaces;
  end if;
end
$$;

commit;
