-- 가족장이 구성원 내보내기 (한 번 실행, 여러 번 실행해도 안전)
-- 같은 가족의 '구성원'만 내보낼 수 있음 (다른 가족장·나 자신은 안 됨). 그 사람이 쓴 기록은 가족에 남음.
create or replace function public.remove_member(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce((select role from public.members where user_id = auth.uid()), '') <> 'owner' then
    raise exception '가족장만 내보낼 수 있어요';
  end if;
  delete from public.members
  where user_id = p_user and family_id = public.my_family() and role = 'member' and user_id <> auth.uid();
  if not found then raise exception '내보낼 수 없는 사람이에요'; end if;
end $$;
revoke all on function public.remove_member(uuid) from public, anon;
grant execute on function public.remove_member(uuid) to authenticated;
notify pgrst, 'reload schema';
