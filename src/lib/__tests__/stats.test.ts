import { describe, expect, it } from 'vitest';
import { averageAge, headToHead, playerBoard, seasons, teamStats } from '../stats';
import type { Match, MatchStat, Player } from '../../types';
let n=0;
const match=(over:Partial<Match>={}):Match=>({id:`m${++n}`,kind:'match',title:'t',opponent:'강남FC',kickoff:'2026-05-01T10:00:00Z',venue:'',notes:'',tacticId:null,status:'finished',ourScore:2,oppScore:1,quarters:[],potmPlayerId:null,voteDeadline:null,...over});
const stat=(matchId:string,playerId:string,goals=0):MatchStat=>({matchId,playerId,goals});
const pl=(id:string,pos:Player['pos'],birthYear?:number):Player=>({id,number:id,name:id,pos,...(birthYear?{birthYear}:{})});
describe('team stats',()=>{
 it('counts only finished matches',()=>{const ms=[match({ourScore:2,oppScore:0,quarters:[{us:3,opp:0},{us:0,opp:0}]}),match({ourScore:0,oppScore:0}),match({ourScore:1,oppScore:4,quarters:[{us:0,opp:3}]}),match({kind:'social',ourScore:9,oppScore:0}),match({status:'cancelled',ourScore:null,oppScore:null}),match({status:'scheduled',ourScore:null,oppScore:null})];expect(teamStats(ms)).toMatchObject({games:3,wins:1,draws:1,losses:1,goalsFor:3,goalsAgainst:4,scoreless:1,cleanSheets:2,bigQuartersFor:1,bigQuartersAgainst:1});expect(teamStats([])).toMatchObject({games:0,winRate:0,avgFor:0});});
 it('lists seasons newest first',()=>expect(seasons([match({kickoff:'2025-03-01T00:00:00Z'}),match({kickoff:'2026-03-01T00:00:00Z'})])).toEqual([2026,2025]));
});
describe('goal and POTM records',()=>{
 it('ranks scorers and ignores unfinished match stats',()=>{const roster=[pl('f1','FW'),pl('f2','FW')],a=match(),b=match(),open=match({status:'scheduled',ourScore:null,oppScore:null});const board=playerBoard([a,b,open],[stat(a.id,'f1',2),stat(b.id,'f1',1),stat(b.id,'f2',3),stat(open.id,'f2',99)],roster);expect(board.goals).toEqual({playerId:'f1',value:3,tied:['f2']});});
 it('counts POTM',()=>{const a=match({potmPlayerId:'f1'}),b=match({potmPlayerId:'f1'});expect(playerBoard([a,b],[],[pl('f1','FW')]).potm).toMatchObject({playerId:'f1',value:2});});
});
describe('head to head and age',()=>{
 it('matches opponent names ignoring spaces and case',()=>{const ms=[match({opponent:'FC 동네축구단',ourScore:2,oppScore:0}),match({opponent:'fc동네축구단',ourScore:1,oppScore:1}),match({opponent:'다른팀'})];expect(headToHead(ms,'FC동네 축구단')).toEqual({wins:1,draws:1,losses:0});});
 it('averages ages',()=>{expect(averageAge([pl('a','FW',1996),pl('b','DF',1990),pl('c','MF')],new Date('2026-06-01'))).toBe(33);});
});
