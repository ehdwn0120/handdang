-- 김가네 대동여지도 — Supabase 초기 설정
-- Supabase 대시보드 → SQL Editor 에 통째로 붙여 넣고 Run.
-- 여러 번 실행해도 안전함.
--
-- 허용 이메일은 코드에 넣지 않음:
--   1) Authentication → Users → "Add user" 로 두 사람 계정을 직접 만들고
--   2) 이 파일 맨 아래 "members 등록" 부분을 실행하면 그 계정들만 members 에 들어감.
--   members 에 없는 계정은 로그인이 되더라도 데이터를 한 건도 읽거나 쓸 수 없음 (RLS).

-- ───────── 회원 ─────────
create table if not exists public.members (
  user_id uuid primary key references auth.users on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);
alter table public.members enable row level security;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where user_id = auth.uid());
$$;

drop policy if exists "members read" on public.members;
create policy "members read" on public.members for select using (public.is_member());

-- ───────── 기록 테이블 ─────────
-- updated_at / created_at / deleted_at 은 앱과 같은 밀리초 숫자.
-- synced_at 은 서버가 매긴 시각 — 다른 기기가 "그 뒤로 바뀐 것"을 받아 갈 때 씀.
create table if not exists public.trips (
  id uuid primary key,
  title text not null,
  start_date date,
  end_date date,
  memo text not null default '',
  tags text[] not null default '{}',
  album_url text,
  status text not null default 'confirmed' check (status in ('draft', 'confirmed')),
  source text not null default 'manual',
  author text not null default '',
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  created_by uuid default auth.uid() references auth.users on delete set null,
  synced_at timestamptz not null default now()
);

create table if not exists public.places (
  id uuid primary key,
  trip_id uuid not null,
  region_code text not null,
  region_path text[] not null,
  name text not null default '',
  lat double precision,
  lng double precision,
  visited_on date,
  memo text not null default '',
  poi jsonb,
  updated_at bigint not null,
  deleted_at bigint,
  created_by uuid default auth.uid() references auth.users on delete set null,
  synced_at timestamptz not null default now()
);

create table if not exists public.media (
  id uuid primary key,
  trip_id uuid,
  place_id uuid,
  kind text not null check (kind in ('youtube', 'blog', 'photo')),
  url text not null default '',
  youtube_id text,
  start_seconds int,
  title text not null default '',
  description text not null default '',
  thumbnail_url text,
  sort int not null default 0,
  -- 사진
  storage_path text,
  width int,
  height int,
  bytes int,
  taken_at bigint,
  lat double precision,
  lng double precision,
  updated_at bigint not null,
  deleted_at bigint,
  created_by uuid default auth.uid() references auth.users on delete set null,
  synced_at timestamptz not null default now()
);
-- (trip_id 에 외래키를 걸지 않음: 오프라인에서 만든 기록이 순서 없이 올라와도 거부되지 않게)

create index if not exists trips_synced on public.trips (synced_at);
create index if not exists places_synced on public.places (synced_at);
create index if not exists media_synced on public.media (synced_at);
create index if not exists places_trip on public.places (trip_id);
create index if not exists media_trip on public.media (trip_id);
create index if not exists places_path on public.places using gin (region_path);

-- 나중에 고친 쪽이 이김: 더 오래된 수정이 늦게 도착하면 무시
create or replace function public.keep_newest() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return old;
  end if;
  new.synced_at := clock_timestamp();
  if tg_op = 'UPDATE' then new.created_by := old.created_by; end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['trips', 'places', 'media'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop trigger if exists keep_newest on public.%I', t);
    execute format('create trigger keep_newest before insert or update on public.%I for each row execute function public.keep_newest()', t);
    execute format('drop policy if exists "members all" on public.%I', t);
    execute format('create policy "members all" on public.%I for all using (public.is_member()) with check (public.is_member())', t);
  end loop;
end $$;

-- 두 휴대폰이 서로의 변경을 바로 받도록 실시간 알림 켜기
do $$
declare t text;
begin
  foreach t in array array['trips', 'places', 'media'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ───────── 사진 저장소 (비공개) ─────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 10485760, array['image/jpeg', 'image/webp'])
on conflict (id) do update set public = false;

drop policy if exists "photos members read" on storage.objects;
drop policy if exists "photos members write" on storage.objects;
drop policy if exists "photos members update" on storage.objects;
drop policy if exists "photos members delete" on storage.objects;
create policy "photos members read" on storage.objects for select using (bucket_id = 'photos' and public.is_member());
create policy "photos members write" on storage.objects for insert with check (bucket_id = 'photos' and public.is_member());
create policy "photos members update" on storage.objects for update using (bucket_id = 'photos' and public.is_member());
create policy "photos members delete" on storage.objects for delete using (bucket_id = 'photos' and public.is_member());

-- 저장 용량 표시용 (사진 바이트 합계)
create or replace function public.photo_usage() returns bigint
language sql stable security definer set search_path = public, storage as $$
  select case when public.is_member()
    then coalesce((select sum((metadata->>'size')::bigint) from storage.objects where bucket_id = 'photos'), 0)
    else 0 end;
$$;

-- ───────── API 권한 ─────────
-- 로그인한 계정(authenticated)만 표에 접근. 실제로 무엇을 볼 수 있는지는 위의 RLS가 정함 (members만).
-- 로그인 안 한 접근(anon)은 표 자체를 못 씀.
revoke all on public.members, public.trips, public.places, public.media from anon;
grant select on public.members to authenticated;
grant select, insert, update, delete on public.trips, public.places, public.media to authenticated;
revoke execute on function public.is_member(), public.photo_usage() from anon, public;
grant execute on function public.is_member(), public.photo_usage() to authenticated;

-- ───────── members 등록 ─────────
-- Authentication → Users 에서 두 사람 계정을 만든 "뒤에" 실행.
-- 지금 있는 계정을 모두 members 로 넣음 (그래서 두 계정만 만들어 두는 게 중요).
insert into public.members (user_id)
select id from auth.users
on conflict do nothing;
