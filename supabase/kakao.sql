-- 카카오에서 연결을 끊은 사람의 카카오 정보 지우기 (한 번만 Run. 여러 번 해도 괜찮음)
-- 회원번호·닉네임·프로필 사진 주소는 지우고, 로그인 이메일과 팀·기록은 남김. 같은 이메일로 다시 들어올 수 있음
create or replace function public.kakao_unlinked(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare u uuid;
begin
  delete from auth.identities where provider = 'kakao' and provider_id = p_id returning user_id into u;
  if u is null then return; end if;
  update auth.users set
    raw_user_meta_data = coalesce(raw_user_meta_data, '{}') - array['iss', 'sub', 'provider_id', 'name', 'full_name', 'user_name', 'preferred_username', 'avatar_url', 'picture'],
    raw_app_meta_data = coalesce(raw_app_meta_data, '{}') || '{"provider": "email", "providers": ["email"]}'
  where id = u;
end $$;
-- 서버 기능(kakao)만 부를 수 있음
revoke all on function public.kakao_unlinked(text) from public, anon, authenticated;
grant execute on function public.kakao_unlinked(text) to service_role;
