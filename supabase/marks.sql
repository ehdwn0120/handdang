-- 가족 발도장 · 한 줄 댓글 · 함께 담은 곳 (rooms.sql 다음에 실행. 여러 번 실행해도 괜찮음)
-- 다른 기록 표와 똑같이: 우리 가족 것만 보이고, 나중에 고친 쪽이 남음
create table if not exists public.marks (
  id uuid primary key,
  family_id uuid not null default public.my_family() references public.families on delete cascade,
  kind text not null check (kind in ('paw', 'say', 'wish')),
  target text not null default '' check (length(target) <= 60),
  body text not null default '' check (length(body) <= 300),
  data jsonb check (data is null or length(data::text) <= 6000),
  author text not null default '',
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  created_by uuid default auth.uid() references auth.users on delete set null,
  synced_at timestamptz not null default now()
);
create index if not exists marks_family on public.marks (family_id);
create index if not exists marks_synced on public.marks (synced_at);

alter table public.marks enable row level security;
drop trigger if exists keep_newest on public.marks;
create trigger keep_newest before insert or update on public.marks for each row execute function public.keep_newest();
drop policy if exists "family all" on public.marks;
create policy "family all" on public.marks for all using (family_id = public.my_family()) with check (family_id = public.my_family());
drop policy if exists "live read" on public.marks;
create policy "live read" on public.marks for select using (public.live_mine(family_id));

-- 이름을 바꾸면 남긴 발도장과 댓글의 이름도 바뀜
create or replace function public.rename_marks() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.marks set author = new.display_name, updated_at = greatest(updated_at + 1, (extract(epoch from clock_timestamp()) * 1000)::bigint)
  where family_id = new.family_id and created_by = new.user_id;
  return null;
end $$;
revoke execute on function public.rename_marks() from public, anon, authenticated;
drop trigger if exists rename_marks on public.members;
create trigger rename_marks after update of display_name on public.members
  for each row when (new.display_name is distinct from old.display_name) execute function public.rename_marks();

revoke all on public.marks from anon;
grant select, insert, update, delete on public.marks to authenticated;
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'marks') then
    alter publication supabase_realtime add table public.marks;
  end if;
end $$;
notify pgrst, 'reload schema';
