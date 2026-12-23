-- 여러 팀: 한 계정이 5팀까지 들어가고, 지금 보는 팀 것만 읽고 쓰기 (team.sql 다음에 실행)
-- Supabase 대시보드 → SQL Editor 에 통째로 붙여 넣고 Run. 여러 번 실행해도 안전함.
--  · 먼저 서버 함수 photo, account 를 새 코드로 바꾼 뒤에 실행
--  · 기록·사진은 건드리지 않음. family.sql / team.sql / members.sql 을 다시 실행했으면 이 파일도 다시 실행
--  · 한땅한땅은 요청마다 x-family 로 보는 팀을 알려 줌. 알려 주지 않는 앱(김가네)은 늘 처음 들어간 팀만 봄

-- ───────── 한 사람이 여러 팀에 ─────────
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.members'::regclass and contype = 'p' and array_length(conkey, 1) = 2) then
    alter table public.members drop constraint members_pkey;
    alter table public.members add primary key (user_id, family_id);
  end if;
end $$;

-- 지금 보는 팀. 알려 준 팀의 사람이 아니면 비어 있음 (다른 팀으로 넘기지 않음 → 기록이 엉뚱한 팀에 들어가지 않게)
create or replace function public.my_family() returns uuid
language sql stable security definer set search_path = public as $$
  select m.family_id
  from public.members m, (select nullif(nullif(current_setting('request.headers', true), '')::json ->> 'x-family', '') as f) h
  where m.user_id = auth.uid() and (h.f is null or m.family_id::text = h.f)
  order by m.created_at, m.family_id limit 1;
$$;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select role from public.members where user_id = auth.uid() and family_id = public.my_family()), '');
$$;

-- 실시간 알림에는 요청 정보(headers)가 없음 → 그때만 내가 들어간 모든 팀의 변경을 알려 줌
create or replace function public.live_mine(p_fam uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(current_setting('request.headers', true), '') = ''
    and exists (select 1 from public.members where user_id = auth.uid() and family_id = p_fam);
$$;
do $$
declare t text;
begin
  foreach t in array array['trips', 'places', 'media'] loop
    execute format('drop policy if exists "live read" on public.%I', t);
    execute format('create policy "live read" on public.%I for select using (public.live_mine(family_id))', t);
  end loop;
end $$;

-- ───────── 팀 목록 ─────────
-- p_since: 이 폰에서 팀마다 마지막으로 맞춘 시각 {"팀ID": "시각"} → 그 뒤에 다른 사람이 쓴 기록 수(news)
create or replace function public.my_teams(p_since jsonb default '{}') returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
    'id', m.family_id, 'team', f.name, 'name', coalesce(m.display_name, ''),
    'by', coalesce((select o.display_name from public.members o where o.family_id = m.family_id and o.role = 'owner' and coalesce(o.display_name, '') <> '' order by o.created_at limit 1), ''),
    'members', (select count(*) from public.members x where x.family_id = m.family_id),
    'trips', (select count(*) from public.trips t where t.family_id = m.family_id and t.deleted_at is null and t.status = 'confirmed'),
    'news', case when p_since ? m.family_id::text then
      (select count(*) from public.trips t where t.family_id = m.family_id and t.deleted_at is null and t.created_by is distinct from auth.uid()
        and t.created_at > extract(epoch from (p_since ->> m.family_id::text)::timestamptz) * 1000) else 0 end
  ) order by m.created_at, m.family_id), '[]'::json)
  from public.members m join public.families f on f.id = m.family_id where m.user_id = auth.uid();
$$;

create or replace function public.my_info() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'family_id', m.family_id, 'role', m.role, 'name', coalesce(m.display_name, ''),
    'team', coalesce((select name from public.families where id = m.family_id), ''),
    'admin', public.is_admin(), 'open_signup', (select open_signup from public.app_settings where id = 1))
  from (select 1) x left join public.members m on m.user_id = auth.uid() and m.family_id = public.my_family();
$$;

create or replace function public.set_my_name(p_name text, p_old text default null) returns void
language plpgsql security definer set search_path = public as $$
declare f uuid := public.my_family(); n text := btrim(coalesce(p_name, ''));
begin
  if f is null then raise exception '아직 가족에 들어가 있지 않아요'; end if;
  if length(n) < 1 or length(n) > 20 then raise exception '이름은 1~20자로 써 주세요'; end if;
  update public.members set display_name = n where user_id = auth.uid() and family_id = f;
  if coalesce(btrim(p_old), '') <> '' and btrim(p_old) <> n then
    update public.trips set author = n, updated_at = (extract(epoch from clock_timestamp()) * 1000)::bigint
    where family_id = f and author = btrim(p_old);
  end if;
end $$;

-- ───────── 들어가기 · 만들기 · 나가기 ─────────
-- 팀에 넣기 (5팀까지). 아래 함수들만 부름
create or replace function public.join_family(p_fam uuid, p_role text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text)); -- 두 번 눌러도 5팀을 넘지 않게
  if (select count(*) from public.members where user_id = auth.uid()) >= 5 then raise exception '팀은 5개까지 들어갈 수 있어요'; end if;
  -- 이름은 처음 팀에서 쓰던 것으로 시작 (팀마다 따로 바꿀 수 있음)
  insert into public.members (user_id, family_id, role, display_name) values (auth.uid(), p_fam, p_role,
    (select display_name from public.members where user_id = auth.uid() order by created_at, family_id limit 1));
end $$;

create or replace function public.accept_invite(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare i public.invites; f uuid;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  select * into i from public.invites where code = p_code and uses < max_uses and expires_at > now() for update;
  if not found then raise exception '초대 링크가 끝났어요. 새 링크를 보내 달라고 해 주세요'; end if;
  if exists (select 1 from public.members where user_id = auth.uid() and (family_id = i.family_id or i.family_id is null)) then
    raise exception '이미 팀에 들어가 있어요';
  end if;
  f := i.family_id;
  if f is null then insert into public.families (name) values ('') returning id into f; end if;
  perform public.join_family(f, case when i.family_id is null then 'owner' else 'member' end);
  update public.invites set uses = uses + 1, used_by = auth.uid(), used_at = now() where code = p_code;
  return f;
end $$;

-- 내가 들어가는 새 팀: 앱 주인만 (open_signup이면 누구나)
create or replace function public.new_team(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare f uuid; n text := btrim(coalesce(p_name, ''));
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  if not (public.is_admin() or (select open_signup from public.app_settings where id = 1)) then raise exception '새 팀은 아직 앱 주인만 만들 수 있어요'; end if;
  if length(n) < 1 or length(n) > 12 then raise exception '팀 이름은 1~12자로 써 주세요'; end if;
  insert into public.families (name) values (n) returning id into f;
  perform public.join_family(f, 'owner');
  return f;
end $$;

create or replace function public.start_family() returns uuid
language plpgsql security definer set search_path = public as $$
declare f uuid;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  if not (select open_signup from public.app_settings where id = 1) then raise exception '지금은 초대받은 분만 쓸 수 있어요'; end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then raise exception '이미 가족에 들어가 있어요'; end if;
  insert into public.families (name) values ('') returning id into f;
  perform public.join_family(f, 'owner');
  return f;
end $$;

-- 지금 보는 팀에서 나가기. 내가 쓴 기록은 팀에 남음. 가족장이 나뿐이면 먼저 들어온 사람에게 넘김
create or replace function public.leave_team() returns void
language plpgsql security definer set search_path = public as $$
declare f uuid := public.my_family(); heir uuid;
begin
  if f is null then raise exception '이 팀에 들어가 있지 않아요'; end if;
  perform 1 from public.families where id = f for update;
  select user_id into heir from public.members where family_id = f and user_id <> auth.uid() order by (role = 'owner') desc, created_at limit 1;
  if heir is null then raise exception '혼자 있는 팀이에요. 나가는 대신 가족 전체 지우기를 써 주세요'; end if;
  if public.my_role() = 'owner' then update public.members set role = 'owner' where user_id = heir and family_id = f; end if;
  delete from public.members where user_id = auth.uid() and family_id = f;
end $$;

-- ───────── 가족장이 하는 일: 지금 보는 팀의 가족장인지로 확인 ─────────
create or replace function public.remove_member(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() <> 'owner' then raise exception '가족장만 내보낼 수 있어요'; end if;
  delete from public.members
  where user_id = p_user and family_id = public.my_family() and role = 'member' and user_id <> auth.uid();
  if not found then raise exception '내보낼 수 없는 사람이에요'; end if;
end $$;

create or replace function public.create_invite(p_new_family boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare f uuid := public.my_family(); c text := replace(gen_random_uuid()::text, '-', '');
begin
  if f is null then raise exception '아직 가족에 들어가 있지 않아요'; end if;
  if p_new_family then
    if not (public.is_admin() or (select open_signup from public.app_settings where id = 1)) then
      raise exception '새 가족 초대는 앱 주인만 만들 수 있어요';
    end if;
    insert into public.invites (code, family_id, created_by) values (c, null, auth.uid());
  else
    if public.my_role() <> 'owner' then raise exception '가족장만 초대할 수 있어요'; end if;
    insert into public.invites (code, family_id, created_by) values (c, f, auth.uid());
  end if;
  return c;
end $$;

create or replace function public.team_invite(p_lands int default 0) returns json
language plpgsql security definer set search_path = public as $$
declare f uuid := public.my_family(); i public.invites;
begin
  if public.my_role() <> 'owner' then raise exception '가족장만 초대할 수 있어요'; end if;
  perform 1 from public.families where id = f for update; -- 두 번 눌러도 링크는 하나
  select * into i from public.invites
  where family_id = f and max_uses > 1 and uses < max_uses and expires_at > now() + interval '1 day'
  order by expires_at desc limit 1;
  if not found then
    insert into public.invites (code, family_id, created_by, max_uses)
    values (replace(gen_random_uuid()::text, '-', ''), f, auth.uid(), 10) returning * into i;
  end if;
  update public.invites set lands = greatest(0, coalesce(p_lands, 0)) where code = i.code;
  return json_build_object('code', i.code, 'uses', i.uses, 'max', i.max_uses, 'expires', i.expires_at);
end $$;

create or replace function public.close_invites() returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() <> 'owner' then raise exception '가족장만 할 수 있어요'; end if;
  update public.invites set expires_at = now() where family_id = public.my_family() and expires_at > now();
end $$;

create or replace function public.set_team_name(p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare n text := btrim(coalesce(p_name, ''));
begin
  if public.my_role() <> 'owner' then raise exception '가족장만 바꿀 수 있어요'; end if;
  if length(n) > 12 then raise exception '팀 이름은 12자까지 쓸 수 있어요'; end if;
  update public.families set name = n where id = public.my_family();
end $$;

-- 초대 화면. mine: 로그인한 내가 이미 들어가 있는 팀인지
create or replace function public.invite_info(p_code text) returns json
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when i.family_id is null then json_build_object('ok', true, 'new', true)
      else json_build_object('ok', true, 'new', false, 'team', f.name, 'by', coalesce(m.display_name, ''), 'lands', i.lands,
        'mine', exists (select 1 from public.members x where x.user_id = auth.uid() and x.family_id = i.family_id)) end
    from public.invites i
    left join public.families f on f.id = i.family_id
    left join public.members m on m.user_id = i.created_by and m.family_id = i.family_id
    where i.code = p_code and i.uses < i.max_uses and i.expires_at > now()
  ), json_build_object('ok', false));
$$;

-- ───────── 권한 ─────────
revoke execute on function public.my_role(), public.live_mine(uuid), public.my_teams(jsonb), public.join_family(uuid, text),
  public.new_team(text), public.leave_team() from public, anon, authenticated;
grant execute on function public.my_role(), public.live_mine(uuid), public.my_teams(jsonb), public.new_team(text), public.leave_team() to authenticated;
notify pgrst, 'reload schema';
