begin;

do $$
begin
  create type public.app_role as enum ('member', 'admin');
exception
  when duplicate_object then null;
end
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  role public.app_role not null default 'member',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  watchlist jsonb not null default '[]'::jsonb,
  selected_symbol text not null default 'BTCUSDT',
  settings jsonb not null default '{}'::jsonb,
  learning_settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.review_trades (
  user_id uuid not null references auth.users(id) on delete cascade,
  trade_id text not null,
  payload jsonb not null default '{}'::jsonb,
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, trade_id)
);

create table if not exists public.live_sessions (
  user_id uuid not null references auth.users(id) on delete cascade,
  session_key text not null,
  payload jsonb not null default '{}'::jsonb,
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, session_key)
);

create table if not exists public.learning_models (
  user_id uuid not null references auth.users(id) on delete cascade,
  model_key text not null,
  payload jsonb not null default '{}'::jsonb,
  deleted_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, model_key)
);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, coalesce(new.email, ''))
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

create or replace function public.set_user_role(
  target_user uuid,
  new_role public.app_role
)
returns void
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
begin
  if not public.is_admin() then
    raise exception '没有后台管理权限';
  end if;

  if target_user = auth.uid()
     and new_role = 'member'
     and (select count(*) from public.profiles where role = 'admin') <= 1 then
    raise exception '不能移除最后一个管理员';
  end if;

  update public.profiles
  set role = new_role,
      updated_at = now()
  where id = target_user;
end;
$$;

create or replace function public.import_my_legacy_state(payload jsonb)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
declare
  owner_id uuid := auth.uid();
begin
  if owner_id is null then
    raise exception '未登录';
  end if;

  if exists (
    select 1 from public.workspace_preferences where user_id = owner_id
  ) then
    return false;
  end if;

  insert into public.workspace_preferences (
    user_id,
    watchlist,
    selected_symbol,
    settings,
    learning_settings
  )
  values (
    owner_id,
    coalesce(payload->'watchlist', '[]'::jsonb),
    coalesce(nullif(payload->>'selected', ''), 'BTCUSDT'),
    coalesce(payload->'settings', '{}'::jsonb),
    jsonb_build_object(
      'enabled', coalesce((payload->'learning'->>'enabled')::boolean, true),
      'filterLive', coalesce((payload->'learning'->>'filterLive')::boolean, true),
      'threshold', coalesce((payload->'learning'->>'threshold')::numeric, 0.56)
    )
  );

  insert into public.review_trades (user_id, trade_id, payload)
  select
    owner_id,
    coalesce(item->>'id', 'legacy-' || row_number() over ()::text),
    item
  from jsonb_array_elements(coalesce(payload->'reviewTrades', '[]'::jsonb)) item
  on conflict (user_id, trade_id) do update
  set payload = excluded.payload,
      deleted_at = null;

  insert into public.live_sessions (user_id, session_key, payload)
  select owner_id, entry.key, entry.value
  from jsonb_each(coalesce(payload->'liveTests', '{}'::jsonb)) entry
  on conflict (user_id, session_key) do update
  set payload = excluded.payload,
      deleted_at = null;

  insert into public.learning_models (user_id, model_key, payload)
  select
    owner_id,
    entry.key,
    jsonb_build_object(
      'model', entry.value,
      'logs', coalesce(payload->'learning'->'logs'->entry.key, '[]'::jsonb)
    )
  from jsonb_each(coalesce(payload->'learning'->'models', '{}'::jsonb)) entry
  on conflict (user_id, model_key) do update
  set payload = excluded.payload,
      deleted_at = null;

  return true;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert or update of email on auth.users
for each row execute function public.handle_new_user();

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
before update on public.profiles
for each row execute function public.touch_updated_at();

drop trigger if exists workspace_preferences_touch_updated_at
  on public.workspace_preferences;
create trigger workspace_preferences_touch_updated_at
before update on public.workspace_preferences
for each row execute function public.touch_updated_at();

drop trigger if exists review_trades_touch_updated_at on public.review_trades;
create trigger review_trades_touch_updated_at
before update on public.review_trades
for each row execute function public.touch_updated_at();

drop trigger if exists live_sessions_touch_updated_at on public.live_sessions;
create trigger live_sessions_touch_updated_at
before update on public.live_sessions
for each row execute function public.touch_updated_at();

drop trigger if exists learning_models_touch_updated_at on public.learning_models;
create trigger learning_models_touch_updated_at
before update on public.learning_models
for each row execute function public.touch_updated_at();

insert into public.profiles (id, email)
select id, coalesce(email, '')
from auth.users
on conflict (id) do update set email = excluded.email;

alter table public.profiles enable row level security;
alter table public.workspace_preferences enable row level security;
alter table public.review_trades enable row level security;
alter table public.live_sessions enable row level security;
alter table public.learning_models enable row level security;

drop policy if exists "profiles_read_own_or_admin" on public.profiles;
create policy "profiles_read_own_or_admin"
on public.profiles for select
to authenticated
using (id = auth.uid() or public.is_admin());

drop policy if exists "profiles_admin_update" on public.profiles;

drop policy if exists "preferences_own_all" on public.workspace_preferences;
create policy "preferences_own_all"
on public.workspace_preferences for all
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "preferences_admin_read"
  on public.workspace_preferences;
create policy "preferences_admin_read"
on public.workspace_preferences for select
to authenticated
using (public.is_admin());

drop policy if exists "review_trades_own_all" on public.review_trades;
create policy "review_trades_own_all"
on public.review_trades for all
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "review_trades_admin_read" on public.review_trades;
create policy "review_trades_admin_read"
on public.review_trades for select
to authenticated
using (public.is_admin());

drop policy if exists "live_sessions_own_all" on public.live_sessions;
create policy "live_sessions_own_all"
on public.live_sessions for all
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "live_sessions_admin_read" on public.live_sessions;
create policy "live_sessions_admin_read"
on public.live_sessions for select
to authenticated
using (public.is_admin());

drop policy if exists "learning_models_own_all" on public.learning_models;
create policy "learning_models_own_all"
on public.learning_models for all
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "learning_models_admin_read" on public.learning_models;
create policy "learning_models_admin_read"
on public.learning_models for select
to authenticated
using (public.is_admin());

revoke all on function public.touch_updated_at() from public;
revoke all on function public.is_admin() from public;
revoke all on function public.handle_new_user() from public;
revoke all on function public.set_user_role(uuid, public.app_role) from public;
revoke all on function public.import_my_legacy_state(jsonb) from public;

revoke all on table public.profiles from anon;
revoke all on table public.workspace_preferences from anon;
revoke all on table public.review_trades from anon;
revoke all on table public.live_sessions from anon;
revoke all on table public.learning_models from anon;

grant select on table public.profiles to authenticated;
grant select, insert, update, delete
  on table public.workspace_preferences to authenticated;
grant select, insert, update, delete
  on table public.review_trades to authenticated;
grant select, insert, update, delete
  on table public.live_sessions to authenticated;
grant select, insert, update, delete
  on table public.learning_models to authenticated;

grant execute on function public.is_admin() to authenticated;
grant execute on function public.set_user_role(uuid, public.app_role)
  to authenticated;
grant execute on function public.import_my_legacy_state(jsonb)
  to authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'workspace_preferences',
    'review_trades',
    'live_sessions',
    'learning_models'
  ]
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      execute format(
        'alter publication supabase_realtime add table public.%I',
        table_name
      );
    end if;
  end loop;
end
$$;

commit;
