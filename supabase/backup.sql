-- 밤마다 백업: 새벽 3시 17분(한국)에 모든 글을 비공개 R2 저장소의 backup/ 에 하루 한 파일로 복사 (하는 일은 서버 함수 photo)
-- 순서: 서버 함수 photo 를 새 코드로 바꾼 다음에 실행. 여러 번 실행해도 괜찮음. 끄기: select cron.unschedule('handdang-backup');
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- key 는 "정말 이 데이터베이스가 부른 것"인지 서버 함수가 확인하는 값. 여기서 스스로 만들고 아무도 못 봄
create table if not exists public.backup_state (
  id int primary key default 1 check (id = 1),
  key uuid not null default gen_random_uuid(),
  since timestamptz not null default now(),
  ok_at timestamptz,
  bytes bigint,
  trips int,
  error text
);
insert into public.backup_state (id) values (1) on conflict do nothing;
alter table public.backup_state enable row level security; -- 정책이 없으니 앱에서는 못 봄
revoke all on public.backup_state from public, anon, authenticated;
grant select, update on public.backup_state to service_role;

create or replace function public.run_backup() returns void
language sql security definer set search_path = public as $$
  select net.http_post(
    url := 'https://jtqezkvtlxcalizlalbk.supabase.co/functions/v1/photo',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_dMNKkWgDnw7aFdkwM-Dk9w_FFoO2RVL', 'x-backup', (select key from public.backup_state)),
    body := '{"op":"backup"}'::jsonb,
    timeout_milliseconds := 120000);
$$;

-- 앱 주인만: 마지막으로 잘 된 때. 이틀 넘게 멈추면 앱이 알려 줌
create or replace function public.backup_info() returns json
language sql stable security definer set search_path = public as $$
  select case when public.is_admin() then (select json_build_object('ok_at', ok_at, 'since', since, 'bytes', bytes, 'trips', trips, 'error', error) from public.backup_state) end;
$$;
revoke execute on function public.run_backup(), public.backup_info() from public, anon, authenticated;
grant execute on function public.backup_info() to authenticated;

select cron.schedule('handdang-backup', '17 18 * * *', 'select public.run_backup()');
notify pgrst, 'reload schema';
select public.run_backup(); -- 첫 백업은 지금 바로
