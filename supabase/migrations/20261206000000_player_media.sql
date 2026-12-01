-- 선수 사진·싸인. 파일은 Storage 버킷 player-media에, 경로는 player_media 표에 둬요.
-- 표는 팀원만 읽고 관리자만 바꿔요. 홈페이지에는 선수단 공개(public_roster)를 켠 경우에만 public_overview()가 경로를 내려줘요.
-- 파일 이름에 무작위 값이 들어가 주소를 모르면 찾을 수 없어요. 올리기·지우기·목록 조회는 관리자만 할 수 있어요.
create table if not exists public.player_media (
  player_id text primary key references public.players (id) on delete cascade,
  photo_path text check (photo_path is null or char_length(photo_path) <= 200),
  signature_path text check (signature_path is null or char_length(signature_path) <= 200),
  updated_at timestamptz not null default now()
);
alter table public.player_media enable row level security;

create policy "members read player media" on public.player_media
  for select to authenticated using ((select public.is_member()));
create policy "admins add player media" on public.player_media
  for insert to authenticated with check ((select public.is_admin()));
create policy "admins edit player media" on public.player_media
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admins remove player media" on public.player_media
  for delete to authenticated using ((select public.is_admin()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('player-media', 'player-media', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- 관리자는 목록·삭제를 위해 읽기도 필요해요(삭제는 먼저 행을 읽어요). 공개 버킷이라 파일 보기는 이 정책과 무관해요.
create policy "admins read player media" on storage.objects
  for select to authenticated using (bucket_id = 'player-media' and (select public.is_admin()));
create policy "admins upload player media" on storage.objects
  for insert to authenticated with check (bucket_id = 'player-media' and (select public.is_admin()));
create policy "admins replace player media" on storage.objects
  for update to authenticated using (bucket_id = 'player-media' and (select public.is_admin()));
create policy "admins delete player media" on storage.objects
  for delete to authenticated using (bucket_id = 'player-media' and (select public.is_admin()));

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
  sq jsonb;
  out jsonb;
begin
  select name, public_page, intro, public_scorers, public_roster, instagram_handle, youtube_handle, instagram_posts into t from public.team where singleton;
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
    order by kickoff desc limit 60) x;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.kickoff asc), '[]'::jsonb) into nxt from (
    select kickoff, coalesce(nullif(opponent, ''), title) as opponent, venue
    from public.matches
    where kind = 'match' and status = 'scheduled' and kickoff >= now()
    order by kickoff asc limit 12) x;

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
      limit 30) x;
    out := out || jsonb_build_object('scorers', sc);
  end if;

  -- 선수단: 이름·등번호·포지션·올해 득점과 득점한 경기 기록, 사진·싸인 파일 경로. 능력치·메모·참석·연락처는 읽지 않아요.
  if t.public_roster then
    select coalesce(jsonb_agg(jsonb_build_object('number', x.number, 'name', x.name, 'pos', x.pos, 'goals', x.goals, 'log', x.log,
                                                 'photo', x.photo_path, 'signature', x.signature_path)
                              order by x.ord, x.num, x.number), '[]'::jsonb) into sq from (
      select p.number, p.name, p.pos,
        case p.pos when 'GK' then 0 when 'DF' then 1 when 'MF' then 2 else 3 end as ord,
        coalesce(nullif(regexp_replace(p.number, '\D', '', 'g'), '')::int, 999) as num,
        coalesce((select sum(s.goals)::int
                  from public.match_stats s join public.matches m on m.id = s.match_id
                  where s.player_id = p.id and m.kind = 'match' and m.status = 'finished'
                    and extract(year from (m.kickoff at time zone 'Asia/Seoul')) = yr), 0) as goals,
        pm.photo_path, pm.signature_path,
        coalesce((select jsonb_agg(jsonb_build_object(
                    'kickoff', m.kickoff, 'opponent', coalesce(nullif(m.opponent, ''), m.title),
                    'ourScore', m.our_score, 'oppScore', m.opp_score, 'goals', s.goals) order by m.kickoff desc)
                  from public.match_stats s join public.matches m on m.id = s.match_id
                  where s.player_id = p.id and s.goals > 0 and m.kind = 'match' and m.status = 'finished'
                    and extract(year from (m.kickoff at time zone 'Asia/Seoul')) = yr), '[]'::jsonb) as log
      from public.players p left join public.player_media pm on pm.player_id = p.id) x;
    out := out || jsonb_build_object('squad', sq);
  end if;

  return out;
end;
$$;

revoke execute on function public.public_overview() from public;
grant execute on function public.public_overview() to anon, authenticated;
