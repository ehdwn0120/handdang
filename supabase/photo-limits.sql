-- 사진 용량 한도 · 지운 사진 정리용 (r2.sql 다음에 한 번 실행, 여러 번 실행해도 안전)
-- 용량 = 기록의 사진 크기(media.bytes) + 썸네일 몫 15%. 서버에 올라간 사진(r2:)만 셈.

-- 우리 가족: 지금 있는 사진
create or replace function public.photo_usage() returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce(round(sum(bytes) * 1.15), 0)::bigint from public.media
  where kind = 'photo' and deleted_at is null and storage_path like 'r2:%' and family_id = public.my_family();
$$;

-- 앱 주인만: 모든 가족 합계 (지웠지만 아직 30일이 안 지나 남아 있는 파일까지)
create or replace function public.photo_usage_all() returns bigint
language sql stable security definer set search_path = public as $$
  select case when public.is_admin()
    then (select coalesce(round(sum(bytes) * 1.15), 0)::bigint from public.media where kind = 'photo' and storage_path like 'r2:%') end;
$$;

-- 서버 함수 photo만 부름: 올리기 전에 한도 확인
create or replace function public.photo_bytes(p_fam uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'mine', coalesce(round(sum(bytes) filter (where family_id = p_fam and deleted_at is null) * 1.15), 0),
    'all', coalesce(round(sum(bytes) * 1.15), 0))
  from public.media where kind = 'photo' and storage_path like 'r2:%';
$$;
revoke all on function public.photo_bytes(uuid) from public, anon, authenticated;
grant execute on function public.photo_bytes(uuid) to service_role;

notify pgrst, 'reload schema';
