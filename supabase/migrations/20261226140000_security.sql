-- Dec 26, security check. Safe to run again. Nothing is deleted.
--  * take_turn() counts requests, so nobody can flood the server function or fill the database.
--  * Name keys now ignore look-alike letters (see nameKey in src/engine/accounts.ts).
--  * Nothing made in this schema from now on is open to visitors unless a migration says so.

create unlogged table if not exists public.turns (
  key text primary key,
  used int not null,
  ends timestamptz not null
);
create index if not exists turns_ends on public.turns (ends);
alter table public.turns enable row level security;
revoke all on public.turns from public, anon, authenticated;

-- Counts one more use of a key. True while it was used at most p_max times since its window of p_seconds began.
create or replace function public.take_turn(p_key text, p_max int, p_seconds int)
returns boolean
language plpgsql
set search_path = public, pg_temp
as $$
declare n int;
begin
  delete from turns where key in (select t.key from turns t where t.ends < now() and t.key <> p_key order by t.ends limit 50 for update skip locked);
  insert into turns as t (key, used, ends) values (left(p_key, 100), 1, now() + make_interval(secs => p_seconds))
  on conflict (key) do update set
    used = case when t.ends < now() then 1 else least(t.used + 1, 1000000000) end,
    ends = case when t.ends < now() then excluded.ends else t.ends end
  returning used into n;
  return n <= p_max;
end
$$;
revoke all on function public.take_turn(text, int, int) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update, delete on public.turns to service_role;
    grant execute on function public.take_turn(text, int, int) to service_role;
  end if;
end $$;

update public.profiles set name_key = translate(name_key, 'l10', 'iio') where name_key ~ '[l10]';

-- Visitors never needed these.
revoke all on all sequences in schema public from public, anon, authenticated;
revoke execute on function public.daily_leaderboard(text, int, int) from public, anon, authenticated; -- replaced by daily_board() on Dec 25
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

-- The leaderboard runs with the owner's rights (it has to: visitors can't read the tables). Temporary tables of whoever
-- calls it must never be used in place of the real ones.
alter function public.daily_board(text, int, int) set search_path = public, pg_temp;
alter function public.daily_leaderboard(text, int, int) set search_path = public, pg_temp;
alter function public.leaderboard(text, int, int) set search_path = public, pg_temp;
