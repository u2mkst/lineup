-- 공개 홈페이지: 관리자가 쓰는 팀 소개글과, 선수 이름이 나오는 득점 순위를 공개할지 고르는 스위치(기본 꺼짐).
alter table public.team add column intro text check (intro is null or char_length(intro) <= 400);
alter table public.team add column public_scorers boolean not null default false;

create or replace function public.public_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  t record;
  this_year int := extract(year from (now() at time zone 'Asia/Seoul'))::int;
  yr int;
  rec jsonb;
  res jsonb;
  nxt jsonb;
  sc jsonb;
  out jsonb;
begin
  select name, public_page, intro, public_scorers into t from public.team where singleton;
  if not found or not t.public_page then
    return jsonb_build_object('enabled', false, 'name', coalesce(t.name, ''));
  end if;

  yr := coalesce(
    (select this_year where exists (
       select 1 from public.matches
       where kind = 'match' and status = 'finished' and our_score is not null and opp_score is not null
         and extract(year from (kickoff at time zone 'Asia/Seoul')) = this_year)),
    (select max(extract(year from (kickoff at time zone 'Asia/Seoul')))::int from public.matches
       where kind = 'match' and status = 'finished' and our_score is not null and opp_score is not null),
    this_year);

  select jsonb_build_object(
    'year', yr,
    'games', count(*),
    'wins', count(*) filter (where our_score > opp_score),
    'draws', count(*) filter (where our_score = opp_score),
    'losses', count(*) filter (where our_score < opp_score),
    'goalsFor', coalesce(sum(our_score), 0),
    'goalsAgainst', coalesce(sum(opp_score), 0))
  into rec
  from public.matches
  where kind = 'match' and status = 'finished' and our_score is not null and opp_score is not null
    and extract(year from (kickoff at time zone 'Asia/Seoul')) = yr;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.kickoff desc), '[]'::jsonb) into res from (
    select kickoff, coalesce(nullif(opponent, ''), title) as opponent, venue, our_score as "ourScore", opp_score as "oppScore"
    from public.matches
    where kind = 'match' and status = 'finished' and our_score is not null and opp_score is not null
    order by kickoff desc limit 10) x;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.kickoff asc), '[]'::jsonb) into nxt from (
    select kickoff, coalesce(nullif(opponent, ''), title) as opponent, venue
    from public.matches
    where kind = 'match' and status = 'scheduled' and kickoff >= now()
    order by kickoff asc limit 3) x;

  out := jsonb_build_object('enabled', true, 'name', t.name, 'intro', t.intro, 'record', rec, 'results', res, 'upcoming', nxt);

  -- 선수 이름은 관리자가 따로 켰을 때만 내보내요
  if t.public_scorers then
    select coalesce(jsonb_agg(to_jsonb(x) order by x.goals desc, x.name), '[]'::jsonb) into sc from (
      select p.name, p.number, sum(s.goals)::int as goals
      from public.match_stats s
      join public.matches m on m.id = s.match_id
      join public.players p on p.id = s.player_id
      where m.kind = 'match' and m.status = 'finished' and s.goals > 0
        and extract(year from (m.kickoff at time zone 'Asia/Seoul')) = yr
      group by p.id, p.name, p.number
      order by sum(s.goals) desc, p.name
      limit 5) x;
    out := out || jsonb_build_object('scorers', sc);
  end if;

  return out;
end;
$$;

revoke execute on function public.public_overview() from public;
grant execute on function public.public_overview() to anon, authenticated;
