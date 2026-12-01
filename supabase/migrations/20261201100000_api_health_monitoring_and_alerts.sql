create extension if not exists pg_cron;
create extension if not exists pg_net;

create table if not exists public.api_health_checks (
  id bigint generated always as identity primary key,
  service_key text not null,
  status text not null check (status in ('operational','degraded','down')),
  latency_ms integer,
  message text,
  checked_at timestamptz not null default now()
);
create index if not exists api_health_checks_service_checked_idx
  on public.api_health_checks(service_key, checked_at desc);

create table if not exists public.api_health_incidents (
  id bigint generated always as identity primary key,
  service_key text not null,
  status text not null check (status in ('degraded','down','resolved')),
  summary text not null,
  started_at timestamptz not null default now(),
  resolved_at timestamptz,
  last_notified_at timestamptz
);
create index if not exists api_health_incidents_started_idx
  on public.api_health_incidents(started_at desc);

create table if not exists public.api_health_monitor_config (
  id boolean primary key default true check (id = true),
  cron_token_hash text not null,
  alerts_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.api_health_checks enable row level security;
alter table public.api_health_incidents enable row level security;
alter table public.api_health_monitor_config enable row level security;
revoke all on public.api_health_checks from anon, authenticated;
revoke all on public.api_health_incidents from anon, authenticated;
revoke all on public.api_health_monitor_config from anon, authenticated;
grant all on public.api_health_checks to service_role;
grant all on public.api_health_incidents to service_role;
grant all on public.api_health_monitor_config to service_role;
grant usage, select on sequence public.api_health_checks_id_seq to service_role;
grant usage, select on sequence public.api_health_incidents_id_seq to service_role;

do $$
declare monitor_token text;
begin
  if not exists (select 1 from public.api_health_monitor_config where id = true) then
    monitor_token := encode(extensions.gen_random_bytes(32), 'hex');
    perform vault.create_secret(monitor_token, 'artist_playground_api_health_monitor_token');
    insert into public.api_health_monitor_config(id, cron_token_hash)
    values (true, encode(extensions.digest(convert_to(monitor_token, 'UTF8'), 'sha256'), 'hex'));
  end if;
end $$;

select cron.schedule(
  'artist-playground-api-health-monitor',
  '*/5 * * * *',
  $job$
    select net.http_post(
      url := 'https://ouxwimiirtopfkbbgpmg.supabase.co/functions/v1/api-health-monitor',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-monitor-token', (select decrypted_secret from vault.decrypted_secrets where name = 'artist_playground_api_health_monitor_token')
      ),
      body := '{"action":"check"}'::jsonb,
      timeout_milliseconds := 10000
    );
  $job$
);