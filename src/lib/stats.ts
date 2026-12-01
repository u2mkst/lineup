import type { Match, MatchStat, Player } from '../types';

export const BIG_QUARTER = 3;
export const isPlayed = (m: Match) => m.kind === 'match' && m.status === 'finished' && m.ourScore != null && m.oppScore != null;
export const seasonOf = (iso: string) => new Date(iso).getFullYear();

export function seasons(matches: Match[]): number[] {
  return [...new Set(matches.filter(isPlayed).map(m => seasonOf(m.kickoff)))].sort((a, b) => b - a);
}

export interface TeamStats {
  games: number; wins: number; draws: number; losses: number; winRate: number;
  goalsFor: number; goalsAgainst: number; avgFor: number; avgAgainst: number;
  scoreless: number; cleanSheets: number; bigQuartersFor: number; bigQuartersAgainst: number;
}
export function teamStats(matches: Match[]): TeamStats {
  const ms = matches.filter(isPlayed), n = ms.length;
  const wins = ms.filter(m => m.ourScore! > m.oppScore!).length;
  const draws = ms.filter(m => m.ourScore === m.oppScore).length;
  const goalsFor = ms.reduce((a, m) => a + m.ourScore!, 0);
  const goalsAgainst = ms.reduce((a, m) => a + m.oppScore!, 0);
  const quarters = ms.flatMap(m => m.quarters);
  return {
    games:n, wins, draws, losses:n-wins-draws, winRate:n?wins/n:0, goalsFor, goalsAgainst,
    avgFor:n?goalsFor/n:0, avgAgainst:n?goalsAgainst/n:0,
    scoreless:ms.filter(m=>m.ourScore===0).length, cleanSheets:ms.filter(m=>m.oppScore===0).length,
    bigQuartersFor:quarters.filter(q=>q.us>=BIG_QUARTER).length,
    bigQuartersAgainst:quarters.filter(q=>q.opp>=BIG_QUARTER).length,
  };
}
export interface Leader { playerId:string; value:number; tied:string[] }
export interface PlayerBoard { goals:Leader|null; potm:Leader|null }
export interface PlayerLine { playerId:string; goals:number; potm:number }
export function playerLines(matches:Match[], stats:MatchStat[], _roster:Player[]):PlayerLine[] {
  const played = new Set(matches.filter(isPlayed).map(m=>m.id));
  const lines = new Map<string,PlayerLine>();
  const line=(id:string)=>{let l=lines.get(id);if(!l)lines.set(id,l={playerId:id,goals:0,potm:0});return l;};
  for(const s of stats){if(!played.has(s.matchId))continue;line(s.playerId).goals+=s.goals;}
  for(const m of matches){if(isPlayed(m)&&m.potmPlayerId)line(m.potmPlayerId).potm++;}
  return [...lines.values()];
}
function top(lines:PlayerLine[],value:(l:PlayerLine)=>number):Leader|null {
  const pool=lines.map(l=>({id:l.playerId,v:value(l)})).filter(x=>x.v>0);
  if(!pool.length)return null;
  const best=Math.max(...pool.map(x=>x.v)), ids=pool.filter(x=>x.v===best).map(x=>x.id);
  return {playerId:ids[0],value:best,tied:ids.slice(1)};
}
export function playerBoard(matches:Match[],stats:MatchStat[],roster:Player[]):PlayerBoard {
  const lines=playerLines(matches,stats,roster);
  return {goals:top(lines,l=>l.goals),potm:top(lines,l=>l.potm)};
}
export function headToHead(matches:Match[],opponent:string):{wins:number;draws:number;losses:number} {
  const key=opponent.replace(/\\s+/g,'').toLowerCase();
  const ms=key?matches.filter(m=>isPlayed(m)&&m.opponent.replace(/\\s+/g,'').toLowerCase()===key):[];
  const wins=ms.filter(m=>m.ourScore!>m.oppScore!).length, draws=ms.filter(m=>m.ourScore===m.oppScore).length;
  return {wins,draws,losses:ms.length-wins-draws};
}
export function averageAge(roster:Player[],now=new Date()):number|null {
  const ages=roster.filter(p=>p.birthYear).map(p=>now.getFullYear()-p.birthYear!);
  return ages.length?Math.round(ages.reduce((a,b)=>a+b,0)/ages.length*10)/10:null;
}
