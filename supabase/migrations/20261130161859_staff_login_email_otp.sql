-- Server-only, short-lived email OTP challenges for management and system-admin login.
create table if not exists public.staff_login_otp_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null,
  code_hash text not null,
  request_ip_hash text not null,
  attempts integer not null default 0 check (attempts >= 0 and attempts <= 5),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz
);

create index if not exists staff_login_otp_email_created_idx
  on public.staff_login_otp_challenges (email, created_at desc);
create index if not exists staff_login_otp_ip_created_idx
  on public.staff_login_otp_challenges (request_ip_hash, created_at desc);

alter table public.staff_login_otp_challenges enable row level security;
revoke all on table public.staff_login_otp_challenges from public, anon, authenticated;
grant select, insert, update, delete on table public.staff_login_otp_challenges to service_role;

create or replace function public.verify_staff_login_email_otp(
  p_challenge_id uuid,
  p_code_hash text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  challenge public.staff_login_otp_challenges%rowtype;
begin
  select * into challenge
  from public.staff_login_otp_challenges
  where id = p_challenge_id
  for update;

  if not found then return 'invalid'; end if;
  if challenge.consumed_at is not null then return 'used'; end if;
  if challenge.expires_at <= clock_timestamp() then return 'expired'; end if;
  if challenge.attempts >= 5 then return 'locked'; end if;

  if challenge.code_hash <> p_code_hash then
    update public.staff_login_otp_challenges
      set attempts = attempts + 1
      where id = p_challenge_id;
    if challenge.attempts + 1 >= 5 then return 'locked'; end if;
    return 'invalid';
  end if;

  update public.staff_login_otp_challenges
    set consumed_at = clock_timestamp()
    where id = p_challenge_id;
  return 'verified';
end;
$$;

revoke all on function public.verify_staff_login_email_otp(uuid, text) from public, anon, authenticated;
grant execute on function public.verify_staff_login_email_otp(uuid, text) to service_role;
