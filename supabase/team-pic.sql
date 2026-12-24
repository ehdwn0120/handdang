-- 팀 사진: 설정 맨 위와 팀 고르는 화면에 나오는 사진 (rooms.sql 다음에 실행)
-- Supabase 대시보드 → SQL Editor 에 통째로 붙여 넣고 Run. 여러 번 실행해도 안전함. 기록·사진은 건드리지 않음
--  · rooms.sql 을 다시 실행했으면 이 파일도 다시 실행

-- '' = 처음 그림, 'pose/hike' = 앱에 있는 그림, 'data:image/…' = 앱에서 작게 줄인 내 사진
alter table public.families add column if not exists pic text not null default '';

create or replace function public.set_team_pic(p_pic text) returns void
language plpgsql security definer set search_path = public as $$
declare f uuid := public.my_family(); p text := coalesce(p_pic, '');
begin
  if f is null then raise exception '아직 가족에 들어가 있지 않아요'; end if;
  if length(p) > 80000 then raise exception '사진이 너무 커요'; end if;
  if p !~ '^([a-z/-]{0,20}|data:image/(webp|jpeg);base64,[A-Za-z0-9+/]+=*)$' then raise exception '쓸 수 없는 사진이에요'; end if;
  update public.families set pic = p where id = f;
end $$;

-- 팀 목록에 사진(pic)만 더함. 나머지는 rooms.sql 과 같음
create or replace function public.my_teams(p_since jsonb default '{}') returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
    'id', m.family_id, 'team', f.name, 'pic', f.pic, 'name', coalesce(m.display_name, ''),
    'by', coalesce((select o.display_name from public.members o where o.family_id = m.family_id and o.role = 'owner' and coalesce(o.display_name, '') <> '' order by o.created_at limit 1), ''),
    'members', (select count(*) from public.members x where x.family_id = m.family_id),
    'trips', (select count(*) from public.trips t where t.family_id = m.family_id and t.deleted_at is null and t.status = 'confirmed'),
    'news', case when p_since ? m.family_id::text then
      (select count(*) from public.trips t where t.family_id = m.family_id and t.deleted_at is null and t.created_by is distinct from auth.uid()
        and t.created_at > extract(epoch from (p_since ->> m.family_id::text)::timestamptz) * 1000) else 0 end
  ) order by m.created_at, m.family_id), '[]'::json)
  from public.members m join public.families f on f.id = m.family_id where m.user_id = auth.uid();
$$;

revoke execute on function public.set_team_pic(text), public.my_teams(jsonb) from public, anon;
grant execute on function public.set_team_pic(text), public.my_teams(jsonb) to authenticated;
notify pgrst, 'reload schema';
