-- 팀장 넘기기: 지금 보는 팀의 팀장만, 같은 팀 팀원에게. 넘긴 사람은 팀원이 됨
-- 돌려주는 값은 알림 표: 서버 함수 push 가 새 팀장에게 한 번 알리고 지움 (push.sql 다음에 실행. 여러 번 실행해도 괜찮음)
alter table public.push_log add column if not exists boss uuid; -- 새 팀장 (여행 기록 알림이면 비어 있음)
create or replace function public.give_owner(p_user uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare f uuid := public.my_family(); note uuid := gen_random_uuid();
begin
  perform 1 from public.families where id = f for update; -- 두 번 눌러도 하나씩
  if public.my_role() <> 'owner' then raise exception '팀장만 넘길 수 있어요'; end if;
  update public.members set role = 'owner' where user_id = p_user and family_id = f and role = 'member';
  if not found then raise exception '이 팀에 없는 사람이에요'; end if;
  update public.members set role = 'member' where user_id = auth.uid() and family_id = f;
  insert into public.push_log (trip_id, family_id, user_id, boss) values (note, f, auth.uid(), p_user);
  return note;
end $$;
revoke execute on function public.give_owner(uuid) from public, anon;
grant execute on function public.give_owner(uuid) to authenticated;
-- 화면에 나오는 옛말 바꾸기: 가족장 → 팀장
do $$
declare d text;
begin
  for d in select pg_get_functiondef(p.oid) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosrc ~ '가족장|가족에 들어가|가족 전체 지우기' loop
    execute replace(replace(replace(d, '가족장', '팀장'), '가족에 들어가', '팀에 들어가'), '가족 전체 지우기', '이 팀 기록 모두 지우기');
  end loop;
end $$;
notify pgrst, 'reload schema';
