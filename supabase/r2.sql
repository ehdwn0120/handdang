-- 사진 저장소 R2 이전용 (family.sql 다음에 한 번 실행)
-- 용량은 파일 위치와 상관없이 기록의 사진 크기(media.bytes)로 셈. 썸네일 몫으로 15%를 더함.

-- 우리 가족 사진 용량
create or replace function public.photo_usage() returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce(round(sum(bytes) * 1.15), 0)::bigint from public.media
  where kind = 'photo' and deleted_at is null and family_id = public.my_family();
$$;

-- 앱 주인만: 모든 가족 합계 (R2 무료 10GB 확인용)
create or replace function public.photo_usage_all() returns bigint
language sql stable security definer set search_path = public as $$
  select case when public.is_admin()
    then (select coalesce(round(sum(bytes) * 1.15), 0)::bigint from public.media where kind = 'photo' and deleted_at is null) end;
$$;

-- 앱 주인만: Supabase Storage에 남은 파일 합계 (무료 1GB 확인용, 옮긴 뒤 비우면 0)
create or replace function public.supabase_photo_bytes() returns bigint
language sql stable security definer set search_path = public, storage as $$
  select case when public.is_admin()
    then coalesce((select sum((metadata->>'size')::bigint) from storage.objects where bucket_id = 'photos'), 0) end;
$$;

-- 앱 주인만: 아직 R2로 안 옮긴 사진 수
create or replace function public.photos_left() returns bigint
language sql stable security definer set search_path = public as $$
  select case when public.is_admin()
    then (select count(*) from public.media where kind = 'photo' and deleted_at is null and family_id is not null
          and (storage_path is null or storage_path not like 'r2:%')) end;
$$;

revoke all on function public.photo_usage(), public.photo_usage_all(), public.supabase_photo_bytes(), public.photos_left() from public, anon;
grant execute on function public.photo_usage(), public.photo_usage_all(), public.supabase_photo_bytes(), public.photos_left() to authenticated;

notify pgrst, 'reload schema';
