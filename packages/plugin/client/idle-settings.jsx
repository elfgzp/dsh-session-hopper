import * as React from 'react';
import {intervals} from '../src/idle-archive.mjs';

export function IdleSettings({call,text}){
  const [job,setJob]=React.useState(null);
  const [draft,setDraft]=React.useState(null);
  const [busy,setBusy]=React.useState(false);
  const [error,setError]=React.useState(false);
  const current=React.useRef(0);
  const request=async payload=>{
    const seq=++current.current;
    setBusy(true);setError(false);
    try{
      const next=await call(payload);
      if(typeof next?.enabled!=='boolean')throw Error();
      if(seq!==current.current)return;
      setJob(next);setDraft({months:next.months,time:next.time});
    }catch{if(seq===current.current)setError(true)}
    finally{if(seq===current.current)setBusy(false)}
  };
  React.useEffect(()=>{
    void request({op:'idleSchedule'});
    return ()=>{current.current++};
  },[]);
  const fmt=ms=>new Date(ms).toLocaleString(text('zh-CN','en-US'),{
    timeZone:'Asia/Shanghai',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false,
  });
  const changed=job && (draft.months!==job.months || draft.time!==job.time);
  const save=enabled=>request({op:'idleScheduleSet',enabled,...(enabled?draft:{time:job.time,months:job.months})});
  return <section data-idle-settings="" aria-busy={busy}>
    <style>{css}</style>
    <div className="riLine">
      <strong>{text('会话归档提醒','Archive reminders')}</strong>
      {job && <button type="button" role="switch" aria-label={text('在本机定时检查','Schedule checks here')}
        aria-checked={job.enabled} disabled={busy || (!job.enabled && (!job.available || !draft.time))}
        onClick={()=>save(!job.enabled)}><span/></button>}
    </div>
    <p>{text('在本机定时检查所有已连接设备，只提醒，勾选并确认后才会归档。建议只在一台常在线的设备开启。',
      'Check all connected devices from this host. Only your confirmed selection is archived. Enable on one always-on device.')}</p>
    {job && <>
      <div className="riLine">
        <label>{text('未更新超过','Inactive for over')}
          <select value={draft.months} disabled={busy} onChange={e=>setDraft({...draft,months:Number(e.target.value)})}>
            {intervals.map(m=><option key={m} value={m}>{m+text(' 个月',m===1?' month':' months')}</option>)}
          </select>
        </label>
        <label>{text('每天（北京时间）','Daily (UTC+8)')}
          <input type="time" value={draft.time} disabled={busy} required onChange={e=>setDraft({...draft,time:e.target.value})}/>
        </label>
        {job.enabled && (changed ?
          <button type="button" disabled={busy || !draft.time} onClick={()=>save(true)}>{text('保存计划','Save')}</button> :
          <button type="button" data-idle-run="" disabled={busy || !job.available} onClick={()=>request({op:'idleCheck'})}>
            {busy?text('检查中…','Checking…'):text('立即检查','Check now')}</button>)}
      </div>
      <p role="status">{!job.available?text('本机定时器不可用','Host timer unavailable'):
        !job.enabled?text('本机未开启，仍可在工作区查看其他设备的提醒。','Off here. Reminders from other devices remain visible.') :
        (job.retry?text('下次重试 ','Retry '):text('下次检查 ','Next check '))+fmt(job.nextAt)}</p>
      {job.enabled && job.last && <p>{text('上次检查 ','Last check ')+fmt(job.last.at)+' · '+
        text(job.last.count+' 个待确认，'+job.last.skipped+' 台未检查',job.last.count+' to review, '+job.last.skipped+' devices skipped')}</p>}
    </>}
    {error && <p role="alert">{text('操作未完成，请重新检查。','Action incomplete. Check again.')}
      <button type="button" onClick={()=>request({op:'idleSchedule'})}>{text('刷新','Refresh')}</button></p>}
  </section>;
}
const css=`
[data-idle-settings]{font:inherit;margin:8px 0 16px;padding:14px 0;border-block:1px solid var(--dsw-alias-border-primary,#8883)}
[data-idle-settings] .riLine,[data-idle-settings] label{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
[data-idle-settings] .riLine{justify-content:space-between}
[data-idle-settings] p{font-size:13px;color:var(--dsw-alias-label-secondary,inherit);line-height:1.6;margin:6px 0 10px}
[data-idle-settings] p:last-child{margin-bottom:0}
[data-idle-settings] :is(input,select,button){color:inherit;font:inherit;border:1px solid #8885;background:transparent;padding:5px 8px;min-height:32px;border-radius:7px;cursor:pointer}
[data-idle-settings] button[role=switch]{border:none;display:flex;align-items:center;width:38px;min-height:22px;height:22px;border-radius:18px;padding:3px;background:#8886}
[data-idle-settings] button[role=switch] span{width:16px;height:16px;background:white;border-radius:100%}
[data-idle-settings] button[aria-checked=true]{background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-label-primary,CanvasText));justify-content:flex-end}
[data-idle-settings] button[aria-checked=true] span{background:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-layer-1,Canvas))}
[data-idle-settings] button:disabled{opacity:.6}
`;
