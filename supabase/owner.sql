-- 팀장 넘기기: 지금 보는 팀의 팀장만, 같은 팀 팀원에게. 넘긴 사람은 팀원이 됨. 여러 번 실행해도 괜찮음
create or replace function public.give_owner(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare f uuid := public.my_family();
begin
  perform 1 from public.families where id = f for update; -- 두 번 눌러도 하나씩
  if public.my_role() <> 'owner' then raise exception '팀장만 넘길 수 있어요'; end if;
  update public.members set role = 'owner' where user_id = p_user and family_id = f and role = 'member';
  if not found then raise exception '이 팀에 없는 사람이에요'; end if;
  update public.members set role = 'member' where user_id = auth.uid() and family_id = f;
end $$;
revoke execute on function public.give_owner(uuid) from public, anon;
grant execute on function public.give_owner(uuid) to authenticated;
notify pgrst, 'reload schema';
