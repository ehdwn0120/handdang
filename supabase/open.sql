-- 초대 없이 시작하기 + 팀마다 사진 한도 (rooms.sql, photo-limits.sql 다음에 실행)
-- Supabase 대시보드 → SQL Editor 에 통째로 붙여 넣고 Run. 여러 번 실행해도 안전함. 기록과 사진은 건드리지 않음
-- rooms.sql 이나 photo-limits.sql 을 다시 실행했으면 이 파일도 다시 실행
-- 다시 초대로만 받으려면: update public.app_settings set open_start = false where id = 1;

-- 지금 있는 팀은 1GB 그대로, 앞으로 생기는 팀은 500MB
alter table public.families add column if not exists photo_max bigint not null default 1073741824;
alter table public.families alter column photo_max set default 524288000;

-- open_signup(누구나 팀 여러 개, 새 팀 초대)과 따로 둠: 이건 팀이 없는 사람이 자기 팀 하나를 만드는 것만 허락
insert into public.app_settings (id) values (1) on conflict (id) do nothing;
alter table public.app_settings add column if not exists open_start boolean not null default false;

create or replace function public.my_info() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'family_id', m.family_id, 'role', m.role, 'name', coalesce(m.display_name, ''),
    'team', coalesce((select name from public.families where id = m.family_id), ''),
    'photo_max', (select photo_max from public.families where id = m.family_id),
    'admin', public.is_admin(), 'open_signup', s.open_signup, 'open_start', s.open_start)
  from public.app_settings s left join public.members m on m.user_id = auth.uid() and m.family_id = public.my_family()
  where s.id = 1;
$$;

create or replace function public.start_family() returns uuid
language plpgsql security definer set search_path = public as $$
declare f uuid;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  if not (select open_start from public.app_settings where id = 1) then raise exception '지금은 초대받은 분만 쓸 수 있어요'; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text)); -- 두 번 눌러도 팀은 하나
  select family_id into f from public.members where user_id = auth.uid() order by created_at, family_id limit 1;
  if f is not null then return f; end if;
  insert into public.families (name) values ('') returning id into f;
  perform public.join_family(f, 'owner');
  return f;
end $$;
revoke all on function public.start_family() from public, anon;
grant execute on function public.start_family() to authenticated;

-- 서버 함수 photo만 부름: 올리기 전에 한도 확인
create or replace function public.photo_bytes(p_fam uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'mine', coalesce(round(sum(bytes) filter (where family_id = p_fam and deleted_at is null) * 1.15), 0),
    'all', coalesce(round(sum(bytes) * 1.15), 0),
    'max', (select photo_max from public.families where id = p_fam))
  from public.media where kind = 'photo' and storage_path like 'r2:%';
$$;
revoke all on function public.photo_bytes(uuid) from public, anon, authenticated;
grant execute on function public.photo_bytes(uuid) to service_role;

update public.app_settings set open_start = true where id = 1;
notify pgrst, 'reload schema';
