-- '작년 오늘' 알림: 날마다 오전 10시 7분(한국)에, 켠 사람에게만 하루 한 번 (보내는 일은 서버 함수 push)
-- backup.sql, push.sql 다음에 실행. 여러 번 실행해도 괜찮음. 끄기: select cron.unschedule('handdang-memory');
create table if not exists public.push_memory (
  user_id uuid primary key references auth.users on delete cascade, -- 켠 사람만 있음
  sent_on date                                                      -- 마지막으로 보낸 날
);
alter table public.push_memory enable row level security; -- 정책이 없으니 앱에서는 못 봄
revoke all on public.push_memory from public, anon, authenticated;
grant select, insert, update, delete on public.push_memory to service_role;

-- 오늘 보낼 것을 고르면서 "보냄"으로 적음 (동시에 두 번 불려도 한 번만). 여러 해 전 오늘 떠난, 사진이 있는 여행 하나. 사진이 많은 것부터
create or replace function public.take_memories(p_day date default (now() at time zone 'Asia/Seoul')::date)
returns table (user_id uuid, trip_id uuid, family_id uuid, years int, photos int, places text[])
language sql security definer set search_path = public as $$
  with best as (
    select distinct on (w.user_id) w.user_id, t.id, t.family_id,
      (extract(year from p_day) - extract(year from t.start_date))::int as years, x.n
    from public.push_memory w
    join public.members m on m.user_id = w.user_id
    join public.trips t on t.family_id = m.family_id and t.deleted_at is null and t.status = 'confirmed'
      and t.start_date < p_day and to_char(t.start_date, 'MMDD') = to_char(p_day, 'MMDD')
    cross join lateral (select count(*)::int as n from public.media p where p.trip_id = t.id and p.family_id = t.family_id
      and p.kind = 'photo' and p.deleted_at is null and p.storage_path is not null) x
    where x.n > 0 and w.sent_on is distinct from p_day
      and exists (select 1 from public.push_devices d where d.user_id = w.user_id)
      and not exists (select 1 from public.push_off o where o.user_id = w.user_id and o.family_id = t.family_id)
    order by w.user_id, x.n desc, t.start_date desc
  ), mark as (
    update public.push_memory w set sent_on = p_day from best b where w.user_id = b.user_id and w.sent_on is distinct from p_day returning w.user_id
  )
  select b.user_id, b.id, b.family_id, b.years, b.n,
    array(select distinct c.name from public.places c where c.trip_id = b.id and c.family_id = b.family_id and c.deleted_at is null and c.poi is null and c.name <> '' order by c.name)
  from best b join mark k on k.user_id = b.user_id;
$$;

create or replace function public.run_memory() returns void
language sql security definer set search_path = public as $$
  select net.http_post(
    url := 'https://jtqezkvtlxcalizlalbk.supabase.co/functions/v1/push',
    headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', 'sb_publishable_dMNKkWgDnw7aFdkwM-Dk9w_FFoO2RVL', 'x-backup', (select key from public.backup_state)),
    body := '{"op":"memories"}'::jsonb,
    timeout_milliseconds := 120000);
$$;
revoke execute on function public.take_memories(date), public.run_memory() from public, anon, authenticated;
grant execute on function public.take_memories(date) to service_role;

select cron.schedule('handdang-memory', '7 1 * * *', 'select public.run_memory()');
notify pgrst, 'reload schema';
