-- Chain Grid leaderboards (Dec 17). Every statement is safe to run again (it may be applied more than once).
-- Players never write these tables directly: the "game" function replays each run's swipes and stores the result.
-- They read only through leaderboard(), which shows nicknames and scores, never swipes (a Daily's swipes are spoilers).

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null check (char_length(nickname) between 3 and 16),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  mode text not null check (mode in ('daily', 'free')),
  day int,
  seed bigint,
  week text,
  swipes text not null,
  score int not null,
  top int not null,
  best_chain int not null,
  swipe_count int not null,
  stars int,
  created_at timestamptz not null default now(),
  check ((mode = 'daily' and day is not null) or (mode = 'free' and seed is not null and week is not null))
);

create unique index if not exists runs_daily_once on public.runs (user_id, day) where mode = 'daily';
create unique index if not exists runs_free_seed on public.runs (user_id, seed) where mode = 'free';
create index if not exists runs_daily_board on public.runs (day, score desc) where mode = 'daily';
create index if not exists runs_free_week on public.runs (week, score desc) where mode = 'free';
create index if not exists runs_free_all on public.runs (score desc) where mode = 'free';

alter table public.profiles enable row level security;
alter table public.runs enable row level security;
revoke all on public.profiles, public.runs from anon, authenticated;

-- One board at a time: 'daily' (that day's Daily), 'week' (free game, this ISO week in UTC) or 'all' (free game, ever).
-- Each player's best run counts once. Returns the top rows plus the caller's own row wherever it ranks.
create or replace function public.leaderboard(board text, p_day int default null, p_limit int default 50)
returns table (rank bigint, nickname text, score int, stars int, top int, best_chain int, is_me boolean)
language sql
stable
security definer
set search_path = public
as $$
  with pool as (
    select r.user_id, r.score, r.stars, r.top, r.best_chain, r.created_at
    from runs r
    where (board = 'daily' and r.mode = 'daily' and r.day = p_day)
       or (board = 'week' and r.mode = 'free' and r.week = to_char(now() at time zone 'utc', 'IYYY-"W"IW'))
       or (board = 'all' and r.mode = 'free')
  ),
  best as (
    select distinct on (user_id) * from pool order by user_id, score desc, created_at asc
  ),
  ranked as (
    select rank() over (order by b.score desc) as rank, b.*, p.nickname
    from best b
    join profiles p on p.id = b.user_id
  )
  select rank, nickname, score, stars, top, best_chain, (user_id = auth.uid()) as is_me
  from ranked
  where rank <= least(greatest(p_limit, 1), 100) or user_id = auth.uid()
  order by rank, created_at
$$;

revoke all on function public.leaderboard(text, int, int) from public;
grant execute on function public.leaderboard(text, int, int) to anon, authenticated;
