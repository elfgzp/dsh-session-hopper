import * as React from 'react';
import {createPortal} from 'react-dom';
import {Icon} from './session-actions.jsx';
import {archiveKey} from './machine-index.js';
import {reviewPeriod,archiveBatchSize,stillAvailable} from '../src/idle-archive.mjs';

function dismissed(key){
  try{return localStorage.getItem(key)}catch{return null}
}
export function useIdleReview({index,snap,scope,active,text,colors}){
  // Peers advertise a scheduled check, never a list of someone else's sessions.
  // Rebuild the preview with this client's own workspace and device permissions.
  const {months,stamp}=reviewPeriod(snap);
  const key=scope && scope+'.idle-review';
  const scanned=React.useRef(null);
  const [hidden,hide]=React.useState(null);
  const [show,setShow]=React.useState(false);
  const [report,setReport]=React.useState(null);
  const [error,setError]=React.useState(false);
  const [loading,setLoading]=React.useState(false);
  const [progress,setProgress]=React.useState(null);
  const [receipt,setReceipt]=React.useState(null);
  const token=React.useRef(0);
  const writing=React.useRef(false);
  const source=JSON.stringify([scope,snap.devices?.self,snap.devices?.instance,active]);
  const visible=!!(active && stamp && hidden!==stamp && (!key || dismissed(key)!==stamp));
  const valid=r=>{
    const latest=reviewPeriod(index.get());
    return !!r && r.months===latest.months && r.stamp===latest.stamp &&
      !index.get().error && stillAvailable(r,index.get().devices) &&
    r.rows.every(row=>index.get().groups.some(g=>!g.error && g.peer.id===row.peer.id &&
      g.workspaces.some(w=>w.id===row.workspaceId)));
  };
  const scan=async()=>{
    if(writing.current)return;
    const seq=++token.current;
    setError(false);setReceipt(null);setReport(null);setLoading(true);
    try{
      const next=await index.scanIdle({months,active:()=>seq===token.current});
      if(seq===token.current)setReport({...next,stamp});
    }catch{if(seq===token.current)setError(true)}
    finally{if(seq===token.current)setLoading(false)}
  };
  React.useEffect(()=>{
    scanned.current=null;setShow(false);setReport(null);setError(false);setReceipt(null);setProgress(null);setLoading(false);hide(null);
    return ()=>{token.current++;writing.current=false};
  },[index,source]);
  const roster=snap.groups.map(g=>[g.peer.id,g.peer.instance,g.peer.mutual,g.peer.native].join('/')).join('|');
  React.useEffect(()=>{
    if(!visible || show || !snap.devices || !roster)return;
    const cycle=JSON.stringify([source,stamp,months,roster]);
    if(scanned.current===cycle)return;
    const id=setTimeout(()=>{scanned.current=cycle;void scan()},850);
    return ()=>clearTimeout(id);
  },[visible,stamp,months,source,roster,show]);
  const dismiss=()=>{
    hide(stamp);
    if(key && stamp)try{localStorage.setItem(key,stamp)}catch{}
  };
  const close=()=>{
    if(writing.current)return;
    if(loading)scanned.current=null;
    token.current++;setLoading(false);setShow(false);setReceipt(null);
  };
  const open=()=>{
    if(!writing.current){
      scanned.current=JSON.stringify([source,stamp,months,roster]);
      setShow(true);void scan();
    }
  };
  async function confirm(rows){
    if(writing.current || !rows.length || !valid(report) || receipt)return;
    const seq=++token.current;
    const live=()=>seq===token.current && valid(report);
    writing.current=true;
    setProgress({done:0,total:rows.length});
    try{
      const out=await index.confirmIdle(report,rows,live,done=>{
        if(seq===token.current)setProgress({done,total:rows.length});
      });
      if(seq===token.current){
        setReceipt(out);
        if(!out.failed.length && report.stamp===reviewPeriod(index.get()).stamp)dismiss();
      }
    }catch{if(seq===token.current)setError(true)}
    finally{if(seq===token.current){writing.current=false;setProgress(null)}}
  }
  const count=valid(report)?report.rows.length:0;
  const title=text('归档提醒','Archive reminders');
  const notice=visible && !show && count>0 ? <div className="riNotice" role="status">
    <button type="button" data-idle-review="" onClick={open}>
      <Icon name="archive"/><span>{text(count+' 个会话长期未更新',count+' inactive sessions')}</span>
      <strong>{text('查看','Review')}</strong>
    </button>
    <button type="button" data-idle-later="" aria-label={text('下次检查时再提醒','Remind me at the next check')}
      title={text('下次检查时再提醒','Remind me at the next check')} onClick={dismiss}>×</button>
  </div>:null;
  const modal=show && active ? createPortal(<ReviewDialog {...{title,text,colors,close,scan,loading,progress,receipt,confirm}} months={report?.months||months}
    report={report} invalid={error || (!!report && !valid(report))} />,document.body):null;
  return {open,notice,modal};
}

function ReviewDialog({title,text,colors,months,close,scan,loading,progress,receipt,confirm,report,invalid}){
  const ref=React.useRef(null);
  const [selection,select]=React.useState(new Set());
  const [limits,limit]=React.useState({});
  React.useLayoutEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  React.useEffect(()=>{select(new Set());limit({})},[report]);
  const groups=new Map();
  const rows=invalid?[]:report?.rows||[];
  for(const row of rows){
    if(!groups.has(row.peer.id))groups.set(row.peer.id,[]);
    groups.get(row.peer.id).push(row);
  }
  const chosen=rows.filter(r=>selection.has(r));
  const batches=Math.ceil(chosen.length/archiveBatchSize);
  function toggle(items,on){
    select(prev=>{
      const next=new Set(prev);
      for(const r of items)on?next.add(r):next.delete(r);
      return next;
    });
  }
  const date=ms=>new Date(ms).toLocaleDateString(text('zh-CN','en-CA'),{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
  const reasons={offline:text('离线','Offline'),access:text('无权限或版本不支持','Access or version unavailable'),
    limit:text('列表过长，请分批整理','List limit reached'),upgrade:text('需升级串门','Update Hopper')};
  return <dialog data-idle-dialog="" ref={ref} aria-label={title}
    onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===e.currentTarget)close()}}>
    <style>{reviewCss}</style>
    <div className="riPanel">
      <header>
        <div><strong>{title}</strong>
          {!receipt && report && !invalid && <span className="riBadge">{rows.length}</span>}
        </div>
        <button type="button" data-idle-close="" disabled={!!progress} onClick={close} aria-label={text('关闭','Close')}>×</button>
      </header>
      <p>{text('超过 '+months+' 个月未更新 · 已排除置顶、运行中和空白会话',
        'Inactive for over '+months+(months===1?' month':' months')+' · Excludes pinned, running and blank sessions')}</p>
      <div className="riBody">
        {progress ? <p role="status">{text('正在归档 ','Archiving ')+progress.done+' / '+progress.total}</p> :
        receipt ? <div role="status" data-idle-result="">
          <strong>{text('已归档 '+receipt.done+' 个会话',receipt.done+' archived')}</strong>
          {!!receipt.failed.length && <><p>{text(receipt.failed.length+' 个未确认归档，可能有新活动或设备连接已变化。请重新检查。',
            receipt.failed.length+' unconfirmed. Check activity and access before retrying.')}</p>
            {!invalid && receipt.failed.map(r=><p key={archiveKey(r)}>{r.peer.name||r.peer.id} · {r.title}</p>)}</>}
          <p>{text('可在「筛选会话 → 仅显示已归档」中恢复。','Restore from Filter sessions → Archived only.')}</p>
        </div> : loading ? <p role="status">{text('正在检查各台设备…','Checking devices…')}</p> :
        invalid ? <p role="alert">{text('计划或设备状态可能已变化，请重新检查。','Schedule or device state may have changed. Check again.')}</p> :
        report && <>
          {!!report.skipped.length && <div className="riSkipped">{text('未检查','Not checked')} · {report.skipped.map(({peer,reason})=>
            (peer.name||peer.id)+' ('+(reasons[reason]||text('稍后重试','Retry later'))+')').join('、')}</div>}
          {!rows.length && <p>{text('已检查的设备没有符合条件的会话。','No matching sessions on the devices checked.')}</p>}
          {[...groups].map(([id,items])=>{
            const peer=items[0].peer;
            const shown=items.slice(0,limits[id]||50);
            const all=shown.every(r=>selection.has(r));
            return <section key={id} data-idle-device={id}>
              <div className="riHeading">
                <i style={colors.get(id)}/><strong title={id}>{peer.name||id}</strong>
                <small>{items.length}</small>
                <button type="button" onClick={()=>toggle(shown,!all)}>{all?text('取消全选','Deselect shown'):
                  shown.length===items.length ? text('全选本组','Select group') : text('全选已显示','Select shown')}</button>
              </div>
              {shown.map(row=><label key={archiveKey(row)} data-idle-row="">
                <input type="checkbox" checked={selection.has(row)} onChange={e=>toggle([row],e.target.checked)}/>
                <span><span title={row.title}>{row.title||text('未命名会话','Untitled')}</span>
                  <small title={row.workspaceName}>{row.workspaceName}</small></span>
                <time dateTime={new Date(row.updatedAt).toISOString()}>{date(row.updatedAt)}</time>
              </label>)}
              {shown.length<items.length && <button type="button" onClick={()=>limit({...limits,[id]:shown.length+50})}>
                {text('显示更多','Show more')}</button>}
            </section>;
          })}
        </>}
      </div>
      <footer>
        {!receipt && !progress && batches>1 && <div className="riBatch" role="status">
          {text('已选 '+chosen.length+' 个，确认后分 '+batches+' 批归档',
            chosen.length+' selected · Archive in '+batches+' batches')}
        </div>}
        <button type="button" disabled={loading||!!progress} onClick={()=>void scan()}>{text('重新检查','Check again')}</button>
        <button type="button" disabled={!!progress} onClick={close}>{receipt?text('完成','Done'):text('取消','Cancel')}</button>
        {!receipt && <button type="button" data-idle-confirm="" disabled={!chosen.length||!!progress||invalid||loading}
          onClick={()=>void confirm(chosen)}>{progress ? text('归档中…','Archiving…') :
            text('确认归档','Archive selected')+' ('+chosen.length+')'}</button>}
      </footer>
    </div>
  </dialog>;
}
const reviewCss=`
[data-idle-dialog]{--ri-muted:var(--dsw-alias-label-secondary,GrayText);--ri-line:var(--dsw-alias-border-primary,#8883);--ri-accent:var(--dsw-alias-brand-primary,#397be4);width:min(570px,calc(100vw - 24px));max-width:none;max-height:none;border:1px solid var(--ri-line);border-radius:16px;color:var(--dsw-alias-label-primary,CanvasText);background:var(--dsw-alias-bg-layer-1,Canvas);padding:0;margin:auto;box-shadow:0 20px 72px #0003;font:inherit;font-size:14px}
[data-idle-dialog]::backdrop{background:#12172464}
[data-idle-dialog] .riPanel{display:flex;flex-direction:column;max-height:min(76dvh,710px);min-width:0;padding:14px 18px 0}
[data-idle-dialog] :is(header,footer,.riHeading,label){display:flex;align-items:center;gap:10px}
[data-idle-dialog] header{justify-content:space-between;font-size:17px}
[data-idle-dialog] button{border:none;border-radius:8px;min-height:34px;background:transparent;font:inherit;color:inherit;padding:5px 10px;cursor:pointer}
[data-idle-dialog] button:hover,[data-idle-dialog] label:hover{background:#8881}
[data-idle-dialog] button:disabled{opacity:.5;cursor:default}
[data-idle-dialog] header button{font-size:21px}
[data-idle-dialog] .riBody{overflow:auto;overscroll-behavior:contain;min-height:0;padding-bottom:12px}
[data-idle-dialog] :is(p,small,time,.riSkipped){font-size:12px;color:var(--ri-muted);line-height:1.55;margin:3px 0 10px}
[data-idle-dialog] :is(small,time){margin:0;display:block;white-space:nowrap}
[data-idle-dialog] .riSkipped{background:#8881;padding:8px;border-radius:8px;overflow-wrap:anywhere}
[data-idle-dialog] .riHeading{background:var(--dsw-alias-bg-layer-1,Canvas);border-bottom:1px solid var(--ri-line);position:sticky;top:0;padding:4px 2px}
[data-idle-dialog] .riHeading strong,[data-idle-dialog] label span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block}
[data-idle-dialog] .riHeading button{margin-left:auto;color:var(--ri-accent);font-size:12px}
[data-idle-dialog] .riHeading i{background:var(--rm-light);width:8px;height:8px;border-radius:50%;flex-shrink:0}
[data-idle-dialog] label{cursor:pointer;padding:8px 6px;border-radius:8px}
[data-idle-dialog] label>span{min-width:0;flex:1}
[data-idle-dialog] input{accent-color:var(--ri-accent);height:17px;width:17px;flex:none}
[data-idle-dialog] .riBadge{font-size:12px;border-radius:10px;padding:2px 7px;background:#8882;margin-left:9px}
[data-idle-dialog] footer{gap:5px;flex-wrap:wrap;justify-content:flex-end;padding:12px 0;border-top:1px solid var(--ri-line);font-size:13px}
[data-idle-dialog] footer button:first-of-type{margin-right:auto}
[data-idle-dialog] .riBatch{flex-basis:100%;font-size:12px;color:var(--ri-muted);padding:0 0 4px}
[data-idle-dialog] button[data-idle-confirm]{background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-label-primary,CanvasText));color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-layer-1,Canvas));-webkit-text-fill-color:currentColor;font-weight:600;white-space:nowrap;touch-action:manipulation}
[data-idle-dialog] button[data-idle-confirm]:disabled{opacity:1;color:var(--ri-muted);background:var(--dsw-alias-button-primary-dimmed,#8882)}
[data-idle-dialog] button[data-idle-confirm]:enabled:active{opacity:.82}
@media(pointer:coarse){[data-idle-dialog] button{min-height:44px}}
@media(max-width:480px){[data-idle-dialog] .riPanel{padding:10px 12px 0;max-height:88dvh}[data-idle-dialog] button{min-height:44px;padding-inline:7px}[data-idle-dialog] label{gap:6px;padding-inline:0}}
`;
