-- 팀원 알림: 알림 받을 폰, 끈 팀, 보낸 기록, 알림 열쇠 (rooms.sql 다음에 실행. 여러 번 실행해도 괜찮음)
-- 앱은 이 표들을 직접 못 읽고, 서버 함수 push 만 읽고 씀
create table if not exists public.push_devices (
  endpoint text primary key,                                             -- 브라우저 회사가 준 이 폰의 알림 주소
  user_id uuid not null references auth.users on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_devices_user on public.push_devices (user_id);

-- 알림을 끈 팀 (없으면 켜진 것)
create table if not exists public.push_off (
  user_id uuid not null references auth.users on delete cascade,
  family_id uuid not null references public.families on delete cascade,
  primary key (user_id, family_id)
);

-- 이미 알린 기록: 같은 기록을 두 번 알리지 않고, 10분에 한 번만 보내려고 적어 둠
create table if not exists public.push_log (
  trip_id uuid primary key,
  family_id uuid not null references public.families on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  sent boolean not null default false,
  at timestamptz not null default now()
);
create index if not exists push_log_recent on public.push_log (family_id, user_id, at);

-- 알림을 보낼 때 쓰는 열쇠. 함수가 처음 불릴 때 스스로 만들어 넣음
create table if not exists public.push_keys (id int primary key default 1 check (id = 1), keys jsonb not null);

do $$
declare t text;
begin
  foreach t in array array['push_devices', 'push_off', 'push_log', 'push_keys'] loop
    execute format('alter table public.%I enable row level security', t); -- 정책이 없으니 앱에서는 한 줄도 못 봄
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
notify pgrst, 'reload schema';
