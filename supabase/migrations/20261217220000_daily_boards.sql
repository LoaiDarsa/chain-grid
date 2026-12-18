-- Dec 17 (Loai): every leaderboard is about the Daily, so the three tabs compare the same thing.
--   'daily' = that day's Daily score · 'week' = total of the Dailies in that Daily's week (Monday to Sunday)
--   'all'   = total of every Daily played.
-- The free game has no public board (personal best only); free runs already stored are kept but not shown.
-- p_day is the player's own Daily number (their local date), so "this week" follows their calendar.
-- Safe to run again. Added next to the old leaderboard() (left in place, unused) so nothing had to be deleted.
create or replace function public.daily_leaderboard(board text, p_day int, p_limit int default 50)
returns table (rank bigint, nickname text, score bigint, stars bigint, played bigint, is_me boolean)
language sql
stable
security definer
set search_path = public
as $$
  with bounds as (
    select
      case board
        when 'daily' then p_day
        when 'week' then p_day - (extract(isodow from date '2026-12-01' + (p_day - 1))::int - 1)
        else 1
      end as first_day,
      case board
        when 'daily' then p_day
        when 'week' then p_day - (extract(isodow from date '2026-12-01' + (p_day - 1))::int - 1) + 6
        else 2147483647
      end as last_day
  ),
  totals as (
    select r.user_id, sum(r.score) as score, sum(coalesce(r.stars, 0)) as stars, count(*) as played, min(r.created_at) as first_at
    from runs r, bounds b
    where r.mode = 'daily' and r.day between b.first_day and b.last_day
    group by r.user_id
  ),
  ranked as (
    select rank() over (order by t.score desc) as rank, t.*, p.nickname
    from totals t
    join profiles p on p.id = t.user_id
  )
  select rank, nickname, score, stars, played, (user_id = auth.uid()) as is_me
  from ranked
  where rank <= least(greatest(p_limit, 1), 100) or user_id = auth.uid()
  order by rank, first_at
$$;

revoke all on function public.daily_leaderboard(text, int, int) from public;
grant execute on function public.daily_leaderboard(text, int, int) to anon, authenticated;
