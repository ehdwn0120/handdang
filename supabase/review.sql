-- 스토어 심사용 예시 가족방 (rooms.sql 다음에, 한 번만). 실제 가족 기록과 완전히 따로임
-- 1) Supabase → Authentication → Users → Add user 로 심사용 계정을 먼저 만들기 (Auto Confirm User 켜기)
-- 2) 아래 '심사용-이메일' 을 그 주소로 바꾸고 SQL Editor 에서 Run
do $$
declare
  mail text := '심사용-이메일';
  u uuid; f uuid; t uuid; r record; p text; ms bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  select id into u from auth.users where lower(email) = lower(btrim(mail));
  if u is null then raise exception '이 이메일의 계정이 없어요. 먼저 Authentication → Users 에서 만들어 주세요: %', mail; end if;
  if exists (select 1 from public.members where user_id = u) then raise exception '이미 팀에 들어가 있는 계정이에요. 아무것도 바꾸지 않았어요'; end if;
  if exists (select 1 from public.app_admins where user_id = u) then raise exception '앱 주인 계정은 쓸 수 없어요'; end if;
  insert into public.families (name) values ('예시 가족') returning id into f;
  insert into public.members (user_id, family_id, role, display_name) values (u, f, 'owner', '냥이');
  for r in select * from (values
    ('서울 궁궐 나들이', 420, 'KR-11110:종로구', '돌담길을 따라 천천히 걸었어요.'),
    ('제주 한 바퀴', 360, 'KR-50110:제주시,KR-50130:서귀포시', '바람은 셌지만 바다는 최고였어요.'),
    ('오사카 벚꽃', 300, 'JP-27:오사카부', '타코야키를 세 번이나 먹었어요.'),
    ('전주 한옥마을', 240, 'KR-52111:전주시완산구', '비빔밥 먹고 한옥 골목 산책.'),
    ('경주 벚꽃 여행', 180, 'KR-47130:경주시', '첨성대 옆 꽃밭이 예뻤어요.'),
    ('부산 해운대', 120, 'KR-26350:해운대구', '모래사장에서 해가 질 때까지 놀았어요.'),
    ('속초 설악산', 60, 'KR-51210:속초시', '케이블카를 타고 올라갔어요.'),
    ('강릉 겨울 바다', 14, 'KR-51150:강릉시', '파도 보면서 커피 한 잔.')
  ) v(title, ago, spots, memo) loop
    insert into public.trips (id, family_id, title, start_date, memo, author, created_at, updated_at, created_by)
      values (gen_random_uuid(), f, r.title, current_date - r.ago, r.memo, '냥이', ms - r.ago * 86400000::bigint, ms, u) returning id into t;
    foreach p in array string_to_array(r.spots, ',') loop
      insert into public.places (id, family_id, trip_id, region_code, region_path, name, visited_on, updated_at, created_by)
        values (gen_random_uuid(), f, t, split_part(p, ':', 1),
          case when p like 'KR-%' then array['KR', left(p, 5), split_part(p, ':', 1)] else array[left(p, 2), split_part(p, ':', 1)] end,
          split_part(p, ':', 2), current_date - r.ago, ms, u);
    end loop;
  end loop;
end $$;
