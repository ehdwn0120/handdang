-- 가족판: 한 프로젝트 안에서 가족마다 완전히 나눠 쓰기 (schema.sql 다음에 실행)
-- Supabase 대시보드 → SQL Editor 에 통째로 붙여 넣고 Run. 여러 번 실행해도 안전함.
--  · 지금 있는 기록·사진·계정은 전부 첫 가족으로 들어가고, 지금 계정들은 그 가족의 가족장이 됨
--  · 맨 아래 "앱 주인" 한 줄에 내 이메일을 넣어 실행 (새 가족 초대는 앱 주인만)

-- ───────── 가족 · 구성원 ─────────
create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  created_at timestamptz not null default now()
);
alter table public.families enable row level security;

alter table public.members add column if not exists family_id uuid references public.families on delete cascade;
alter table public.members add column if not exists role text not null default 'member';
alter table public.members drop constraint if exists members_role_check;
alter table public.members add constraint members_role_check check (role in ('owner', 'member'));

create table if not exists public.app_admins (user_id uuid primary key references auth.users on delete cascade);
alter table public.app_admins enable row level security;
-- 나중에 스토어에 낼 때 true로 바꾸면: 초대 없이도 누구나 자기 가족을 만들 수 있음
create table if not exists public.app_settings (id int primary key default 1 check (id = 1), open_signup boolean not null default false);
alter table public.app_settings enable row level security;
insert into public.app_settings (id) values (1) on conflict do nothing;

-- 지금 계정들 → 첫 가족 (가족장)
do $$
declare f uuid;
begin
  if exists (select 1 from public.members where family_id is null) then
    select id into f from public.families order by created_at limit 1;
    if f is null then insert into public.families (name) values ('') returning id into f; end if;
    update public.members set family_id = f, role = 'owner' where family_id is null;
  end if;
end $$;

create or replace function public.my_family() returns uuid
language sql stable security definer set search_path = public as $$
  select family_id from public.members where user_id = auth.uid();
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_family() is not null;
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_admins where user_id = auth.uid());
$$;

drop policy if exists "members read" on public.members;
create policy "members read" on public.members for select using (family_id = public.my_family());
drop policy if exists "family read" on public.families;
create policy "family read" on public.families for select using (id = public.my_family());

-- ───────── 기록에 가족 칸 ─────────
do $$
declare t text; f uuid;
begin
  select id into f from public.families order by created_at limit 1;
  foreach t in array array['trips', 'places', 'media'] loop
    execute format('alter table public.%I add column if not exists family_id uuid references public.families on delete cascade', t);
    execute format('update public.%I set family_id = %L where family_id is null', t, f);
    -- 앱은 가족을 보내지 않음: 서버가 "내 가족"으로 채움
    execute format('alter table public.%I alter column family_id set default public.my_family()', t);
    execute format('alter table public.%I alter column family_id set not null', t);
    execute format('create index if not exists %I on public.%I (family_id)', t || '_family', t);
    execute format('drop policy if exists "members all" on public.%I', t);
    execute format('drop policy if exists "family all" on public.%I', t);
    execute format('create policy "family all" on public.%I for all using (family_id = public.my_family()) with check (family_id = public.my_family())', t);
  end loop;
end $$;

-- 고칠 때 가족·작성자는 바뀌지 않게 (나중에 고친 쪽이 이기는 규칙은 그대로)
create or replace function public.keep_newest() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return old;
  end if;
  new.synced_at := clock_timestamp();
  if tg_op = 'UPDATE' then new.created_by := old.created_by; new.family_id := old.family_id; end if;
  return new;
end $$;

-- ───────── 사진: 내 가족 것만 ─────────
-- 새 사진은 "가족ID/사진ID.webp", 옛 사진은 "사진ID.jpg"(맨 위) — 옛 사진은 사진 기록의 가족으로 판단
create or replace function public.photo_in_my_family(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when position('/' in p_name) > 0 then split_part(p_name, '/', 1) = public.my_family()::text
    else exists (select 1 from public.media m
                 where m.family_id = public.my_family() and m.id::text = split_part(split_part(p_name, '.', 1), '_', 1))
  end;
$$;

drop policy if exists "photos members read" on storage.objects;
drop policy if exists "photos members write" on storage.objects;
drop policy if exists "photos members update" on storage.objects;
drop policy if exists "photos members delete" on storage.objects;
drop policy if exists "photos family read" on storage.objects;
drop policy if exists "photos family write" on storage.objects;
drop policy if exists "photos family update" on storage.objects;
drop policy if exists "photos family delete" on storage.objects;
create policy "photos family read" on storage.objects for select using (bucket_id = 'photos' and public.photo_in_my_family(name));
-- 새로 올리는 사진은 내 가족 폴더에만
create policy "photos family write" on storage.objects for insert with check (bucket_id = 'photos' and split_part(name, '/', 1) = public.my_family()::text);
create policy "photos family update" on storage.objects for update using (bucket_id = 'photos' and public.photo_in_my_family(name));
create policy "photos family delete" on storage.objects for delete using (bucket_id = 'photos' and public.photo_in_my_family(name));

-- 우리 가족 사진 용량
create or replace function public.photo_usage() returns bigint
language sql stable security definer set search_path = public, storage as $$
  select coalesce(sum((o.metadata->>'size')::bigint), 0) from storage.objects o
  where o.bucket_id = 'photos' and public.my_family() is not null and public.photo_in_my_family(o.name);
$$;
-- 앱 주인만: 모든 가족 합계 (무료 1GB 확인용)
create or replace function public.photo_usage_all() returns bigint
language sql stable security definer set search_path = public, storage as $$
  select case when public.is_admin()
    then coalesce((select sum((metadata->>'size')::bigint) from storage.objects where bucket_id = 'photos'), 0) end;
$$;

-- ───────── 내 정보 · 이름 ─────────
create or replace function public.my_info() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'family_id', m.family_id, 'role', m.role, 'name', coalesce(m.display_name, ''),
    'admin', public.is_admin(), 'open_signup', (select open_signup from public.app_settings where id = 1))
  from (select 1) x left join public.members m on m.user_id = auth.uid();
$$;

-- 내 이름 정하기. p_old(이 휴대폰에서 쓰던 이름, 예: '남편')로 쓴 우리 가족 기록의 작성자도 함께 바꿈
create or replace function public.set_my_name(p_name text, p_old text default null) returns void
language plpgsql security definer set search_path = public as $$
declare f uuid := public.my_family(); n text := btrim(coalesce(p_name, ''));
begin
  if f is null then raise exception '아직 가족에 들어가 있지 않아요'; end if;
  if length(n) < 1 or length(n) > 20 then raise exception '이름은 1~20자로 써 주세요'; end if;
  update public.members set display_name = n where user_id = auth.uid();
  if coalesce(btrim(p_old), '') <> '' and btrim(p_old) <> n then
    -- updated_at을 올려야 다른 휴대폰도 바뀐 이름을 받아 감
    update public.trips set author = n, updated_at = (extract(epoch from clock_timestamp()) * 1000)::bigint
    where family_id = f and author = btrim(p_old);
  end if;
end $$;

-- ───────── 초대 ─────────
create table if not exists public.invites (
  code text primary key,
  family_id uuid references public.families on delete cascade, -- 비어 있으면 "새 가족" 초대
  created_by uuid references auth.users on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days',
  used_by uuid references auth.users on delete set null,
  used_at timestamptz
);
alter table public.invites enable row level security; -- 정책 없음: 아래 함수로만 다룸

-- 초대 링크 만들기: 같은 가족은 가족장, 새 가족은 앱 주인 (open_signup이면 누구나)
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
    if (select role from public.members where user_id = auth.uid()) <> 'owner' then
      raise exception '가족장만 초대할 수 있어요';
    end if;
    insert into public.invites (code, family_id, created_by) values (c, f, auth.uid());
  end if;
  return c;
end $$;

-- 초대 받기 (7일 안, 한 번만). 새 가족 초대면 가족을 만들고 가족장이 됨
create or replace function public.accept_invite(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare i public.invites; f uuid; r text;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  if public.my_family() is not null then raise exception '이미 가족에 들어가 있어요'; end if;
  select * into i from public.invites where code = p_code and used_by is null and expires_at > now() for update;
  if not found then raise exception '초대 링크가 없거나 이미 쓰였거나 7일이 지났어요'; end if;
  if i.family_id is null then
    insert into public.families (name) values ('') returning id into f; r := 'owner';
  else
    f := i.family_id; r := 'member';
  end if;
  insert into public.members (user_id, family_id, role) values (auth.uid(), f, r)
  on conflict (user_id) do update set family_id = excluded.family_id, role = excluded.role;
  update public.invites set used_by = auth.uid(), used_at = now() where code = p_code;
  return f;
end $$;

-- open_signup일 때만: 초대 없이 내 가족 만들기 (스토어용, 지금은 꺼져 있음)
create or replace function public.start_family() returns uuid
language plpgsql security definer set search_path = public as $$
declare f uuid;
begin
  if auth.uid() is null then raise exception '로그인이 필요해요'; end if;
  if not (select open_signup from public.app_settings where id = 1) then raise exception '지금은 초대받은 분만 쓸 수 있어요'; end if;
  if public.my_family() is not null then raise exception '이미 가족에 들어가 있어요'; end if;
  insert into public.families (name) values ('') returning id into f;
  insert into public.members (user_id, family_id, role) values (auth.uid(), f, 'owner')
  on conflict (user_id) do update set family_id = excluded.family_id, role = excluded.role;
  return f;
end $$;

-- ───────── 권한 ─────────
revoke all on public.families, public.app_admins, public.app_settings, public.invites from anon, authenticated;
grant select on public.families to authenticated;
revoke execute on function public.my_family(), public.is_member(), public.is_admin(), public.photo_in_my_family(text),
  public.photo_usage(), public.photo_usage_all(), public.my_info(), public.set_my_name(text, text),
  public.create_invite(boolean), public.accept_invite(text), public.start_family() from anon, public;
grant execute on function public.my_family(), public.is_member(), public.is_admin(), public.photo_in_my_family(text),
  public.photo_usage(), public.photo_usage_all(), public.my_info(), public.set_my_name(text, text),
  public.create_invite(boolean), public.accept_invite(text), public.start_family() to authenticated;

-- ───────── 앱 주인 (이메일을 내 것으로 바꿔서 실행) ─────────
-- insert into public.app_admins (user_id) select id from auth.users where email = '내이메일@gmail.com' on conflict do nothing;
