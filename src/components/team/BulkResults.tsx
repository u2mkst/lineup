import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { saveMatchResult } from '../../lib/cloud';
import { useTeamData } from '../../lib/teamData';
import { toast } from '../../lib/toast';

export function BulkResults() {
  const isAdmin=useAuth(s=>s.isAdmin);
  const {matches,load}=useTeamData();
  const [values,setValues]=useState<Record<string,{our:string;opp:string;selected:boolean}>>({});
  const [busy,setBusy]=useState(false);
  useEffect(()=>{if(isAdmin)void load();},[isAdmin,load]);
  const candidates=useMemo(()=>matches.filter(m=>m.kind==='match'&&m.status!=='cancelled'&&(m.status==='finished'||new Date(m.kickoff).getTime()<=Date.now())).sort((a,b)=>b.kickoff.localeCompare(a.kickoff)),[matches]);
  useEffect(()=>{setValues(old=>{const next={...old};for(const m of candidates)if(!next[m.id])next[m.id]={our:m.ourScore==null?'':String(m.ourScore),opp:m.oppScore==null?'':String(m.oppScore),selected:m.status!=='finished'};return next;});},[candidates]);
  if(!isAdmin)return null;
  const chosen=candidates.filter(m=>values[m.id]?.selected);
  const save=async()=>{
    if(!chosen.length){toast('저장할 경기를 선택해 주세요','error');return;}
    if(chosen.some(m=>values[m.id].our===''||values[m.id].opp===''||!Number.isInteger(Number(values[m.id].our))||!Number.isInteger(Number(values[m.id].opp))||Number(values[m.id].our)<0||Number(values[m.id].opp)<0||Number(values[m.id].our)>99||Number(values[m.id].opp)>99)){toast('선택한 경기의 점수를 0~99 정수로 입력해 주세요','error');return;}
    if(!confirm(`선택한 ${chosen.length}경기의 결과를 저장할까요? 기존 결과가 있으면 덮어씁니다.`))return;
    setBusy(true);
    try{for(const m of chosen){const v=values[m.id];await saveMatchResult(m.id,Number(v.our),Number(v.opp));}toast(`${chosen.length}경기 결과를 저장했어요`);await load();setValues(old=>Object.fromEntries(Object.entries(old).map(([id,v])=>[id,{...v,selected:false}])));}
    catch(e){toast((e as Error).message,'error');}finally{setBusy(false);}
  };
  return <section className="card">
    <div className="card-title"><h3>종료 경기 결과 일괄 입력</h3><span className="muted small">{candidates.length}경기</span></div>
    <p className="hint">경기 날짜가 지난 일정과 이미 종료 처리된 경기를 표시해요. 경기별 점수를 입력하고 선택한 경기만 한 번에 저장할 수 있어요.</p>
    {candidates.length===0?<p className="muted small">입력할 종료 경기가 없어요.</p>:<div className="list-stack">
      {candidates.map(m=>{const v=values[m.id]??{our:'',opp:'',selected:false};return <div className="event-row" key={m.id}>
        <label className="stat-name"><input type="checkbox" checked={v.selected} onChange={e=>setValues(s=>({...s,[m.id]:{...v,selected:e.target.checked}}))}/><span className="event-info"><strong>{m.title}</strong><small className="muted">{new Date(m.kickoff).toLocaleDateString('ko-KR')} · {m.opponent||'상대 미정'}</small></span></label>
        <span className="stat-nums"><input className="text-in score-input" type="number" min="0" max="99" value={v.our} aria-label={`${m.title} 우리 팀 점수`} onChange={e=>setValues(s=>({...s,[m.id]:{...v,our:e.target.value}}))}/><b>:</b><input className="text-in score-input" type="number" min="0" max="99" value={v.opp} aria-label={`${m.title} 상대 점수`} onChange={e=>setValues(s=>({...s,[m.id]:{...v,opp:e.target.value}}))}/></span>
      </div>;})}
    </div>}
    <button className="btn primary block" disabled={busy||chosen.length===0} onClick={()=>void save()}>{busy?'저장 중…':`선택 경기 ${chosen.length}개 결과 저장`}</button>
  </section>;
}
