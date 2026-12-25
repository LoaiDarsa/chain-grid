-- Dec 25: accounts, progress that follows the player, and a corrected leaderboard. Safe to run again. Nothing is deleted.
--  * Names are unique (ignoring case, spaces, _ and -), so nobody can pose as another player.
--  * profiles.hidden keeps test players off the boards without deleting them.
--  * progress holds records, Dailies and the chosen tile set, for playing on more than one device.
--  * game_stats holds anonymous numbers about finished games (no player, no device, no address).
--  * daily_board() replaces daily_leaderboard(): hidden players are left out, it says how many people played, and it
--    marks last week's top three.

alter table public.profiles add column if not exists name_key text;
alter table public.profiles add column if not exists hidden boolean not null default false;
alter table public.profiles add column if not exists progress jsonb;
update public.profiles set name_key = lower(regexp_replace(nickname, '[\s_-]', '', 'g')) where name_key is null;
alter table public.profiles alter column name_key set not null;
create unique index if not exists profiles_name_key on public.profiles (name_key);

create table if not exists public.game_stats (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  mode text not null check (mode in ('daily', 'free')),
  rules int not null,
  score int not null,
  swipes int not null,
  top int not null,
  drops int not null,
  seconds int not null,
  game_no int not null,   -- the player's 1st, 2nd, 3rd ... finished game on that device
  days_since int not null -- days since the device's first game (0 = same day): do people come back?
);
alter table public.game_stats enable row level security;
revoke all on public.game_stats from anon, authenticated;

create or replace function public.daily_board(board text, p_day int, p_limit int default 50)
returns table (rank bigint, nickname text, score bigint, stars bigint, played bigint, is_me boolean, crown int, players bigint)
language sql
stable
security definer
set search_path = public
as $$
  with wk as (
    select p_day - (extract(isodow from date '2026-12-01' + (p_day - 1))::int - 1) as monday
  ),
  bounds as (
    select case board when 'daily' then p_day when 'week' then wk.monday else 1 end as first_day,
           case board when 'daily' then p_day when 'week' then wk.monday + 6 else p_day + 1 end as last_day
    from wk
  ),
  totals as (
    select r.user_id, sum(r.score)::bigint as score, sum(coalesce(r.stars, 0))::bigint as stars, count(*) as played, max(r.created_at) as last_at
    from runs r join profiles p on p.id = r.user_id and not p.hidden, bounds b
    where r.mode = 'daily' and r.day between b.first_day and b.last_day
    group by r.user_id
  ),
  -- equal scores: whoever got there first is ahead
  ranked as (
    select row_number() over (order by t.score desc, t.last_at, t.user_id) as rank, count(*) over () as players, t.* from totals t
  ),
  last_week as (
    select r.user_id, row_number() over (order by sum(r.score) desc, max(r.created_at), r.user_id)::int as place
    from runs r join profiles p on p.id = r.user_id and not p.hidden, wk
    where r.mode = 'daily' and r.day between wk.monday - 7 and wk.monday - 1
    group by r.user_id
  )
  select k.rank, p.nickname, k.score, k.stars, k.played, coalesce(k.user_id = auth.uid(), false) as is_me,
         case when w.place <= 3 then w.place end as crown, k.players
  from ranked k
  join profiles p on p.id = k.user_id
  left join last_week w on w.user_id = k.user_id
  where k.rank <= least(greatest(p_limit, 1), 100) or k.user_id = auth.uid()
  order by k.rank
$$;
revoke all on function public.daily_board(text, int, int) from public;
grant execute on function public.daily_board(text, int, int) to anon, authenticated;

-- The first leaderboard function has not been used since Dec 17: nobody needs to call it.
revoke execute on function public.leaderboard(text, int, int) from public, anon, authenticated;

-- Pages opened before today still ask for daily_leaderboard(): give them the corrected board too.
create or replace function public.daily_leaderboard(board text, p_day int, p_limit int default 50)
returns table (rank bigint, nickname text, score bigint, stars bigint, played bigint, is_me boolean)
language sql
stable
security definer
set search_path = public
as $$ select b.rank, b.nickname, b.score, b.stars, b.played, b.is_me from daily_board(board, p_day, p_limit) b $$;
