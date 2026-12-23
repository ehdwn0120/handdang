-- 팀 초대: 링크 하나를 가족 여러 명이 함께 쓰기 (family.sql 다음에 실행)
-- Supabase 대시보드 → SQL Editor 에 통째로 붙여 넣고 Run. 여러 번 실행해도 안전함.
--  · 기록·사진·계정은 건드리지 않음. 예전 앱의 '한 명만 쓰는 링크'도 그대로 됨
--  · family.sql 을 다시 실행했으면 이 파일도 다시 실행

alter table public.invites add column if not exists max_uses int not null default 1;
alter table public.invites add column if not exists uses int not null default 0;
alter table public.invites add column if not exists lands int not null default 0; -- 초대 화면에 보일 '정복한 땅' 수
update public.invites set uses = 1 where used_at is not null and uses = 0;

-- 초대 받기: 정해진 사람 수까지. 새 가족 초대면 가족을 만들고 가족장이 됨
create or replace function public.accept_invite(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare i public.invites; f uuid; r text;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  if public.my_family() is not null then raise exception '이미 가족에 들어가 있어요'; end if;
  select * into i from public.invites where code = p_code and uses < max_uses and expires_at > now() for update;
  if not found then raise exception '초대 링크가 끝났어요. 새 링크를 보내 달라고 해 주세요'; end if;
  if i.family_id is null then
    insert into public.families (name) values ('') returning id into f; r := 'owner';
  else
    f := i.family_id; r := 'member';
  end if;
  insert into public.members (user_id, family_id, role) values (auth.uid(), f, r)
  on conflict (user_id) do update set family_id = excluded.family_id, role = excluded.role, created_at = now();
  update public.invites set uses = uses + 1, used_by = auth.uid(), used_at = now() where code = p_code;
  return f;
end $$;

-- 우리 팀 링크: 쓰던 것이 하루 넘게 남았으면 그대로, 아니면 새로 (7일, 10명)
create or replace function public.team_invite(p_lands int default 0) returns json
language plpgsql security definer set search_path = public as $$
declare f uuid := public.my_family(); i public.invites;
begin
  if coalesce((select role from public.members where user_id = auth.uid()), '') <> 'owner' then
    raise exception '가족장만 초대할 수 있어요';
  end if;
  perform 1 from public.families where id = f for update; -- 두 번 눌러도 링크는 하나
  select * into i from public.invites
  where family_id = f and max_uses > 1 and uses < max_uses and expires_at > now() + interval '1 day'
  order by expires_at desc limit 1;
  if not found then
    insert into public.invites (code, family_id, created_by, max_uses)
    values (replace(gen_random_uuid()::text, '-', ''), f, auth.uid(), 10) returning * into i;
  end if;
  update public.invites set lands = greatest(0, coalesce(p_lands, 0)), created_by = auth.uid() where code = i.code;
  return json_build_object('code', i.code, 'uses', i.uses, 'max', i.max_uses, 'expires', i.expires_at);
end $$;

-- 링크 끊기: 우리 가족으로 들어오는 모든 링크를 바로 끝냄
create or replace function public.close_invites() returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce((select role from public.members where user_id = auth.uid()), '') <> 'owner' then
    raise exception '가족장만 할 수 있어요';
  end if;
  update public.invites set expires_at = now() where family_id = public.my_family() and expires_at > now();
end $$;

-- 내보낸 사람이 같은 링크로 다시 들어오지 못하게, 누가 빠지면 링크도 끊음
create or replace function public.close_invites_on_leave() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.invites set expires_at = now() where family_id = old.family_id and expires_at > now();
  return null;
end $$;
drop trigger if exists members_leave on public.members;
create trigger members_leave after delete on public.members for each row execute function public.close_invites_on_leave();

-- 팀 이름
create or replace function public.set_team_name(p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare n text := btrim(coalesce(p_name, ''));
begin
  if coalesce((select role from public.members where user_id = auth.uid()), '') <> 'owner' then
    raise exception '가족장만 바꿀 수 있어요';
  end if;
  if length(n) > 12 then raise exception '팀 이름은 12자까지 쓸 수 있어요'; end if;
  update public.families set name = n where id = public.my_family();
end $$;

-- 초대받은 화면 (로그인 전): 링크를 가진 사람에게 팀 이름·부른 사람·땅 수만. 기록은 주지 않음
create or replace function public.invite_info(p_code text) returns json
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when i.family_id is null then json_build_object('ok', true, 'new', true)
      else json_build_object('ok', true, 'new', false, 'team', f.name, 'by', coalesce(m.display_name, ''), 'lands', i.lands) end
    from public.invites i
    left join public.families f on f.id = i.family_id
    left join public.members m on m.user_id = i.created_by and m.family_id = i.family_id
    where i.code = p_code and i.uses < i.max_uses and i.expires_at > now()
  ), json_build_object('ok', false));
$$;

create or replace function public.my_info() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'family_id', m.family_id, 'role', m.role, 'name', coalesce(m.display_name, ''),
    'team', coalesce((select name from public.families where id = m.family_id), ''),
    'admin', public.is_admin(), 'open_signup', (select open_signup from public.app_settings where id = 1))
  from (select 1) x left join public.members m on m.user_id = auth.uid();
$$;

revoke execute on function public.team_invite(int), public.close_invites(), public.close_invites_on_leave(),
  public.set_team_name(text), public.invite_info(text) from public, anon;
grant execute on function public.team_invite(int), public.close_invites(), public.set_team_name(text) to authenticated;
grant execute on function public.invite_info(text) to anon, authenticated;
notify pgrst, 'reload schema';
