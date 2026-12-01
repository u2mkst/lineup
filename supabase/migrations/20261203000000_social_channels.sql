-- 홈페이지의 인스타그램·유튜브 설정. 관리자가 핸들과 보여줄 인스타 게시물(최대 6개)을 정해요.
-- 게시물은 공식 임베드(instagram.com/p/<코드>/embed)로 표시하고, 유튜브 최신 영상은 서버 함수(/api/youtube)가 가져와요.
alter table public.team add column instagram_handle text check (instagram_handle is null or instagram_handle ~ '^[A-Za-z0-9._]{1,30}$');
alter table public.team add column youtube_handle text check (youtube_handle is null or youtube_handle ~ '^[A-Za-z0-9._-]{1,40}$');
alter table public.team add column instagram_posts text[] not null default '{}'
  check (cardinality(instagram_posts) <= 6 and array_to_string(instagram_posts, ',') ~ '^([A-Za-z0-9_-]{5,20}(,|$))*$');

-- 처음 값: 구단 인스타(@suwonyeonmufc_u13)의 경기 결과 게시물, 유튜브는 @yeonmufc. 관리자 페이지에서 바꿀 수 있어요.
update public.team set
  instagram_handle = 'suwonyeonmufc_u13',
  youtube_handle = 'yeonmufc',
  instagram_posts = array['Df38_YeRBT5', 'DfMN2DryaIk', 'Del2QmfynLB', 'DeQbyXEy8a5', 'DdgWr0VSC-r', 'Dc8EEh4RuiL']
where singleton;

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
  select name, public_page, intro, public_scorers, instagram_handle, youtube_handle, instagram_posts into t from public.team where singleton;
  if not found or not t.public_page then
    return jsonb_build_object('enabled', false, 'name', coalesce(t.name, ''),
      'social', jsonb_build_object('instagram', jsonb_build_object('handle', t.instagram_handle, 'posts', '[]'::jsonb), 'youtube', jsonb_build_object('handle', t.youtube_handle)));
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

  out := jsonb_build_object('enabled', true, 'name', t.name, 'intro', t.intro, 'record', rec, 'results', res, 'upcoming', nxt,
    'social', jsonb_build_object(
      'instagram', jsonb_build_object('handle', t.instagram_handle, 'posts', to_jsonb(t.instagram_posts)),
      'youtube', jsonb_build_object('handle', t.youtube_handle)));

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
